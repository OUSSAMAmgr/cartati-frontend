import {
  AccountResponse,
  CardResponse,
  CardResponseStatusEnum as Status,
  CardResponseTypeEnum as Type,
  IssueVirtualCardRequestUsageEnum as Usage,
} from '@cartati/shared/api/issuer';
import { formatRemaining, remainingMs } from '../../core/countdown';
import { kycRoom, parseTopup } from './prepaid-rules';
import { VirtualCardForm, isVirtualExpired, isVirtualUsable, parseVirtualCardForm } from './virtual-card-rules';

const form = (overrides: Partial<VirtualCardForm> = {}): VirtualCardForm => ({
  fundingAccountId: 'acc-1',
  maxAmount: '250',
  usage: Usage.SINGLE_USE,
  validityMinutes: 240,
  merchantId: '',
  ...overrides,
});

describe('carte virtuelle (app porteur)', () => {
  it('builds_the_issuer_request_in_cents_without_float', () => {
    expect(parseVirtualCardForm(form({ maxAmount: '1 499,99', usage: Usage.DURATION, validityMinutes: 60 }))).toEqual({
      ok: true,
      request: { fundingAccountId: 'acc-1', maxAmount: 149_999, usage: Usage.DURATION, validityMinutes: 60 },
    });
  });

  it('sends_the_single_merchant_only_when_given', () => {
    const result = parseVirtualCardForm(form({ merchantId: '  M-AB12CD34EF ' }));
    expect(result).toMatchObject({ ok: true, request: { merchantId: 'M-AB12CD34EF' } });
    expect(parseVirtualCardForm(form())).not.toHaveProperty('request.merchantId');
  });

  it('refuses_invalid_input_before_sending', () => {
    expect(parseVirtualCardForm(form({ fundingAccountId: '' }))).toEqual({ ok: false, error: 'Choisissez le compte courant qui finance la carte.' });
    expect(parseVirtualCardForm(form({ maxAmount: '0' }))).toMatchObject({ ok: false });
    expect(parseVirtualCardForm(form({ maxAmount: '12,345' }))).toMatchObject({ ok: false });
    expect(parseVirtualCardForm(form({ maxAmount: '1e3' }))).toMatchObject({ ok: false });
    expect(parseVirtualCardForm(form({ validityMinutes: 2_000 }))).toEqual({ ok: false, error: 'Choisissez une durée de validité.' });
    expect(parseVirtualCardForm(form({ merchantId: 'M-<script>' }))).toMatchObject({ ok: false });
  });

  it('detects_an_expired_virtual_card_still_marked_active', () => {
    const now = Date.parse('2026-12-14T10:00:00Z');
    const virtual = (validUntil: string, status = Status.ACTIVE): CardResponse => ({ type: Type.VIRTUAL, status, validUntil });
    expect(isVirtualExpired(virtual('2026-12-14T09:59:59Z'), now)).toBe(true);
    expect(isVirtualUsable(virtual('2026-12-14T09:59:59Z'), now)).toBe(false);
    expect(isVirtualUsable(virtual('2026-12-14T10:00:01Z'), now)).toBe(true);
    expect(isVirtualUsable(virtual('2026-12-14T10:00:01Z', Status.USED), now)).toBe(false);
    expect(isVirtualExpired({ type: Type.CLASSIC, validUntil: '2000-01-01T00:00:00Z' }, now)).toBe(false);
  });
});

describe('carte prépayée (app porteur)', () => {
  const prepaid: AccountResponse = { id: 'pp', type: 'PREPAID', available: 150_000, held: 20_000, maxBalance: 200_000 };
  const current: AccountResponse = { id: 'cur', type: 'CURRENT', available: 50_000 };

  it('computes_the_room_left_under_the_kyc_ceiling_including_holds', () => {
    expect(kycRoom(prepaid)).toBe(30_000);
    expect(kycRoom({ ...prepaid, available: 190_000 })).toBe(0);
    expect(kycRoom({ id: 'x' })).toBeNull();
  });

  it('accepts_a_top_up_within_the_ceiling_and_the_source_balance', () => {
    expect(parseTopup('300', prepaid, current)).toEqual({ ok: true, amount: 30_000 });
  });

  it('refuses_a_top_up_above_the_kyc_ceiling_or_the_source_balance', () => {
    const above = parseTopup('300,01', prepaid, current);
    expect(above).toMatchObject({ ok: false });
    expect(above.ok ? '' : above.error).toContain('plafond de votre niveau KYC');
    expect(parseTopup('100', { ...prepaid, maxBalance: undefined }, { ...current, available: 9_999 })).toEqual({
      ok: false,
      error: 'Solde insuffisant sur le compte courant choisi.',
    });
    expect(parseTopup('100', prepaid, null)).toEqual({ ok: false, error: 'Choisissez le compte courant à débiter.' });
    expect(parseTopup('0', prepaid, current)).toMatchObject({ ok: false });
  });
});

describe('compte à rebours', () => {
  it('formats_hours_minutes_and_seconds', () => {
    expect(formatRemaining(0)).toBe('expirée');
    expect(formatRemaining(59_001)).toBe('01:00');
    expect(formatRemaining(42_000)).toBe('00:42');
    expect(formatRemaining(3 * 3_600_000 + 5 * 60_000)).toBe('3 h 05 min');
  });

  it('computes_the_remaining_time_and_never_goes_negative', () => {
    const now = Date.parse('2026-12-14T10:00:00Z');
    expect(remainingMs('2026-12-14T10:01:00Z', now)).toBe(60_000);
    expect(remainingMs('2026-12-14T09:00:00Z', now)).toBe(0);
    expect(remainingMs('pas une date', now)).toBe(0);
    expect(remainingMs(undefined, now)).toBe(0);
  });
});
