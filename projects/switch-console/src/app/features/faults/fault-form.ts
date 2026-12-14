import { FaultModeRequest, FaultType } from '@cartati/shared/api/switch';

/** Saisie du formulaire de panne (chaînes, telles que tapées) */
export interface FaultFormValue {
  readonly issuerId: string;
  readonly mode: FaultType;
  readonly delayMs: string;
  readonly durationSeconds: string;
}

/** Bornes du contrat switch.yaml (FaultModeRequest) */
export const MAX_DELAY_MS = 60_000;
export const MAX_DURATION_SECONDS = 3600;
/** Au-delà du budget switch → émetteur (5 s) : timeout puis reversal */
export const ISSUER_TIMEOUT_MS = 5000;

/** Valeur spéciale du contrat : la panne vise tous les émetteurs. */
export const ALL_ISSUERS = 'ALL';

const IDENTIFIER_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** Effet attendu de chaque panne, affiché sous le choix (support de la démonstration). */
export const FAULT_EFFECTS: Readonly<Record<FaultType, string>> = {
  NONE: 'Retour à la normale pour cet émetteur.',
  SLOW_BANK: `Délai ajouté avant l'appel à l'émetteur ; au-delà de ${ISSUER_TIMEOUT_MS / 1000} s : timeout, paiement EN_ATTENTE puis reversal.`,
  BANK_DOWN: "L'émetteur ne répond plus : refus BANQUE_INDISPONIBLE, puis le circuit s'ouvre.",
  LOST_RESPONSE: "L'émetteur provisionne mais sa réponse se perd : EN_ATTENTE (jamais AUTORISEE), puis reversal.",
  DUPLICATE_MESSAGE: "Chaque demande part deux fois vers l'émetteur, qui ne doit débiter qu'une fois.",
};

function parseInteger(text: string): number | null {
  const value = text.trim();
  return /^\d{1,9}$/.test(value) ? Number.parseInt(value, 10) : null;
}

/** Erreurs de saisie en français (vide si la panne peut être envoyée). */
export function faultFormErrors(value: FaultFormValue): string[] {
  const errors: string[] = [];
  if (!IDENTIFIER_PATTERN.test(value.issuerId.trim())) {
    errors.push('Choisissez un émetteur.');
  }
  if (value.mode === FaultType.SLOW_BANK) {
    const delay = parseInteger(value.delayMs);
    if (delay === null || delay > MAX_DELAY_MS) {
      errors.push(`Délai obligatoire pour une banque lente : entre 0 et ${MAX_DELAY_MS} ms.`);
    }
  }
  if (value.durationSeconds.trim()) {
    const duration = parseInteger(value.durationSeconds);
    if (duration === null || duration < 1 || duration > MAX_DURATION_SECONDS) {
      errors.push(`Durée entre 1 et ${MAX_DURATION_SECONDS} secondes (vide : jusqu'à la levée).`);
    }
  }
  return errors;
}

/** Corps de POST /api/switch/admin/fault-mode : le délai n'est envoyé que pour SLOW_BANK. */
export function toFaultRequest(value: FaultFormValue): FaultModeRequest {
  const request: { -readonly [K in keyof FaultModeRequest]: FaultModeRequest[K] } = {
    issuerId: value.issuerId.trim(),
    mode: value.mode,
  };
  const delay = parseInteger(value.delayMs);
  if (value.mode === FaultType.SLOW_BANK && delay !== null) {
    request.delayMs = delay;
  }
  const duration = parseInteger(value.durationSeconds);
  if (value.durationSeconds.trim() && duration !== null) {
    request.durationSeconds = duration;
  }
  return request;
}
