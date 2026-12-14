import { CircuitState, CircuitStateStateEnum, FaultMode, FaultType } from '@cartati/shared/api/switch';

/** Libellés français des états du circuit breaker (Resilience4j). */
export const CIRCUIT_STATE_LABELS: Readonly<Record<CircuitStateStateEnum, string>> = {
  CLOSED: 'Fermé (trafic normal)',
  OPEN: 'Ouvert (appels refusés)',
  HALF_OPEN: 'Semi-ouvert (appels d’essai)',
  DISABLED: 'Désactivé',
  FORCED_OPEN: 'Forcé ouvert',
  METRICS_ONLY: 'Mesure seulement',
};

export type CircuitSeverity = 'ok' | 'warn' | 'down';

export function circuitSeverity(state: CircuitStateStateEnum): CircuitSeverity {
  switch (state) {
    case CircuitStateStateEnum.OPEN:
    case CircuitStateStateEnum.FORCED_OPEN:
      return 'down';
    case CircuitStateStateEnum.HALF_OPEN:
      return 'warn';
    default:
      return 'ok';
  }
}

const PERCENT = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

/**
 * Taux Resilience4j (pourcentage, -1 tant que la fenêtre n'a pas assez d'appels) : « — » si non calculé.
 * Ce n'est pas un montant : l'arrondi d'affichage passe par Intl.
 */
export function rateLabel(rate: number): string {
  return rate < 0 || !Number.isFinite(rate) ? '—' : `${PERCENT.format(rate)} %`;
}

export function bulkheadLabel(circuit: CircuitState): string {
  return `${circuit.bulkheadAvailable} / ${circuit.bulkheadMax} libres`;
}

/** Libellés français des pannes simulées (contrat switch.yaml). */
export const FAULT_TYPE_LABELS: Readonly<Record<FaultType, string>> = {
  NONE: 'Aucune (retour à la normale)',
  SLOW_BANK: 'Banque lente (délai ajouté)',
  BANK_DOWN: 'Banque en panne',
  LOST_RESPONSE: 'Réponse perdue',
  DUPLICATE_MESSAGE: 'Message dupliqué',
};

/** Résumé d'une panne active : type, délai éventuel et fin programmée. */
export function faultSummary(fault: FaultMode | undefined | null): string {
  if (!fault || fault.mode === FaultType.NONE) {
    return 'Aucune';
  }
  const parts = [FAULT_TYPE_LABELS[fault.mode]];
  if (fault.mode === FaultType.SLOW_BANK && typeof fault.delayMs === 'number') {
    parts.push(`${fault.delayMs} ms`);
  }
  if (fault.expiresAt) {
    parts.push(`jusqu'à ${fault.expiresAt.slice(11, 19)} UTC`);
  }
  return parts.join(' · ');
}
