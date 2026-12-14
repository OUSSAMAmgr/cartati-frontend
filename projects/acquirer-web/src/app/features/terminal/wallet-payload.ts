import { isCents } from '@cartati/shared';
import { WalletData } from '@cartati/shared/api/acquirer';

/**
 * Contenu du QR affiché par l'app porteur : le cryptogramme du token-service (contrat token.yaml, schéma
 * Cryptogram) `{token, cryptogram, atc, amount, issuedAt, expiresAt}`. Le terminal n'en transmet que
 * `{token, cryptogram, atc}` (WalletData) ; montant et expiration servent à prévenir le commerçant avant
 * l'envoi (le token-service les vérifie de toute façon : montant lié au cryptogramme, 60 s, usage unique).
 * Le téléphone ne détient jamais le PAN : ce QR non plus.
 */
export interface WalletPayload {
  readonly wallet: WalletData;
  /** Montant pour lequel le cryptogramme a été émis (centimes), s'il est présent */
  readonly amount: number | null;
  readonly expiresAt: Date | null;
}

export type WalletPayloadResult =
  | { readonly ok: true; readonly payload: WalletPayload }
  | { readonly ok: false; readonly error: string };

const TOKEN_PATTERN = /^[0-9]{16}$/;

function fail(error: string): WalletPayloadResult {
  return { ok: false, error };
}

/** Lit et valide le texte d'un QR (scanné ou collé). */
export function parseWalletPayload(text: string | null | undefined): WalletPayloadResult {
  let raw: unknown;
  try {
    raw = JSON.parse((text ?? '').trim());
  } catch {
    return fail("Ce QR code n'est pas un QR de paiement CARTATI.");
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return fail("Ce QR code n'est pas un QR de paiement CARTATI.");
  }
  const { token, cryptogram, atc, amount, expiresAt } = raw as Record<string, unknown>;
  if (typeof token !== 'string' || !TOKEN_PATTERN.test(token)) {
    return fail('QR code invalide : token absent ou mal formé.');
  }
  if (typeof cryptogram !== 'string' || cryptogram.length < 16 || cryptogram.length > 128) {
    return fail('QR code invalide : cryptogramme absent ou mal formé.');
  }
  if (!isCents(atc) || atc < 1) {
    return fail('QR code invalide : compteur (ATC) absent ou mal formé.');
  }
  if (amount !== undefined && (!isCents(amount) || amount <= 0)) {
    return fail('QR code invalide : montant mal formé.');
  }
  let expiry: Date | null = null;
  if (expiresAt !== undefined) {
    expiry = typeof expiresAt === 'string' ? new Date(expiresAt) : null;
    if (!expiry || Number.isNaN(expiry.getTime())) {
      return fail("QR code invalide : date d'expiration mal formée.");
    }
  }
  return {
    ok: true,
    payload: { wallet: { token, cryptogram, atc }, amount: (amount as number | undefined) ?? null, expiresAt: expiry },
  };
}

/** Raison de ne pas envoyer ce QR pour ce montant (null si rien ne s'y oppose). */
export function walletPayloadProblem(payload: WalletPayload, amountCents: number, now: Date = new Date()): string | null {
  if (payload.expiresAt && payload.expiresAt.getTime() <= now.getTime()) {
    return 'QR code expiré. Demandez au client d’en générer un nouveau.';
  }
  if (payload.amount !== null && payload.amount !== amountCents) {
    return 'Le montant du QR code ne correspond pas au montant saisi.';
  }
  return null;
}
