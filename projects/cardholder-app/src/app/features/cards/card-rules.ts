import { tryToCents } from '@cartati/shared';
import {
  BlockCardRequestReasonEnum,
  CardResponse,
  CardResponseBlockReasonEnum,
  CardResponseStatusEnum,
  CardResponseTypeEnum,
} from '@cartati/shared/api/issuer';

export const CARD_TYPE_LABELS: Readonly<Record<CardResponseTypeEnum, string>> = {
  CLASSIC: 'Carte classique',
  PREPAID: 'Carte prépayée',
  VIRTUAL: 'Carte virtuelle',
};

export const CARD_STATUS_LABELS: Readonly<Record<CardResponseStatusEnum, string>> = {
  ACTIVE: 'Active',
  BLOCKED: 'Bloquée',
  USED: 'Utilisée',
  CLOSED: 'Clôturée',
};

export const BLOCK_REASON_LABELS: Readonly<Record<CardResponseBlockReasonEnum, string>> = {
  TEMPORARY: 'Blocage temporaire',
  LOST: 'Opposition : carte perdue',
  STOLEN: 'Opposition : carte volée',
};

/** Couleur Ionic du statut */
export function cardStatusColor(card: CardResponse): string {
  switch (card.status) {
    case CardResponseStatusEnum.ACTIVE:
      return 'success';
    case CardResponseStatusEnum.BLOCKED:
      return card.blockReason === CardResponseBlockReasonEnum.TEMPORARY ? 'warning' : 'danger';
    default:
      return 'medium';
  }
}

export interface CardActions {
  /** Blocage temporaire (réversible par le porteur) */
  readonly canBlock: boolean;
  /** Opposition pour perte ou vol (définitive) : aussi sur une carte bloquée temporairement */
  readonly canOppose: boolean;
  /** Seul un blocage temporaire se lève ; une opposition est définitive (409 OPPOSITION_DEFINITIVE) */
  readonly canUnblock: boolean;
  readonly canChangeLimits: boolean;
  /** Recharge depuis un compte courant : prépayée active */
  readonly canTopUp: boolean;
  /** Clôture d'une prépayée (solde remboursé) ou révocation d'une virtuelle ; une classique ne se clôture pas */
  readonly canClose: boolean;
}

/**
 * Actions proposées selon l'état de la carte (règles de l'entité Card de l'émetteur, qui reste juge).
 * Virtuelle : ni opposition ni plafonds (son montant maximum en tient lieu) ; on la révoque.
 */
export function cardActions(card: CardResponse | null): CardActions {
  const active = card?.status === CardResponseStatusEnum.ACTIVE;
  const temporarilyBlocked =
    card?.status === CardResponseStatusEnum.BLOCKED && card.blockReason === CardResponseBlockReasonEnum.TEMPORARY;
  const virtual = card?.type === CardResponseTypeEnum.VIRTUAL;
  return {
    canBlock: active,
    canOppose: !virtual && (active || temporarilyBlocked),
    canUnblock: temporarilyBlocked,
    canChangeLimits: !virtual && (active || card?.status === CardResponseStatusEnum.BLOCKED),
    canTopUp: active && card?.type === CardResponseTypeEnum.PREPAID,
    canClose: !!card && card.type !== CardResponseTypeEnum.CLASSIC && card.status !== CardResponseStatusEnum.CLOSED,
  };
}

export const OPPOSITION_REASONS: readonly BlockCardRequestReasonEnum[] = [BlockCardRequestReasonEnum.LOST, BlockCardRequestReasonEnum.STOLEN];

export type LimitsResult =
  | { readonly ok: true; readonly dailyLimit: number; readonly monthlyLimit: number }
  | { readonly ok: false; readonly error: string };

/**
 * Plafonds saisis en texte (« 5 000 », « 1500,50 ») convertis en centimes sans float. Vérifie ce que le front
 * sait vérifier (montants valides, non nuls, journalier ≤ mensuel) ; les maximums de la banque sont
 * contrôlés par l'émetteur (422 PLAFONDS_INVALIDES).
 */
export function parseLimits(dailyInput: string, monthlyInput: string): LimitsResult {
  const dailyLimit = tryToCents(dailyInput);
  const monthlyLimit = tryToCents(monthlyInput);
  if (dailyLimit === null || monthlyLimit === null) {
    return { ok: false, error: 'Saisissez des montants en dirhams, avec deux décimales au plus.' };
  }
  if (dailyLimit === 0 || monthlyLimit === 0) {
    return { ok: false, error: 'Un plafond doit être supérieur à zéro.' };
  }
  if (dailyLimit > monthlyLimit) {
    return { ok: false, error: 'Le plafond journalier ne peut pas dépasser le plafond mensuel.' };
  }
  return { ok: true, dailyLimit, monthlyLimit };
}
