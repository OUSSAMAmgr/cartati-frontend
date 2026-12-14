/**
 * Montants en centimes (entiers), comme dans les contrats (schéma Amount, int64).
 * Aucune opération en virgule flottante : la conversion travaille sur les chiffres de la chaîne saisie
 * (« 1,15 » → « 1 » + « 15 » → 115), jamais par 1.15 * 100 (qui vaut 114.99999999999999).
 */

/** Plus grand montant accepté : 9 999 999 999,99 (10 chiffres avant la virgule). */
export const MAX_AMOUNT_CENTS = 999_999_999_999;

/** Partie entière (après retrait des espaces) puis au plus 2 décimales après une virgule ou un point. */
const AMOUNT_PATTERN = /^(\d{1,10})(?:[.,](\d{1,2}))?$/;

export class InvalidAmountError extends Error {
  constructor(readonly input: string) {
    super(`Montant invalide : « ${input} »`);
    this.name = 'InvalidAmountError';
  }
}

/** Retire les espaces (y compris insécables) et les espaces de groupement saisis par l'utilisateur. */
function normalize(input: string): string {
  return input.replace(/[\s\u00a0\u202f]/g, '');
}

/**
 * Convertit un montant saisi (« 12 », « 12,5 », « 12.50 », « 1 234,56 ») en centimes.
 * @throws InvalidAmountError si la saisie n'est pas un montant positif à 2 décimales au plus.
 */
export function toCents(input: string): number {
  const match = AMOUNT_PATTERN.exec(normalize(input ?? ''));
  if (!match) {
    throw new InvalidAmountError(input);
  }
  const units = match[1];
  const fraction = (match[2] ?? '').padEnd(2, '0');
  // Concaténation de chiffres puis lecture en base 10 : un entier exact, aucun float intermédiaire.
  const cents = Number.parseInt(units + fraction, 10);
  if (!Number.isSafeInteger(cents) || cents > MAX_AMOUNT_CENTS) {
    throw new InvalidAmountError(input);
  }
  return cents;
}

/** Comme toCents, mais renvoie null pour une saisie invalide (formulaires). */
export function tryToCents(input: string | null | undefined): number | null {
  try {
    return toCents(input ?? '');
  } catch {
    return null;
  }
}

/** Vérifie qu'une valeur reçue est bien un nombre entier de centimes. */
export function isCents(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function requireCents(cents: number): void {
  if (!isCents(cents)) {
    throw new RangeError(`Un montant doit être un entier de centimes : ${cents}`);
  }
}

/** Découpe en partie entière et centimes sur l'écriture décimale de l'entier (aucune division). */
function split(cents: number): { negative: boolean; units: string; fraction: string } {
  requireCents(cents);
  const digits = String(Math.abs(cents)).padStart(3, '0');
  return {
    negative: cents < 0,
    units: digits.slice(0, -2),
    fraction: digits.slice(-2),
  };
}

/** 1250 → « 12.50 » (sans devise ni groupement : champs de saisie, export CSV). */
export function centsToDecimalString(cents: number): string {
  const { negative, units, fraction } = split(cents);
  return `${negative ? '-' : ''}${units}.${fraction}`;
}

/**
 * 123456 → « 1.234,56 MAD » (Intl.NumberFormat, locale fr-MA par défaut).
 * Intl ne reçoit que la partie entière (un entier exact) ; les centimes sont recollés tels quels : aucun arrondi.
 */
export function formatCents(cents: number, currency = 'MAD', locale = 'fr-MA'): string {
  const { negative, units, fraction } = split(cents);
  const parts = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).formatToParts(Number.parseInt(units, 10));
  const text = parts.map((part) => (part.type === 'fraction' ? fraction : part.value)).join('');
  return negative ? `-${text}` : text;
}
