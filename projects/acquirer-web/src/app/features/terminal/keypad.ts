/**
 * Pavé numérique du terminal, comme un TPE : on tape les chiffres et le montant se remplit par la droite
 * (« 1 », « 2 », « 5 », « 0 » → 12,50). L'état est la chaîne des chiffres saisis ; le montant en centimes en
 * est la lecture entière, sans aucun calcul en virgule flottante.
 */
export type KeypadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '00' | 'clear' | 'back';

/** 9 chiffres au plus : 9 999 999,99 MAD (bien au-delà de tout plafond de carte) */
export const KEYPAD_MAX_DIGITS = 9;

export const KEYPAD_LAYOUT: readonly KeypadKey[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'back'];

/** Nouvel état après une touche (les zéros de tête sont ignorés, la saisie trop longue aussi). */
export function pressKey(digits: string, key: KeypadKey): string {
  switch (key) {
    case 'clear':
      return '';
    case 'back':
      return digits.slice(0, -1);
    default: {
      const next = (digits + key).replace(/^0+/, '');
      return next.length > KEYPAD_MAX_DIGITS ? digits : next;
    }
  }
}

/** Touche du clavier physique correspondante (chiffres, Retour arrière, Échap), sinon null. */
export function keyFromKeyboard(key: string): KeypadKey | null {
  if (/^[0-9]$/.test(key)) {
    return key as KeypadKey;
  }
  if (key === 'Backspace') {
    return 'back';
  }
  return key === 'Escape' || key === 'Delete' ? 'clear' : null;
}

export function digitsToCents(digits: string): number {
  return digits === '' ? 0 : Number.parseInt(digits, 10);
}

/** Saisie du pavé correspondant à un montant (montant lu dans un QR). */
export function centsToDigits(cents: number): string {
  return cents > 0 ? String(cents) : '';
}
