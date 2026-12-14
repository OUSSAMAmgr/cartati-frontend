import {
  InvalidAmountError,
  MAX_AMOUNT_CENTS,
  centsToDecimalString,
  formatCents,
  isCents,
  toCents,
  tryToCents,
} from './money';
import { MoneyPipe } from './money.pipe';

// Intl sépare les milliers et la devise par des espaces insécables : on les normalise pour comparer.
const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');

describe('toCents', () => {
  it.each([
    ['12', 1200],
    ['12,5', 1250],
    ['12.50', 1250],
    ['0,01', 1],
    ['0', 0],
    ['1 234,56', 123456],
    ['1\u00a0234,56', 123456],
    [' 7,05 ', 705],
    ['9999999999,99', MAX_AMOUNT_CENTS],
  ])('converts_%s_to_%i_cents', (input, expected) => {
    expect(toCents(input)).toBe(expected);
  });

  it('is_exact_where_float_multiplication_is_not', () => {
    // 1.15 * 100 = 114.99999999999999 et 0.29 * 100 = 28.999999999999996 en virgule flottante
    expect(toCents('1,15')).toBe(115);
    expect(toCents('0,29')).toBe(29);
    expect(toCents('4,35')).toBe(435);
  });

  it('is_exact_for_every_cent_value_between_0_and_100_units', () => {
    for (let cents = 0; cents <= 10_000; cents++) {
      const text = `${Math.trunc(cents / 100)},${String(cents % 100).padStart(2, '0')}`;
      expect(toCents(text)).toBe(cents);
    }
  });

  it.each(['', 'abc', '12,345', '-5', '1e3', '12,', ',5', '1.2.3', '10000000000', 'NaN', 'Infinity', '0x10'])(
    'rejects_%p',
    (input) => {
      expect(() => toCents(input)).toThrow(InvalidAmountError);
      expect(tryToCents(input)).toBeNull();
    },
  );

  it('returns_null_for_missing_input', () => {
    expect(tryToCents(null)).toBeNull();
    expect(tryToCents(undefined)).toBeNull();
  });
});

describe('formatCents', () => {
  // fr-MA (CLDR) : milliers séparés par un point, décimales par une virgule
  it('formats_mad_in_french_with_exact_cents', () => {
    expect(plain(formatCents(123456))).toBe('1.234,56 MAD');
    expect(plain(formatCents(5))).toBe('0,05 MAD');
    expect(plain(formatCents(0))).toBe('0,00 MAD');
    expect(plain(formatCents(MAX_AMOUNT_CENTS))).toBe('9.999.999.999,99 MAD');
  });

  it('formats_negative_amounts', () => {
    expect(plain(formatCents(-1999))).toBe('-19,99 MAD');
  });

  it('rejects_non_integer_amounts', () => {
    expect(() => formatCents(12.5)).toThrow(RangeError);
    expect(() => formatCents(Number.NaN)).toThrow(RangeError);
  });

  it('round_trips_with_toCents', () => {
    for (const cents of [0, 1, 99, 100, 101, 115, 123456, 98765432]) {
      expect(toCents(centsToDecimalString(cents))).toBe(cents);
    }
  });
});

describe('centsToDecimalString', () => {
  it('writes_two_decimals_without_grouping', () => {
    expect(centsToDecimalString(123456)).toBe('1234.56');
    expect(centsToDecimalString(7)).toBe('0.07');
    expect(centsToDecimalString(-250)).toBe('-2.50');
  });
});

describe('isCents', () => {
  it('accepts_only_safe_integers', () => {
    expect(isCents(1250)).toBe(true);
    expect(isCents(12.5)).toBe(false);
    expect(isCents('1250')).toBe(false);
    expect(isCents(Number.MAX_SAFE_INTEGER + 1)).toBe(false);
  });
});

describe('MoneyPipe', () => {
  const pipe = new MoneyPipe();

  it('formats_cents_and_ignores_missing_values', () => {
    expect(plain(pipe.transform(1250))).toBe('12,50 MAD');
    expect(plain(pipe.transform(1250, 'EUR'))).toBe('12,50 €');
    expect(pipe.transform(null)).toBe('');
    expect(pipe.transform(undefined)).toBe('');
  });
});
