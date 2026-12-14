import { formatCents, tryToCents } from '@cartati/shared';
import { AccountResponse, AccountResponseKycLevelEnum } from '@cartati/shared/api/issuer';

export const KYC_LABELS: Readonly<Record<AccountResponseKycLevelEnum, string>> = {
  BASIC: 'Basique',
  VERIFIED: 'Vérifié',
  FULL: 'Complet',
};

/**
 * Marge avant le plafond de solde du niveau KYC (disponible + provisions ≤ plafond), en centimes ;
 * null si l'émetteur n'a pas indiqué de plafond.
 */
export function kycRoom(account: AccountResponse | null | undefined): number | null {
  if (!account || account.maxBalance === undefined) {
    return null;
  }
  return Math.max(0, account.maxBalance - (account.available ?? 0) - (account.held ?? 0));
}

export type TopupResult = { readonly ok: true; readonly amount: number } | { readonly ok: false; readonly error: string };

/**
 * Recharge saisie en dirhams → centimes, vérifiée contre ce que l'app connaît : compte source choisi et assez
 * approvisionné, plafond KYC de la prépayée. L'émetteur reste juge (422 PLAFOND_KYC_DEPASSE, SOLDE_INSUFFISANT).
 */
export function parseTopup(input: string, prepaid: AccountResponse | null | undefined, source: AccountResponse | null | undefined): TopupResult {
  const amount = tryToCents(input);
  if (amount === null || amount === 0) {
    return { ok: false, error: 'Saisissez un montant en dirhams, supérieur à zéro.' };
  }
  if (!source?.id) {
    return { ok: false, error: 'Choisissez le compte courant à débiter.' };
  }
  // Plafond de la carte d'abord : c'est une borne durable, le solde du compte source varie
  const room = kycRoom(prepaid);
  if (room !== null && amount > room) {
    return { ok: false, error: `Au-delà du plafond de votre niveau KYC : ${formatCents(room)} rechargeables au plus.` };
  }
  if (source.available !== undefined && amount > source.available) {
    return { ok: false, error: 'Solde insuffisant sur le compte courant choisi.' };
  }
  return { ok: true, amount };
}
