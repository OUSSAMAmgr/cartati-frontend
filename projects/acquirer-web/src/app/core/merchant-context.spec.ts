import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ApiError, AuthSession } from '@cartati/shared';
import { Merchant, MerchantsService } from '@cartati/shared/api/acquirer';
import { Subject, firstValueFrom } from 'rxjs';
import { MerchantContext } from './merchant-context';

const MERCHANT = { merchantId: 'M-ABCDEFGHIJ', userId: 'u-1', name: 'Épicerie', country: 'MA', createdAt: '' } as Merchant;

describe('MerchantContext', () => {
  let response: Subject<Merchant>;
  let api: { getMyMerchant: jest.Mock };
  let user: ReturnType<typeof signal<{ userId: string } | null>>;
  let context: MerchantContext;

  beforeEach(() => {
    TestBed.resetTestingModule();
    response = new Subject<Merchant>();
    api = { getMyMerchant: jest.fn(() => response) };
    user = signal<{ userId: string } | null>({ userId: 'u-1' });
    TestBed.configureTestingModule({
      providers: [{ provide: MerchantsService, useValue: api }, { provide: AuthSession, useValue: { user } }],
    });
    context = TestBed.inject(MerchantContext);
  });

  it('reads_the_merchant_once_even_with_concurrent_callers', async () => {
    const first = firstValueFrom(context.load());
    const second = firstValueFrom(context.load());
    response.next(MERCHANT);
    response.complete();
    await expect(first).resolves.toEqual(MERCHANT);
    await expect(second).resolves.toEqual(MERCHANT);
    await expect(firstValueFrom(context.load())).resolves.toEqual(MERCHANT);
    expect(api.getMyMerchant).toHaveBeenCalledTimes(1);
  });

  it('forgets_the_merchant_when_another_user_logs_in', async () => {
    const loaded = firstValueFrom(context.load());
    response.next(MERCHANT);
    response.complete();
    await loaded;
    user.set({ userId: 'u-2' });
    expect(context.merchant()).toBeNull();
  });

  it('fails_without_a_session', async () => {
    user.set(null);
    await expect(firstValueFrom(context.load())).rejects.toBeInstanceOf(ApiError);
    expect(api.getMyMerchant).not.toHaveBeenCalled();
  });
});
