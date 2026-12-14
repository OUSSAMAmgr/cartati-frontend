import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthSession } from '@cartati/shared';
import { CardholderResponse, CardholdersService } from '@cartati/shared/api/issuer';
import { firstValueFrom, of } from 'rxjs';
import { CardholderContext } from './cardholder-context';

const HOLDER: CardholderResponse = {
  id: 'h1',
  firstName: 'Salma',
  accounts: [
    { id: 'prepaid', type: 'PREPAID', status: 'OPEN', createdAt: '2026-12-01T00:00:00Z' },
    { id: 'closed', type: 'CURRENT', status: 'CLOSED', createdAt: '2026-11-01T00:00:00Z' },
    { id: 'current', type: 'CURRENT', status: 'OPEN', createdAt: '2026-12-02T00:00:00Z' },
  ],
};

function setup(userId: string | null = 'u1') {
  const user = signal(userId ? { userId, roles: [], passwordChangeRequired: false } : null);
  const api = { me: jest.fn(() => of(HOLDER)) };
  TestBed.configureTestingModule({
    providers: [
      { provide: CardholdersService, useValue: api },
      { provide: AuthSession, useValue: { user } },
    ],
  });
  return { context: TestBed.inject(CardholderContext), api, user };
}

describe('porteur connecté', () => {
  it('reads_the_cardholder_once_and_again_on_demand', async () => {
    const { context, api } = setup();

    await firstValueFrom(context.load());
    await firstValueFrom(context.load());
    expect(api.me).toHaveBeenCalledTimes(1);

    await firstValueFrom(context.load(true));
    expect(api.me).toHaveBeenCalledTimes(2);
  });

  it('shows_open_accounts_with_the_current_account_first', async () => {
    const { context } = setup();
    await firstValueFrom(context.load());
    expect(context.accounts().map((a) => a.id)).toEqual(['current', 'prepaid']);
  });

  it('forgets_the_cardholder_of_another_user', async () => {
    const { context, user } = setup();
    await firstValueFrom(context.load());
    user.set({ userId: 'u2', roles: [], passwordChangeRequired: false });
    expect(context.cardholder()).toBeNull();
  });

  it('requires_a_session', async () => {
    const { context, api } = setup(null);
    await expect(firstValueFrom(context.load())).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(api.me).not.toHaveBeenCalled();
  });
});
