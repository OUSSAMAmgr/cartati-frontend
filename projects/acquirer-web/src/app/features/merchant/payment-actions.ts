import { Payment, TransactionStatus } from '@cartati/shared/api/acquirer';

/**
 * Actions possibles sur un paiement, d'après son statut (transitions du contrat acquirer.yaml) :
 *   AUTORISEE → ANNULEE (annulation) ou CAPTUREE (capture) ;
 *   CAPTUREE / REMBOURSEE partielle → remboursement, dans la limite du montant capturé non remboursé.
 * Le serveur reste juge (409 TRANSITION_INTERDITE, 422 REMBOURSEMENT_EXCESSIF) : l'écran évite seulement
 * de proposer ce qui sera refusé.
 */
export function canCancel(payment: Payment): boolean {
  return payment.status === TransactionStatus.AUTORISEE;
}

export function canCapture(payment: Payment): boolean {
  return payment.status === TransactionStatus.AUTORISEE;
}

/** Montant encore remboursable, en centimes (capturé − déjà remboursé). */
export function refundableCents(payment: Payment): number {
  if (payment.status !== TransactionStatus.CAPTUREE && payment.status !== TransactionStatus.REMBOURSEE) {
    return 0;
  }
  const captured = payment.capturedAmount ?? payment.amount;
  return Math.max(0, captured - (payment.refundedAmount ?? 0));
}

export function canRefund(payment: Payment): boolean {
  return refundableCents(payment) > 0;
}

/** Problème d'un montant de remboursement (centimes, null si la saisie est illisible), sinon null. */
export function refundAmountProblem(amount: number | null, refundable: number): string | null {
  if (amount === null || amount <= 0) {
    return 'Saisissez un montant positif (ex. 12,50).';
  }
  if (amount > refundable) {
    return 'Le remboursement dépasse le montant restant remboursable.';
  }
  return null;
}
