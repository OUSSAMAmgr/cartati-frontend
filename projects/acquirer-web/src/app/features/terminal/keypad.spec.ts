import { KEYPAD_MAX_DIGITS, KeypadKey, centsToDigits, digitsToCents, keyFromKeyboard, pressKey } from './keypad';

const type = (keys: KeypadKey[], start = '') => keys.reduce(pressKey, start);

describe('pavé numérique du terminal', () => {
  it('fills_the_amount_from_the_right_like_a_payment_terminal', () => {
    const digits = type(['1', '2', '5', '0']);
    expect(digits).toBe('1250');
    expect(digitsToCents(digits)).toBe(1250);
    expect(digitsToCents(type(['5']))).toBe(5);
  });

  it('ignores_leading_zeros_and_handles_double_zero', () => {
    expect(type(['0', '0', '0'])).toBe('');
    expect(type(['00', '7'])).toBe('7');
    expect(digitsToCents(type(['4', '5', '00']))).toBe(4500);
  });

  it('corrects_with_backspace_and_clear', () => {
    expect(type(['1', '2', '3', 'back'])).toBe('12');
    expect(type(['back'])).toBe('');
    expect(type(['9', '9', 'clear'])).toBe('');
    expect(digitsToCents('')).toBe(0);
  });

  it('refuses_digits_beyond_the_maximum_length', () => {
    const full = '9'.repeat(KEYPAD_MAX_DIGITS);
    expect(pressKey(full, '1')).toBe(full);
    expect(pressKey('9'.repeat(KEYPAD_MAX_DIGITS - 1), '00')).toBe('9'.repeat(KEYPAD_MAX_DIGITS - 1));
    expect(Number.isSafeInteger(digitsToCents(full))).toBe(true);
  });

  it('maps_physical_keyboard_keys', () => {
    expect(keyFromKeyboard('7')).toBe('7');
    expect(keyFromKeyboard('Backspace')).toBe('back');
    expect(keyFromKeyboard('Escape')).toBe('clear');
    expect(keyFromKeyboard('a')).toBeNull();
    expect(keyFromKeyboard('.')).toBeNull();
  });

  it('prefills_from_a_qr_amount', () => {
    expect(centsToDigits(2500)).toBe('2500');
    expect(centsToDigits(0)).toBe('');
  });
});
