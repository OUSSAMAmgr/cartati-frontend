import {
  CardResponse,
  CardResponseBlockReasonEnum as Reason,
  CardResponseStatusEnum as Status,
  CardResponseTypeEnum as Type,
} from '@cartati/shared/api/issuer';
import { cardActions, cardStatusColor, parseLimits } from './card-rules';
import { formatExpiry, groupPan } from './pan-format';

const card = (status: Status, blockReason?: Reason, type: Type = Type.CLASSIC): CardResponse => ({ id: 'c1', type, status, blockReason });

describe('règles de la carte (app porteur)', () => {
  it('offers_temporary_block_and_opposition_on_an_active_card', () => {
    expect(cardActions(card(Status.ACTIVE))).toEqual({
      canBlock: true,
      canOppose: true,
      canUnblock: false,
      canChangeLimits: true,
      canTopUp: false,
      canClose: false,
    });
  });

  it('offers_unblock_and_opposition_on_a_temporarily_blocked_card', () => {
    expect(cardActions(card(Status.BLOCKED, Reason.TEMPORARY))).toEqual({
      canBlock: false,
      canOppose: true,
      canUnblock: true,
      canChangeLimits: true,
      canTopUp: false,
      canClose: false,
    });
  });

  it('never_offers_unblock_after_loss_or_theft', () => {
    for (const reason of [Reason.LOST, Reason.STOLEN]) {
      const actions = cardActions(card(Status.BLOCKED, reason));
      expect(actions.canUnblock).toBe(false);
      expect(actions.canOppose).toBe(false);
      expect(actions.canBlock).toBe(false);
    }
  });

  it('offers_nothing_on_a_closed_card_or_before_loading', () => {
    const none = { canBlock: false, canOppose: false, canUnblock: false, canChangeLimits: false, canTopUp: false, canClose: false };
    expect(cardActions(card(Status.CLOSED))).toEqual(none);
    expect(cardActions(null)).toEqual(none);
  });

  it('offers_top_up_and_closure_on_an_active_prepaid_card', () => {
    const actions = cardActions(card(Status.ACTIVE, undefined, Type.PREPAID));
    expect(actions).toMatchObject({ canTopUp: true, canClose: true, canOppose: true, canChangeLimits: true });
    expect(cardActions(card(Status.BLOCKED, Reason.TEMPORARY, Type.PREPAID))).toMatchObject({ canTopUp: false, canClose: true });
  });

  it('offers_revocation_but_neither_opposition_nor_limits_on_a_virtual_card', () => {
    expect(cardActions(card(Status.ACTIVE, undefined, Type.VIRTUAL))).toEqual({
      canBlock: true,
      canOppose: false,
      canUnblock: false,
      canChangeLimits: false,
      canTopUp: false,
      canClose: true,
    });
    expect(cardActions(card(Status.USED, undefined, Type.VIRTUAL)).canClose).toBe(true);
    expect(cardActions(card(Status.CLOSED, undefined, Type.VIRTUAL)).canClose).toBe(false);
  });

  it('colors_the_status', () => {
    expect(cardStatusColor(card(Status.ACTIVE))).toBe('success');
    expect(cardStatusColor(card(Status.BLOCKED, Reason.TEMPORARY))).toBe('warning');
    expect(cardStatusColor(card(Status.BLOCKED, Reason.STOLEN))).toBe('danger');
    expect(cardStatusColor(card(Status.CLOSED))).toBe('medium');
  });

  it('converts_limits_typed_in_dirhams_to_cents_without_float', () => {
    expect(parseLimits('5 000', '20000,10')).toEqual({ ok: true, dailyLimit: 500_000, monthlyLimit: 2_000_010 });
    expect(parseLimits('0.29', '1.15')).toEqual({ ok: true, dailyLimit: 29, monthlyLimit: 115 });
  });

  it('refuses_invalid_zero_or_inverted_limits_before_sending', () => {
    expect(parseLimits('abc', '100')).toMatchObject({ ok: false });
    expect(parseLimits('10,123', '100')).toMatchObject({ ok: false });
    expect(parseLimits('-5', '100')).toMatchObject({ ok: false });
    expect(parseLimits('0', '100')).toEqual({ ok: false, error: 'Un plafond doit être supérieur à zéro.' });
    expect(parseLimits('200', '100')).toEqual({ ok: false, error: 'Le plafond journalier ne peut pas dépasser le plafond mensuel.' });
  });

  it('formats_the_full_pan_and_the_expiry', () => {
    expect(groupPan('4532101234567890')).toBe('4532 1012 3456 7890');
    expect(formatExpiry(3, 2029)).toBe('03/29');
    expect(formatExpiry(undefined, 2029)).toBe('');
  });
});
