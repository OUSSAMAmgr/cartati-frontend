import { CardResponse, CardResponseStatusEnum } from '@cartati/shared/api/issuer';
import { Cryptogram, TokenView, TokenViewStatusEnum } from '@cartati/shared/api/token';
import { isVirtualExpired } from '../cards/virtual-card-rules';

/** Durée de vie d'un cryptogramme selon le contrat token.yaml (expiresAt = issuedAt + 60 s) */
export const CRYPTOGRAM_TTL_MS = 60_000;

/**
 * Contenu du QR : la réponse `Cryptogram` du token-service, champs choisis un par un (rien d'autre ne fuit dans
 * le QR). Le terminal de A n'envoie que {token, cryptogram, atc} ; montant et expiration lui servent à prévenir
 * le commerçant. Jamais de PAN : le téléphone ne le connaît pas.
 */
export function walletQrPayload(cryptogram: Cryptogram): string {
  const { token, cryptogram: value, atc, amount, issuedAt, expiresAt } = cryptogram;
  return JSON.stringify({ token, cryptogram: value, atc, amount, issuedAt, expiresAt });
}

/**
 * Durée de vie annoncée par le serveur (expiresAt - issuedAt), comptée à partir de la réception sur le téléphone :
 * le compte à rebours ne dépend pas d'un écart d'horloge entre le téléphone et le serveur. Un QR affiché « encore
 * valable » peut donc au pire expirer un peu avant (le token-service est seul juge : CRYPTOGRAMME_EXPIRE).
 */
export function cryptogramLifetimeMs(cryptogram: Cryptogram): number {
  const lifetime = Date.parse(cryptogram.expiresAt) - Date.parse(cryptogram.issuedAt);
  return Number.isNaN(lifetime) || lifetime <= 0 ? CRYPTOGRAM_TTL_MS : Math.min(lifetime, CRYPTOGRAM_TTL_MS);
}

/** Tokens de ce téléphone encore utilisables (le porteur peut en avoir sur d'autres appareils) */
export function deviceTokens(tokens: readonly TokenView[], device: string): TokenView[] {
  return tokens.filter((token) => token.status === TokenViewStatusEnum.ACTIVE && token.deviceId === device);
}

/** Cartes que l'on peut ajouter au portefeuille de ce téléphone : actives, non échues, pas déjà ajoutées */
export function walletEligibleCards(cards: readonly CardResponse[], tokens: readonly TokenView[], now: number): CardResponse[] {
  const inWallet = new Set(tokens.map((token) => token.cardId));
  return cards.filter(
    (card) => !!card.id && card.status === CardResponseStatusEnum.ACTIVE && !isVirtualExpired(card, now) && !inWallet.has(card.id),
  );
}
