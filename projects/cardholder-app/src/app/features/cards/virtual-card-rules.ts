import { tryToCents } from '@cartati/shared';
import {
  CardResponse,
  CardResponseStatusEnum,
  CardResponseTypeEnum,
  CardResponseVirtualUsageEnum,
  IssueVirtualCardRequest,
  IssueVirtualCardRequestUsageEnum,
} from '@cartati/shared/api/issuer';

export const VIRTUAL_USAGE_LABELS: Readonly<Record<CardResponseVirtualUsageEnum, string>> = {
  SINGLE_USE: 'Usage unique',
  DURATION: 'Durée limitée',
};

/** Durées proposées (l'émetteur accepte au plus 24 h ; sans choix, il applique son défaut de 4 h). */
export const VALIDITY_CHOICES: readonly { readonly minutes: number; readonly label: string }[] = [
  { minutes: 30, label: '30 minutes' },
  { minutes: 60, label: '1 heure' },
  { minutes: 240, label: '4 heures' },
  { minutes: 720, label: '12 heures' },
  { minutes: 1_440, label: '24 heures' },
];

export const DEFAULT_VALIDITY_MINUTES = 240;

/** Identifiant de commerçant attribué par l'acquéreur (`M-` + 10 caractères) ; le contrat borne à 64. */
const MERCHANT_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

export interface VirtualCardForm {
  readonly fundingAccountId: string;
  /** Montant maximum cumulé, saisi en dirhams */
  readonly maxAmount: string;
  readonly usage: IssueVirtualCardRequestUsageEnum;
  readonly validityMinutes: number;
  /** Commerçant unique autorisé (vide : tous) */
  readonly merchantId: string;
}

export type VirtualCardFormResult =
  | { readonly ok: true; readonly request: IssueVirtualCardRequest }
  | { readonly ok: false; readonly error: string };

/**
 * Saisie de la carte virtuelle → requête de l'émetteur, montants en centimes sans float. Le front vérifie ce
 * qu'il sait vérifier ; le maximum de la banque (5 000 MAD par défaut) reste contrôlé par l'émetteur
 * (422 CARTE_VIRTUELLE_INVALIDE).
 */
export function parseVirtualCardForm(form: VirtualCardForm): VirtualCardFormResult {
  if (!form.fundingAccountId) {
    return { ok: false, error: 'Choisissez le compte courant qui finance la carte.' };
  }
  const maxAmount = tryToCents(form.maxAmount);
  if (maxAmount === null || maxAmount === 0) {
    return { ok: false, error: 'Saisissez un montant maximum en dirhams, supérieur à zéro.' };
  }
  if (!VALIDITY_CHOICES.some((choice) => choice.minutes === form.validityMinutes)) {
    return { ok: false, error: 'Choisissez une durée de validité.' };
  }
  const merchantId = form.merchantId.trim();
  if (merchantId && !MERCHANT_ID_PATTERN.test(merchantId)) {
    return { ok: false, error: 'Identifiant de commerçant invalide (exemple : M-AB12CD34EF).' };
  }
  return {
    ok: true,
    request: {
      fundingAccountId: form.fundingAccountId,
      maxAmount,
      usage: form.usage,
      validityMinutes: form.validityMinutes,
      ...(merchantId ? { merchantId } : {}),
    },
  };
}

/** Une virtuelle reste ACTIVE après sa date de fin : c'est l'émetteur qui la refuse (CARTE_EXPIREE). */
export function isVirtualExpired(card: CardResponse | null, now: number): boolean {
  if (card?.type !== CardResponseTypeEnum.VIRTUAL || !card.validUntil) {
    return false;
  }
  const end = Date.parse(card.validUntil);
  return !Number.isNaN(end) && end <= now;
}

/** Carte virtuelle encore utilisable : active et non échue (une virtuelle à usage unique consommée est USED). */
export function isVirtualUsable(card: CardResponse | null, now: number): boolean {
  return card?.type === CardResponseTypeEnum.VIRTUAL && card.status === CardResponseStatusEnum.ACTIVE && !isVirtualExpired(card, now);
}
