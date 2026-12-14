import { FormControl } from '@angular/forms';
import { isCvvValid, isExpiryValid, isLuhnValid, maskPan, normalizePan, parseExpiry } from './card';
import { cvvValidator, expiryValidator, panValidator } from './card.validators';
import { MaskPanPipe } from './mask-pan.pipe';

describe('isLuhnValid', () => {
  it.each(['4111111111111111', '4111 1111 1111 1111', '5555555555554444', '378282246310005', '4000056655665556',
    '6011111111111117', '4222222222222'])('accepts_%s', (pan) => {
    expect(isLuhnValid(pan)).toBe(true);
  });

  it.each(['4111111111111112', '1234567812345678', '411111111111', '41111111111111111111', '4111a11111111111', '', null])(
    'rejects_%p',
    (pan) => {
      expect(isLuhnValid(pan)).toBe(false);
    },
  );

  it('normalizes_spaces_and_dashes', () => {
    expect(normalizePan(' 4111-1111 1111 1111 ')).toBe('4111111111111111');
  });
});

describe('expiry', () => {
  const now = new Date('2026-12-13T10:00:00Z');

  it('parses_common_formats', () => {
    expect(parseExpiry('07/27')).toEqual({ month: 7, year: 2027 });
    expect(parseExpiry('07 / 2027')).toEqual({ month: 7, year: 2027 });
    expect(parseExpiry('0727')).toEqual({ month: 7, year: 2027 });
    expect(parseExpiry('13/27')).toBeNull();
    expect(parseExpiry('00/27')).toBeNull();
    expect(parseExpiry('7/27')).toBeNull();
  });

  it('is_valid_until_the_end_of_the_expiry_month', () => {
    expect(isExpiryValid({ month: 12, year: 2026 }, now)).toBe(true);
    expect(isExpiryValid({ month: 11, year: 2026 }, now)).toBe(false);
    expect(isExpiryValid({ month: 1, year: 2027 }, now)).toBe(true);
    expect(isExpiryValid({ month: 1, year: 2060 }, now)).toBe(false);
    expect(isExpiryValid(null, now)).toBe(false);
  });

  it('validator_reports_format_and_expiry_errors', () => {
    const validator = expiryValidator(() => now);
    expect(validator(new FormControl('12/26'))).toBeNull();
    expect(validator(new FormControl('11/26'))).toEqual({ expiry: 'expired' });
    expect(validator(new FormControl('1x/26'))).toEqual({ expiry: 'format' });
    expect(validator(new FormControl(''))).toBeNull();
  });
});

describe('cvv', () => {
  it('accepts_3_or_4_digits_only', () => {
    expect(isCvvValid('123')).toBe(true);
    expect(isCvvValid('1234')).toBe(true);
    expect(isCvvValid('12')).toBe(false);
    expect(isCvvValid('12a')).toBe(false);
    expect(cvvValidator(new FormControl('12'))).toEqual({ cvv: true });
    expect(cvvValidator(new FormControl('123'))).toBeNull();
  });
});

describe('panValidator', () => {
  it('flags_invalid_numbers_and_leaves_empty_to_required', () => {
    expect(panValidator(new FormControl('4111 1111 1111 1111'))).toBeNull();
    expect(panValidator(new FormControl('4111111111111112'))).toEqual({ pan: true });
    expect(panValidator(new FormControl(''))).toBeNull();
  });
});

describe('maskPan', () => {
  it('keeps_only_the_last_four_digits', () => {
    expect(maskPan('4111111111111111')).toBe('•••• •••• •••• 1111');
    expect(maskPan('411111******4242')).toBe('•••• •••• •••• 4242');
    expect(maskPan('4111 1111 1111 9876')).toBe('•••• •••• •••• 9876');
  });

  it('never_reveals_a_short_value', () => {
    expect(maskPan('123')).toBe('••••');
    expect(maskPan('')).toBe('');
    expect(maskPan(null)).toBe('');
  });

  it('pipe_never_outputs_the_full_pan', () => {
    const output = new MaskPanPipe().transform('5555555555554444');
    expect(output).not.toContain('555555');
    expect(output.endsWith('4444')).toBe(true);
  });
});
