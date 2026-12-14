import { TestBed } from '@angular/core/testing';
import { ApiError } from '@cartati/shared';
import { CardsService, IssueVirtualCardRequestUsageEnum as Usage } from '@cartati/shared/api/issuer';
import { Subject, of, throwError } from 'rxjs';
import { VirtualCardCreationStore } from './virtual-card-creation.store';
import { VirtualCardForm } from './virtual-card-rules';

const FORM: VirtualCardForm = { fundingAccountId: 'cur-1', maxAmount: '300', usage: Usage.SINGLE_USE, validityMinutes: 60, merchantId: '' };
const ISSUED = { card: { id: 'v-1', type: 'VIRTUAL' as const }, pan: '4532109876543210', cvv: '123' };

function setup() {
  const api = { issueVirtual: jest.fn() };
  TestBed.configureTestingModule({ providers: [VirtualCardCreationStore, { provide: CardsService, useValue: api }] });
  return { store: TestBed.inject(VirtualCardCreationStore), api };
}

describe('création d’une carte virtuelle (app porteur)', () => {
  it('issues_the_card_once_and_shows_pan_and_cvv_until_forgotten', () => {
    const { store, api } = setup();
    api.issueVirtual.mockReturnValue(of(ISSUED));

    expect(store.create(FORM)).toBe(true);

    expect(api.issueVirtual).toHaveBeenCalledWith({
      issueVirtualCardRequest: { fundingAccountId: 'cur-1', maxAmount: 30_000, usage: Usage.SINGLE_USE, validityMinutes: 60 },
    });
    expect(store.issued()?.pan).toBe('4532109876543210');
    expect(store.forget()).toBe('v-1');
    expect(store.issued()).toBeNull();
  });

  it('ignores_a_double_tap_while_the_request_is_in_flight', () => {
    const { store, api } = setup();
    api.issueVirtual.mockReturnValue(new Subject());

    store.create(FORM);
    expect(store.create(FORM)).toBe(false);

    expect(api.issueVirtual).toHaveBeenCalledTimes(1);
  });

  it('does_not_call_the_issuer_with_an_invalid_amount', () => {
    const { store, api } = setup();

    expect(store.create({ ...FORM, maxAmount: '0' })).toBe(false);

    expect(api.issueVirtual).not.toHaveBeenCalled();
    expect(store.error()).toContain('montant maximum');
  });

  it('warns_that_a_card_may_exist_when_the_response_is_lost', () => {
    const { store, api } = setup();
    api.issueVirtual.mockReturnValue(throwError(() => new ApiError(0, 'NETWORK_ERROR')));

    store.create(FORM);

    expect(store.error()).toContain('une carte a pu être créée');
    expect(store.busy()).toBe(false);
  });

  it('wipes_the_pan_when_the_screen_is_destroyed', () => {
    const { store, api } = setup();
    api.issueVirtual.mockReturnValue(of(ISSUED));
    store.create(FORM);

    TestBed.resetTestingModule();

    expect(store.issued()).toBeNull();
  });
});
