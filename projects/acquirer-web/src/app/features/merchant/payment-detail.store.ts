import { Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import { ApiError, newUuid, toApiError, withIdempotencyKey } from '@cartati/shared';
import { Payment, PaymentsService, Refund, RefundsService } from '@cartati/shared/api/acquirer';
import { Observable, Subscription, forkJoin } from 'rxjs';
import { canCancel, canCapture, canRefund, refundableCents } from './payment-actions';

export type DetailAction = 'cancel' | 'capture' | 'refund';

/**
 * Détail d'un paiement de l'espace commerçant (une instance par page) : paiement avec historique des statuts,
 * remboursements, et les trois actions (annulation, capture, remboursement).
 *
 * Remboursement : le `refundId` (UUID) est généré à l'ouverture du formulaire et sert d'Idempotency-Key. Il est
 * conservé tant que le remboursement n'a pas abouti : un nouvel essai après une erreur réseau ou un 503 renvoie
 * le même, et l'acquéreur ne crédite qu'une fois. Il change après un succès (remboursement suivant).
 */
@Injectable()
export class PaymentDetailStore implements OnDestroy {
  private readonly payments = inject(PaymentsService);
  private readonly refundsApi = inject(RefundsService);

  readonly payment = signal<Payment | null>(null);
  readonly refunds = signal<readonly Refund[]>([]);
  readonly loading = signal(false);
  /** Erreur de chargement (paiement introuvable, accès refusé...) */
  readonly loadError = signal<string | null>(null);
  /** Action en cours (boutons désactivés : un seul envoi) */
  readonly busy = signal<DetailAction | null>(null);
  readonly actionError = signal<string | null>(null);
  readonly notice = signal<string | null>(null);
  readonly refundId = signal<string>(newUuid());

  readonly canCancel = computed(() => !!this.payment() && canCancel(this.payment() as Payment));
  readonly canCapture = computed(() => !!this.payment() && canCapture(this.payment() as Payment));
  readonly canRefund = computed(() => !!this.payment() && canRefund(this.payment() as Payment));
  readonly refundable = computed(() => (this.payment() ? refundableCents(this.payment() as Payment) : 0));

  private transactionId: string | null = null;
  private subscription?: Subscription;

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
  }

  load(transactionId: string): void {
    this.transactionId = transactionId;
    this.loading.set(true);
    this.loadError.set(null);
    this.subscription?.unsubscribe();
    this.subscription = forkJoin({
      payment: this.payments.getPayment({ transactionId }),
      refunds: this.refundsApi.listRefunds({ transactionId }),
    }).subscribe({
      next: ({ payment, refunds }) => {
        this.payment.set(payment);
        this.refunds.set(refunds);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.loadError.set(toApiError(error).message);
      },
    });
  }

  /** AUTORISEE → ANNULEE : la provision du porteur est libérée. */
  cancel(): void {
    this.run('cancel', (transactionId) => this.payments.cancelPayment({ transactionId }), 'Paiement annulé : le client n’est pas débité.');
  }

  /** AUTORISEE → CAPTUREE pour la totalité du montant autorisé. */
  capture(): void {
    this.run('capture', (transactionId) => this.payments.capturePayment({ transactionId, captureRequest: {} }), 'Paiement capturé.');
  }

  /** Remboursement total ou partiel (centimes), idempotent par refundId ; `done` est appelé après succès. */
  refund(amount: number, reason: string, done: () => void = () => undefined): void {
    const transactionId = this.transactionId;
    if (!transactionId || this.busy()) {
      return;
    }
    const refundId = this.refundId();
    this.busy.set('refund');
    this.actionError.set(null);
    this.notice.set(null);
    this.refundsApi
      .refundPayment(
        { transactionId, idempotencyKey: refundId, refundRequest: { refundId, amount, reason: reason.trim() || undefined } },
        'body',
        false,
        { context: withIdempotencyKey(refundId) },
      )
      .subscribe({
        next: () => {
          this.busy.set(null);
          this.refundId.set(newUuid());
          this.notice.set('Remboursement effectué.');
          done();
          this.load(transactionId);
        },
        error: (error: unknown) => this.onActionError(toApiError(error), transactionId),
      });
  }

  private run(action: DetailAction, call: (transactionId: string) => Observable<Payment>, success: string): void {
    const transactionId = this.transactionId;
    if (!transactionId || this.busy()) {
      return;
    }
    this.busy.set(action);
    this.actionError.set(null);
    this.notice.set(null);
    call(transactionId).subscribe({
      next: () => {
        this.busy.set(null);
        this.notice.set(success);
        // Relecture : historique des statuts et montants à jour
        this.load(transactionId);
      },
      error: (error: unknown) => this.onActionError(toApiError(error), transactionId),
    });
  }

  private onActionError(error: ApiError, transactionId: string): void {
    this.busy.set(null);
    this.actionError.set(
      error.outcomeUnknown
        ? 'Pas de réponse à temps : vérifiez le statut ci-dessous avant de recommencer.'
        : error.message,
    );
    if (error.code === 'IDEMPOTENCY_CONFLICT') {
      this.refundId.set(newUuid());
    }
    // L'état a pu changer (action traitée malgré l'erreur, ou paiement modifié entre-temps)
    this.load(transactionId);
  }
}
