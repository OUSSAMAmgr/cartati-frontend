import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { toApiError, tryToCents } from '@cartati/shared';
import { Currency, CryptogramsService } from '@cartati/shared/api/token';
import { finalize } from 'rxjs';
import { formatRemaining, injectNow } from '../../core/countdown';
import { cryptogramLifetimeMs, walletQrPayload } from './wallet-rules';

export interface ShownQr {
  /** Texte encodé dans le QR (réponse Cryptogram du token-service) */
  readonly payload: string;
  readonly amount: number;
  readonly atc: number;
  /** Fin de validité en heure du téléphone (réception + durée de vie annoncée) */
  readonly validUntil: number;
}

/**
 * Paiement par QR (une instance par écran) : le porteur saisit le montant, l'app demande un cryptogramme à usage
 * unique lié à ce montant (60 s, ATC incrémenté), l'affiche en QR avec un compte à rebours puis l'efface à
 * l'expiration. Pas de nouvel essai automatique (chaque demande incrémente l'ATC) ; un QR expiré se régénère.
 */
@Injectable()
export class QrPaymentStore {
  private readonly api = inject(CryptogramsService);
  private readonly now = injectNow(250);

  private readonly shown = signal<ShownQr | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  readonly remainingMs = computed(() => Math.max(0, (this.shown()?.validUntil ?? 0) - this.now()));
  /** QR affiché tant qu'il est valable ; effacé ensuite (un QR expiré ne doit pas être présenté au terminal) */
  readonly qr = computed(() => (this.remainingMs() > 0 ? this.shown() : null));
  readonly expired = computed(() => this.shown() !== null && this.remainingMs() === 0);
  readonly countdown = computed(() => formatRemaining(this.remainingMs()));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.shown.set(null));
  }

  /** @returns false si le montant est refusé avant l'envoi */
  generate(token: string, amountInput: string): boolean {
    if (this.busy()) {
      return false;
    }
    const amount = tryToCents(amountInput);
    if (amount === null || amount === 0) {
      this.error.set('Saisissez le montant à payer en dirhams, supérieur à zéro.');
      return false;
    }
    this.busy.set(true);
    this.error.set(null);
    this.shown.set(null);
    this.api
      .generateCryptogram({ token, cryptogramRequest: { amount, currency: Currency.MAD } })
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (cryptogram) =>
          this.shown.set({
            payload: walletQrPayload(cryptogram),
            amount: cryptogram.amount,
            atc: cryptogram.atc,
            validUntil: Date.now() + cryptogramLifetimeMs(cryptogram),
          }),
        error: (error: unknown) => this.error.set(toApiError(error).message),
      });
    return true;
  }

  clear(): void {
    this.shown.set(null);
  }
}
