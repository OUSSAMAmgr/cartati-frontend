import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import { ApiError, newUuid, toApiError, withIdempotencyKey, withTimeout, withoutRetry } from '@cartati/shared';
import { CardData, Channel, Currency, Payment, PaymentsService, WalletData } from '@cartati/shared/api/acquirer';
import { Observable, Subscription, catchError, of, throwError } from 'rxjs';
import { MerchantContext } from '../../core/merchant-context';
import { EMPTY_POLLS_BEFORE_RETRY, STATUS_TIMEOUT_MS } from '../checkout/checkout-flow';
import { isSettled, pollUntil } from '../checkout/payment-polling';

/** Ce que montre le terminal. */
export type TerminalView =
  | { readonly kind: 'loading' }
  | { readonly kind: 'blocked'; readonly message: string }
  | { readonly kind: 'entry' }
  | { readonly kind: 'submitting' }
  | { readonly kind: 'pending'; readonly payment: Payment | null; readonly exhausted: boolean }
  | { readonly kind: 'result'; readonly payment: Payment };

/** Moyen de paiement présenté au terminal : carte saisie (POS) ou QR du portefeuille (WALLET). */
export type TerminalTender =
  | { readonly channel: Channel.POS; readonly card: CardData }
  | { readonly channel: Channel.WALLET; readonly wallet: WalletData };

/**
 * Déroulé d'une vente au terminal (une instance par page) :
 *   nouvelle vente (transactionId généré) → montant + carte ou QR → POST /payments → ticket ;
 *   toute issue inconnue (délai dépassé, réseau, 202) → « en attente » et lecture du statut, jamais « accepté ».
 * Le même transactionId est renvoyé tant que la vente n'est pas terminée : un double appui ou une nouvelle
 * tentative ne débite qu'une fois (l'acquéreur rejoue la réponse stockée).
 */
@Injectable()
export class TerminalFlow implements OnDestroy {
  private readonly api = inject(PaymentsService);
  private readonly merchants = inject(MerchantContext);

  readonly view = signal<TerminalView>({ kind: 'loading' });
  readonly error = signal<string | null>(null);
  /** Identifiant de la vente en cours, généré à son ouverture */
  readonly transactionId = signal<string>(newUuid());
  readonly merchant = this.merchants.merchant;

  private request?: Subscription;
  private polling?: Subscription;

  ngOnDestroy(): void {
    this.request?.unsubscribe();
    this.stopPolling();
  }

  /** Ouverture du terminal : il faut le commerçant de l'utilisateur (merchantId de la demande). */
  start(): void {
    this.view.set({ kind: 'loading' });
    this.request = this.merchants.load().subscribe({
      next: () => this.view.set({ kind: 'entry' }),
      error: (error: unknown) => {
        const apiError = toApiError(error);
        this.view.set({
          kind: 'blocked',
          message: apiError.status === 404 ? "Aucun commerçant n'est associé à ce compte." : apiError.message,
        });
      },
    });
  }

  /** Vente suivante : nouvel identifiant. */
  newSale(): void {
    this.stopPolling();
    this.error.set(null);
    this.transactionId.set(newUuid());
    this.view.set(this.merchant() ? { kind: 'entry' } : { kind: 'loading' });
  }

  /** « Encaisser ». Ignoré si une demande est déjà partie (double appui). */
  submit(amount: number, tender: TerminalTender): void {
    const merchant = this.merchant();
    if (this.view().kind !== 'entry' || !merchant) {
      return;
    }
    if (amount <= 0) {
      this.error.set('Saisissez un montant.');
      return;
    }
    const transactionId = this.transactionId();
    this.error.set(null);
    this.view.set({ kind: 'submitting' });
    this.request = this.api
      .createPayment(
        {
          idempotencyKey: transactionId,
          paymentRequest: { transactionId, merchantId: merchant.merchantId, amount, currency: Currency.MAD, ...tender },
        },
        'body',
        false,
        // Idempotent par le transactionId : l'interceptor retry peut renvoyer sur erreur réseau ou 503
        { context: withIdempotencyKey(transactionId) },
      )
      .subscribe({
        next: (payment) => this.showPayment(payment),
        error: (error: unknown) => this.onPayError(toApiError(error)),
      });
  }

  /** « Vérifier à nouveau » après une attente trop longue. */
  checkAgain(): void {
    const view = this.view();
    this.startPolling(view.kind === 'pending' ? view.payment : null);
  }

  private showPayment(payment: Payment): void {
    this.stopPolling();
    if (isSettled(payment)) {
      this.view.set({ kind: 'result', payment });
    } else {
      this.startPolling(payment);
    }
  }

  private onPayError(error: ApiError): void {
    if (error.outcomeUnknown) {
      // L'acquéreur a peut-être traité la demande : on lit le statut, on n'affiche jamais « accepté »
      this.startPolling(null);
      return;
    }
    if (error.code === 'IDEMPOTENCY_CONFLICT') {
      // Ce transactionId a déjà servi avec d'autres données : la correction devient une nouvelle vente
      this.transactionId.set(newUuid());
    }
    // Refus de forme (422 CARTE_INVALIDE, BIN_INCONNU, 400...) : rien n'est conservé, même transactionId
    this.error.set(error.message);
    this.view.set({ kind: 'entry' });
  }

  private startPolling(payment: Payment | null): void {
    this.stopPolling();
    this.view.set({ kind: 'pending', payment, exhausted: false });
    let emptyReads = 0;
    let settled = false;
    this.polling = pollUntil(
      () => this.read(this.transactionId()),
      (found) => {
        emptyReads = found ? 0 : emptyReads + 1;
        return (found ? isSettled(found) : false) || emptyReads >= EMPTY_POLLS_BEFORE_RETRY;
      },
    ).subscribe({
      next: (found) => {
        if (found && isSettled(found)) {
          settled = true;
          this.view.set({ kind: 'result', payment: found });
        } else if (!found && emptyReads >= EMPTY_POLLS_BEFORE_RETRY) {
          // Demande jamais arrivée : aucun débit possible, on peut la renvoyer avec le même transactionId
          settled = true;
          this.error.set("Le paiement n'a pas été reçu par la banque : le client n'a pas été débité. Vous pouvez réessayer.");
          this.view.set({ kind: 'entry' });
        } else {
          this.view.set({ kind: 'pending', payment: found ?? null, exhausted: false });
        }
      },
      error: () => this.markExhausted(),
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

  /** Statut de la vente ; null si l'acquéreur ne la connaît pas (404). */
  private read(transactionId: string): Observable<Payment | null> {
    return this.api
      .getPayment({ transactionId }, 'body', false, { context: withTimeout(STATUS_TIMEOUT_MS, withoutRetry()) })
      .pipe(
        catchError((error: unknown) => {
          const apiError = toApiError(error);
          return apiError.status === 404 ? of(null) : throwError(() => apiError);
        }),
      );
  }
}
