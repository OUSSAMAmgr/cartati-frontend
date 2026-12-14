import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import { ApiError, newUuid, toApiError, withIdempotencyKey, withTimeout, withoutRetry } from '@cartati/shared';
import { CardData, CheckoutService, CheckoutSession, Currency, Payment } from '@cartati/shared/api/acquirer';
import { Observable, Subscription } from 'rxjs';
import { ShopConfigService } from '../../core/shop-config';
import { CartStore } from '../shop/cart.store';
import { CheckoutSessionStore, StoredCheckout } from './checkout-session.store';
import { isApproved, isSettled, pollUntil } from './payment-polling';

/** Ce que montre la page de paiement. */
export type CheckoutView =
  | { readonly kind: 'opening' }
  | { readonly kind: 'blocked'; readonly reason: 'empty-cart' | 'no-merchant-key' | 'error'; readonly message: string }
  | { readonly kind: 'form' }
  | { readonly kind: 'submitting' }
  | { readonly kind: 'otp'; readonly payment: Payment; readonly dismissed: boolean }
  | { readonly kind: 'pending'; readonly payment: Payment | null; readonly exhausted: boolean }
  | { readonly kind: 'result'; readonly payment: Payment }
  | { readonly kind: 'expired'; readonly message: string };

/** Après une issue inconnue, autant de lectures sans paiement prouvent que la demande n'est pas arrivée. */
export const EMPTY_POLLS_BEFORE_RETRY = 3;
/** Délai d'une lecture de statut (l'écran a son propre rythme, pas de nouvelle tentative interne) */
export const STATUS_TIMEOUT_MS = 5000;

const SESSION_GONE = new Set(['SESSION_EXPIREE', 'SESSION_INCONNUE', 'JETON_SESSION_INVALIDE']);

/**
 * Déroulé d'un paiement de la boutique (une instance par page) :
 *   ouverture → session (transactionId généré par l'acquéreur) → formulaire → paiement → OTP éventuel
 *   → résultat ; toute issue inconnue (délai dépassé, réseau, 202) → « en attente » et interrogation du statut.
 * Les données de carte ne font que traverser `submit` : elles ne sont gardées ni ici ni dans la session.
 */
@Injectable()
export class CheckoutFlow implements OnDestroy {
  private readonly api = inject(CheckoutService);
  private readonly store = inject(CheckoutSessionStore);
  private readonly cart = inject(CartStore);
  private readonly shop = inject(ShopConfigService);

  readonly view = signal<CheckoutView>({ kind: 'opening' });
  /** Message d'erreur à afficher au-dessus du formulaire (paiement non envoyé ou refusé par une règle) */
  readonly error = signal<string | null>(null);
  readonly session = this.store.session;

  private request?: Subscription;
  private polling?: Subscription;

  ngOnDestroy(): void {
    this.request?.unsubscribe();
    this.polling?.unsubscribe();
  }

  /** Ouverture de la page : reprend la session de ce panier (rechargement) ou en ouvre une nouvelle. */
  start(): void {
    this.stopPolling();
    this.error.set(null);
    if (!this.shop.canCheckout()) {
      this.view.set({ kind: 'blocked', reason: 'no-merchant-key', message: "Le paiement n'est pas configuré pour cette boutique." });
      return;
    }
    if (this.cart.isEmpty()) {
      this.view.set({ kind: 'blocked', reason: 'empty-cart', message: 'Votre panier est vide.' });
      return;
    }
    this.view.set({ kind: 'opening' });
    const stored = this.store.restore(cartSignature(this.cart));
    if (stored) {
      this.resume(stored);
    } else {
      this.openSession();
    }
  }

  /** Nouvelle session pour le même panier (session expirée, paiement refusé ou annulé). */
  restart(): void {
    this.store.clear();
    this.start();
  }

  /**
   * « Payer ». Ignoré si un envoi est déjà en cours (double clic) ; de toute façon le serveur rejoue la même
   * réponse pour le même transactionId : un seul débit.
   */
  submit(card: CardData): void {
    const session = this.store.session();
    if (this.view().kind !== 'form' || !session) {
      return;
    }
    this.error.set(null);
    this.view.set({ kind: 'submitting' });
    this.request = this.api
      .payCheckoutSession({ sessionId: session.sessionId, checkoutPayRequest: { card } }, 'body', false, {
        // Paiement idempotent par le transactionId de la session : une nouvelle tentative sur erreur réseau
        // ou 503 ne peut pas débiter deux fois (l'interceptor retry n'agit qu'avec cette clé).
        context: withIdempotencyKey(session.transactionId),
      })
      .subscribe({
        next: (payment) => this.showPayment(payment),
        error: (error: unknown) => this.onPayError(toApiError(error)),
      });
  }

  /** Envoi d'un code OTP (modale). Jamais rejoué automatiquement : un essai est un essai. */
  submitOtp(otp: string): Observable<Payment> {
    const session = this.store.session();
    if (!session) {
      throw new Error('aucune session de paiement');
    }
    return this.api.submitCheckoutOtp({ sessionId: session.sessionId, otpSubmission: { otp } }, 'body', false, {
      context: withoutRetry(),
    });
  }

  /** Issue de la modale OTP. */
  otpClosed(outcome: OtpOutcome): void {
    if (outcome.kind === 'payment') {
      this.showPayment(outcome.payment);
    } else if (outcome.kind === 'unknown') {
      this.startPolling(null);
    } else {
      const view = this.view();
      if (view.kind === 'otp') {
        this.view.set({ ...view, dismissed: true });
      }
    }
  }

