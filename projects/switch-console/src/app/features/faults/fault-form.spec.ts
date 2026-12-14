import { FaultType } from '@cartati/shared/api/switch';
import { FaultFormValue, faultFormErrors, toFaultRequest } from './fault-form';

const value = (overrides: Partial<FaultFormValue>): FaultFormValue => ({
  issuerId: 'BANK_C',
  mode: FaultType.BANK_DOWN,
  delayMs: '8000',
  durationSeconds: '',
  ...overrides,
});

describe('formulaire du mode panne', () => {
  it('sends_the_delay_only_for_a_slow_bank', () => {
    expect(toFaultRequest(value({ mode: FaultType.SLOW_BANK, delayMs: '8000' }))).toEqual({ issuerId: 'BANK_C', mode: 'SLOW_BANK', delayMs: 8000 });
    expect(toFaultRequest(value({ mode: FaultType.BANK_DOWN, delayMs: '8000' }))).toEqual({ issuerId: 'BANK_C', mode: 'BANK_DOWN' });
  });

  it('sends_an_optional_duration', () => {
    expect(toFaultRequest(value({ mode: FaultType.LOST_RESPONSE, durationSeconds: ' 60 ' }))).toEqual({ issuerId: 'BANK_C', mode: 'LOST_RESPONSE', durationSeconds: 60 });
  });

  it('requires_a_delay_within_contract_bounds_for_a_slow_bank', () => {
    expect(faultFormErrors(value({ mode: FaultType.SLOW_BANK, delayMs: '' }))).toHaveLength(1);
    expect(faultFormErrors(value({ mode: FaultType.SLOW_BANK, delayMs: '60001' }))).toHaveLength(1);
    expect(faultFormErrors(value({ mode: FaultType.SLOW_BANK, delayMs: '1,5' }))).toHaveLength(1);
    expect(faultFormErrors(value({ mode: FaultType.SLOW_BANK, delayMs: '0' }))).toEqual([]);
  });

  it('rejects_a_missing_issuer_and_an_out_of_range_duration', () => {
    expect(faultFormErrors(value({ issuerId: '' }))).toEqual(['Choisissez un émetteur.']);
    expect(faultFormErrors(value({ durationSeconds: '0' }))).toHaveLength(1);
    expect(faultFormErrors(value({ durationSeconds: '3601' }))).toHaveLength(1);
    expect(faultFormErrors(value({ issuerId: 'ALL', durationSeconds: '3600' }))).toEqual([]);
  });
});
