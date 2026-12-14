import { Notification } from '@cartati/shared/api/issuer';
import { OTP_TTL_MS, isOtpStale, otpCodeOf } from './inbox';

const sms = (type: Notification['type'], message: string, sentAt = '2026-12-14T10:00:00Z'): Notification => ({ id: 'n1', type, message, sentAt });

describe('boîte SMS simulée', () => {
  it('extracts_the_six_digit_code_of_an_otp_sms_only', () => {
    expect(otpCodeOf(sms('OTP', 'CARTATI : votre code de confirmation est 042917 (valable 5 min).'))).toBe('042917');
    expect(otpCodeOf(sms('PAYMENT_ALERT', 'Paiement de 123456 centimes'))).toBeNull();
    expect(otpCodeOf(sms('OTP', 'Code indisponible'))).toBeNull();
  });

  it('greys_out_an_otp_older_than_its_lifetime', () => {
    const sentAt = Date.parse('2026-12-14T10:00:00Z');
    expect(isOtpStale(sms('OTP', 'x'), sentAt + OTP_TTL_MS - 1)).toBe(false);
    expect(isOtpStale(sms('OTP', 'x'), sentAt + OTP_TTL_MS + 1)).toBe(true);
    expect(isOtpStale(sms('PAYMENT_ALERT', 'x'), sentAt + OTP_TTL_MS * 10)).toBe(false);
  });
});