  /** Rouvre la saisie du code après « Annuler ». */
  reopenOtp(): void {
    const view = this.view();
    if (view.kind === 'otp') {
      this.view.set({ ...view, dismissed: false });
    }
  }

  /** « Vérifier à nouveau » après une attente trop longue. */
  checkAgain(): void {
    const view = this.view();
    this.startPolling(view.kind === 'pending' ? view.payment : null);
  }

  private openSession(): void {
    const signature = cartSignature(this.cart);
    this.request = this.api
      .createCheckoutSession({
        checkoutSessionRequest: { amount: this.cart.totalCents(), currency: Currency.MAD, orderReference: orderReference() },
      })
      .subscribe({
        next: (session) => {
          this.store.save(session, signature);
          this.view.set({ kind: 'form' });
        },
        error: (error: unknown) =>
          this.view.set({ kind: 'blocked', reason: 'error', message: toApiError(error).message }),
      });
  }

  private resume(stored: StoredCheckout): void {
    this.request = this.read(stored).subscribe({
      next: (session) => {
        if (session.payment) {
          this.showPayment(session.payment);
        } else if (Date.parse(session.expiresAt) <= Date.now()) {
          this.restart();
        } else {
          this.view.set({ kind: 'form' });
        }
      },
      error: (error: unknown) => {
        const apiError = toApiError(error);
        if (apiError.outcomeUnknown || apiError.status >= 500) {
          this.view.set({ kind: 'blocked', reason: 'error', message: apiError.message });
        } else {
          this.restart();
        }
      },
    });
  }

  private showPayment(payment: Payment): void {
    this.stopPolling();
    if (!isSettled(payment)) {
      this.startPolling(payment);
    } else if (payment.pendingReason === 'OTP_REQUIRED' && payment.status === 'EN_ATTENTE') {
      this.view.set({ kind: 'otp', payment, dismissed: false });
    } else {
      // Statut final : la session est consommée (acceptée, refusée ou annulée)
      if (isApproved(payment)) {
        this.cart.clear();
      }
      this.store.clear();
      this.view.set({ kind: 'result', payment });
    }
  }

  private onPayError(error: ApiError): void {
    if (error.outcomeUnknown) {
      // Le serveur a peut-être traité le paiement : on ne sait pas, donc on interroge (jamais « accepté »)
      this.startPolling(null);
    } else if (SESSION_GONE.has(error.code)) {
      this.store.clear();
      this.view.set({ kind: 'expired', message: error.message });
    } else {
      this.error.set(error.message);
      this.view.set({ kind: 'form' });
    }
  }

  private startPolling(payment: Payment | null): void {
    const stored = this.store.session();
    this.stopPolling();
    if (!stored) {
      return;
    }
    this.view.set({ kind: 'pending', payment, exhausted: false });
    let emptyReads = 0;
    let settled = false;
    this.polling = pollUntil(
      () => this.read(stored),
      (session) => {
        emptyReads = session.payment ? 0 : emptyReads + 1;
        return (session.payment ? isSettled(session.payment) : false) || emptyReads >= EMPTY_POLLS_BEFORE_RETRY;
      },
    ).subscribe({
      next: (session) => {
        if (session.payment && isSettled(session.payment)) {
          settled = true;
          this.showPayment(session.payment);
        } else if (!session.payment && emptyReads >= EMPTY_POLLS_BEFORE_RETRY) {
          // La demande n'est jamais arrivée à l'acquéreur : aucun débit, le client peut renvoyer (même session)
          settled = true;
          this.error.set("Le paiement n'a pas été reçu par la banque : vous n'avez pas été débité. Vous pouvez réessayer.");
          this.view.set({ kind: 'form' });
        } else {
          this.view.set({ kind: 'pending', payment: session.payment ?? null, exhausted: false });
        }
      },
      error: (error: unknown) => {
        const apiError = toApiError(error);
        if (SESSION_GONE.has(apiError.code)) {
          this.store.clear();
          this.view.set({ kind: 'expired', message: apiError.message });
        } else {
          this.markExhausted();
        }
      },
      complete: () => {
        if (!settled) {
          this.markExhausted();
        }
      },
    });
  }

  private markExhausted(): void {
    const view = this.view();
    this.view.set({ kind: 'pending', payment: view.kind === 'pending' ? view.payment : null, exhausted: true });
  }

  private stopPolling(): void {
    this.polling?.unsubscribe();
    this.polling = undefined;
  }

  private read(stored: StoredCheckout): Observable<CheckoutSession> {
    return this.api.getCheckoutSession({ sessionId: stored.sessionId }, 'body', false, {
      context: withTimeout(STATUS_TIMEOUT_MS, withoutRetry()),
    });
  }
}

/** Issue de la modale OTP : paiement reçu, issue inconnue (délai, réseau) ou fermeture sans envoi. */
export type OtpOutcome =
  | { readonly kind: 'payment'; readonly payment: Payment }
  | { readonly kind: 'unknown' }
  | { readonly kind: 'dismissed' };

/** Empreinte du panier : une session couvre exactement ce contenu et ce montant. */
export function cartSignature(cart: CartStore): string {
  const lines = cart
    .lines()
    .map((line) => `${line.product.id}x${line.quantity}`)
    .sort()
    .join(',');
  return `${cart.totalCents()}|${lines}`;
}

/** Référence de commande lisible : CMD-<8 caractères> */
export function orderReference(): string {
  return `CMD-${newUuid().slice(0, 8).toUpperCase()}`;
}
