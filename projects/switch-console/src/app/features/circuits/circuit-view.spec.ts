import { CircuitState, CircuitStateStateEnum, FaultType } from '@cartati/shared/api/switch';
import { bulkheadLabel, circuitSeverity, faultSummary, rateLabel } from './circuit-view';

describe('état des circuits', () => {
  it('shows_a_dash_while_resilience4j_has_not_enough_calls', () => {
    expect(rateLabel(-1)).toBe('—');
    expect(rateLabel(Number.NaN)).toBe('—');
    expect(rateLabel(0)).toBe('0 %');
    expect(rateLabel(66.66667)).toBe('66,7 %');
  });

  it('maps_states_to_a_severity', () => {
    expect(circuitSeverity(CircuitStateStateEnum.CLOSED)).toBe('ok');
    expect(circuitSeverity(CircuitStateStateEnum.HALF_OPEN)).toBe('warn');
    expect(circuitSeverity(CircuitStateStateEnum.OPEN)).toBe('down');
    expect(circuitSeverity(CircuitStateStateEnum.FORCED_OPEN)).toBe('down');
  });

  it('summarizes_the_injected_fault', () => {
    expect(faultSummary(undefined)).toBe('Aucune');
    expect(faultSummary({ issuerId: 'BANK_C', mode: FaultType.NONE, activatedAt: '2026-12-14T10:00:00Z' })).toBe('Aucune');
    expect(
      faultSummary({ issuerId: 'BANK_C', mode: FaultType.SLOW_BANK, delayMs: 8000, activatedAt: '2026-12-14T10:00:00Z', expiresAt: '2026-12-14T10:05:00Z' }),
    ).toBe('Banque lente (délai ajouté) · 8000 ms · jusqu\'à 10:05:00 UTC');
    expect(faultSummary({ issuerId: 'BANK_C', mode: FaultType.BANK_DOWN, activatedAt: '2026-12-14T10:00:00Z' })).toBe('Banque en panne');
  });

  it('labels_the_bulkhead_capacity', () => {
    const circuit = { bulkheadAvailable: 18, bulkheadMax: 20 } as CircuitState;
    expect(bulkheadLabel(circuit)).toBe('18 / 20 libres');
  });
});
