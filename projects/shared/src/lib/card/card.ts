/**
 * Contrôles côté client des données de carte (confort de saisie ; l'émetteur reste seul juge).
 * Le PAN, le CVV et l'expiration ne sont jamais stockés ni journalisés : ces fonctions ne gardent rien.
 */

/** Retire espaces et tirets de saisie : « 4111 1111-1111 1111 » → « 4111111111111111 ». */
export function normalizePan(input: string | null | undefined): string {
  return (input ?? '').replace(/[\s-]/g, '');
}

/** Algorithme de Luhn (mod 10) sur un PAN de 13 à 19 chiffres, comme le schéma Pan des contrats. */
export function isLuhnValid(input: string | null | undefined): boolean {
  const pan = normalizePan(input);
  if (!/^\d{13,19}$/.test(pan)) {
    return false;
  }
  let sum = 0;
  let double = false;
  for (let i = pan.length - 1; i >= 0; i--) {
    let digit = pan.charCodeAt(i) - 48;
    if (double) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    sum += digit;
    double = !double;
  }
  return sum % 10 === 0;
}

export interface CardExpiry {
  /** 1 à 12 */
  readonly month: number;
  /** Année sur 4 chiffres */
  readonly year: number;
}

/** « 07/27 », « 07/2027 », « 0727 » → { month: 7, year: 2027 } ; null si illisible. */
export function parseExpiry(input: string | null | undefined): CardExpiry | null {
  const match = /^(\d{2})\s*\/?\s*(\d{2}|\d{4})$/.exec((input ?? '').trim());
  if (!match) {
    return null;
  }
  const month = Number.parseInt(match[1], 10);
  const year = match[2].length === 2 ? 2000 + Number.parseInt(match[2], 10) : Number.parseInt(match[2], 10);
  return month >= 1 && month <= 12 ? { month, year } : null;
}

/** Une carte est valable jusqu'au dernier jour de son mois d'expiration inclus (en UTC, comme l'émetteur). */
export function isExpiryValid(expiry: CardExpiry | null, now: Date = new Date()): boolean {
  if (!expiry) {
    return false;
  }
  const current = now.getUTCFullYear() * 12 + now.getUTCMonth() + 1;
  const expires = expiry.year * 12 + expiry.month;
  return expires >= current && expires <= current + 12 * 20;
}

/** CVV : 3 ou 4 chiffres (schéma CardData.cvv). */
export function isCvvValid(input: string | null | undefined): boolean {
  return /^\d{3,4}$/.test(input ?? '');
}

/**
 * PAN masqué pour l'affichage : seuls les 4 derniers chiffres restent visibles.
 * Accepte un PAN complet (saisie en cours) comme un PAN déjà masqué par le backend (411111******1111).
 */
export function maskPan(input: string | null | undefined): string {
  const value = normalizePan(input);
  if (!value) {
    return '';
  }
  const last4 = value.replace(/\D/g, '').slice(-4);
  if (last4.length < 4) {
    return '••••';
  }
  return `•••• •••• •••• ${last4}`;
}
