import { Injectable, signal } from '@angular/core';
import { CheckoutSession } from '@cartati/shared/api/acquirer';

/** Ce que la page garde d'une session de paiement : jamais de donnée de carte. */
export interface StoredCheckout {
  readonly sessionId: string;
  /** Généré par l'acquéreur à l'ouverture de la page : un retry ou un double clic garde le même */
  readonly transactionId: string;
  /** Jeton de la session (X-Checkout-Token) : ne permet que de payer et lire CETTE session */
  readonly checkoutToken: string;
  readonly merchantName: string;
  readonly amount: number;
  readonly currency: string;
  readonly orderReference?: string;
  readonly expiresAt: string;
  /** Contenu du panier au moment de l'ouverture : un autre panier ouvre une autre session */
  readonly cartSignature: string;
}

export const CHECKOUT_STORAGE_KEY = 'cartati.shop.checkout';

/**
 * Session de paiement en cours. Conservée dans sessionStorage (onglet seulement) pour qu'un rechargement
 * de la page REPRENNE la même session (même transactionId) au lieu d'en ouvrir une seconde : sans cela,
 * recharger après « Payer » pourrait conduire à payer deux fois la même commande.
 */
@Injectable({ providedIn: 'root' })
export class CheckoutSessionStore {
  private readonly current = signal<StoredCheckout | null>(read());

  readonly session = this.current.asReadonly();

  /** Jeton envoyé par le client généré (credentials.checkoutToken) */
  readonly token = (): string | undefined => this.current()?.checkoutToken;

  /** Session stockée pour ce panier, sinon null (et l'ancienne est oubliée). */
  restore(cartSignature: string): StoredCheckout | null {
    const stored = this.current();
    if (stored && stored.cartSignature !== cartSignature) {
      this.clear();
      return null;
    }
    return stored;
  }

  save(session: CheckoutSession, cartSignature: string): StoredCheckout {
    if (!session.checkoutToken) {
      throw new Error('checkoutToken absent de la réponse de création de session');
    }
    const stored: StoredCheckout = {
      sessionId: session.sessionId,
      transactionId: session.transactionId,
      checkoutToken: session.checkoutToken,
      merchantName: session.merchantName,
      amount: session.amount,
      currency: session.currency,
      orderReference: session.orderReference,
      expiresAt: session.expiresAt,
      cartSignature,
    };
    this.current.set(stored);
    write(stored);
    return stored;
  }

  clear(): void {
    this.current.set(null);
    write(null);
  }
}

function read(): StoredCheckout | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(CHECKOUT_STORAGE_KEY) ?? 'null');
    if (value && typeof value === 'object') {
      const candidate = value as Partial<StoredCheckout>;
      const complete = ['sessionId', 'transactionId', 'checkoutToken', 'expiresAt', 'cartSignature'].every(
        (key) => typeof candidate[key as keyof StoredCheckout] === 'string',
      );
      return complete && Number.isInteger(candidate.amount) ? (candidate as StoredCheckout) : null;
    }
  } catch {
    // illisible : ignoré
  }
  return null;
}

function write(value: StoredCheckout | null): void {
  try {
    if (value) {
      sessionStorage.setItem(CHECKOUT_STORAGE_KEY, JSON.stringify(value));
    } else {
      sessionStorage.removeItem(CHECKOUT_STORAGE_KEY);
    }
  } catch {
    // stockage indisponible : la session reste en mémoire
  }
}
