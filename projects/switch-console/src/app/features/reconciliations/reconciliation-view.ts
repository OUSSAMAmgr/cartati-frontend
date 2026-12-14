import { Discrepancy, DiscrepancyType, Reconciliation, ReconciliationStatus } from '@cartati/shared/api/issuer';

export const RECONCILIATION_STATUS_LABELS: Readonly<Record<ReconciliationStatus, string>> = {
  COMPLETED: 'Terminée',
  INVALID_FILE: 'Fichier rejeté',
};

/** Écarts remontés par l'émetteur (contrat issuer.yaml). */
export const DISCREPANCY_LABELS: Readonly<Record<DiscrepancyType, string>> = {
  MANQUANT_CHEZ_EMETTEUR: "Ligne du fichier inconnue de l'émetteur",
  MANQUANT_DANS_FICHIER: "Opération de l'émetteur absente du fichier",
  MONTANT_DIFFERENT: 'Montant différent',
};

/** Résumé d'une réconciliation : rapprochées / écarts, ou motif du rejet du fichier. */
export function reconciliationSummary(reconciliation: Reconciliation): string {
  if (reconciliation.status === ReconciliationStatus.INVALID_FILE) {
    return `Fichier rejeté : ${reconciliation.invalidReason ?? 'motif non précisé'}`;
  }
  const discrepancies = reconciliation.discrepancyCount;
  const gaps = discrepancies === 0 ? 'aucun écart' : discrepancies === 1 ? '1 écart' : `${discrepancies} écarts`;
  return `${reconciliation.matchedCount} opération(s) rapprochée(s), ${gaps}`;
}

/** Totaux du fichier et de l'émetteur différents (en centimes) : à signaler même si les lignes sont rapprochées. */
export function totalsDiffer(reconciliation: Reconciliation): boolean {
  return (
    reconciliation.fileCaptureTotal !== reconciliation.issuerCaptureTotal ||
    reconciliation.fileRefundTotal !== reconciliation.issuerRefundTotal ||
    reconciliation.fileLineCount !== reconciliation.issuerLineCount
  );
}

/** Écarts regroupés par type, dans l'ordre des libellés (pour des sections stables à l'écran). */
export function groupDiscrepancies(discrepancies: readonly Discrepancy[] | undefined): { type: DiscrepancyType; label: string; items: Discrepancy[] }[] {
  return (Object.keys(DISCREPANCY_LABELS) as DiscrepancyType[])
    .map((type) => ({ type, label: DISCREPANCY_LABELS[type], items: (discrepancies ?? []).filter((d) => d.type === type) }))
    .filter((group) => group.items.length > 0);
}
