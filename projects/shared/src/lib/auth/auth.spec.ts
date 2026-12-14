import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { Role } from '@cartati/shared/api/user';
import { Observable, firstValueFrom } from 'rxjs';
import { provideCartati } from '../provide-cartati';
import { NOW_MS, NOW_S, testJwt } from '../testing/test-jwt';
import { AUTH_CLOCK } from './auth.config';
import { AuthSession } from './auth-session';
import { authGuard, roleGuard } from './guards';
import { decodeJwt } from './jwt';
import { NEW_PASSWORD_PATTERN, safeReturnUrl } from './password-rules';
import { REFRESH_TOKEN_STORE, RefreshTokenStore } from './refresh-token-store';

const loginResponse = (overrides: Record<string, unknown> = {}) => ({
  userId: 'u-7',
  role: 'MERCHANT',
  passwordChangeRequired: false,
  accessToken: testJwt({ sub: 'u-7', roles: ['MERCHANT'], iat: NOW_S - 30, exp: NOW_S + 870 }),
  refreshToken: 'refresh-7',
  tokenType: 'Bearer',
  expiresIn: 900,
  ...overrides,
});

describe('auth', () => {
  let backend: HttpTestingController;
  let session: AuthSession;
  let store: RefreshTokenStore;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideCartati({ auth: { loginPath: '/connexion' } }),
        provideHttpClientTesting(),
        { provide: AUTH_CLOCK, useValue: () => NOW_MS },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    session = TestBed.inject(AuthSession);
    store = TestBed.inject(REFRESH_TOKEN_STORE);
  });

  afterEach(() => backend.verify());

  async function login(overrides: Record<string, unknown> = {}) {
    const done = firstValueFrom(session.login('0611223344', 'Secret-2026'));
    const req = backend.expectOne('/api/auth/login');
    expect(req.request.body).toEqual({ phoneNumber: '0611223344', password: 'Secret-2026' });
    req.flush(loginResponse(overrides));
    return done;
  }

  function runGuard(guard: ReturnType<typeof roleGuard>, url: string): Promise<boolean | UrlTree> {
    const result = TestBed.runInInjectionContext(() =>
      guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
    ) as Observable<boolean | UrlTree>;
    return firstValueFrom(result);
  }

  const serialize = (result: boolean | UrlTree) =>
    typeof result === 'boolean' ? result : TestBed.inject(Router).serializeUrl(result);

  describe('session', () => {
    it('opens_a_session_with_the_roles_of_the_jwt', async () => {
      const user = await login();
      expect(user).toEqual({ userId: 'u-7', roles: [Role.MERCHANT], passwordChangeRequired: false });
      expect(session.isAuthenticated()).toBe(true);
      expect(session.hasAnyRole([Role.ADMIN, Role.MERCHANT])).toBe(true);
      expect(session.hasAnyRole([Role.RESILIENCE_TESTER])).toBe(false);
      expect(await store.get()).toBe('refresh-7');
      expect(session.tokenAgeSeconds()).toBe(30);
    });

    it('grants_no_role_while_the_password_must_be_changed', async () => {
      const user = await login({ passwordChangeRequired: true });
      expect(user.roles).toEqual([]);
    });

    it('ignores_unknown_roles', async () => {
      const user = await login({ accessToken: testJwt({ sub: 'u-7', roles: ['MERCHANT', 'ROOT'], exp: NOW_S + 900 }) });
      expect(user.roles).toEqual([Role.MERCHANT]);
    });

    it('logout_revokes_the_refresh_token_and_forgets_everything', async () => {
      await login();
      const navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      const done = firstValueFrom(session.logout());
      await Promise.resolve();
      const req = backend.expectOne('/api/auth/logout');
      expect(req.request.body).toEqual({ refreshToken: 'refresh-7' });
      req.flush(null, { status: 204, statusText: 'No Content' });
      await done;
      expect(session.isAuthenticated()).toBe(false);
      expect(session.accessToken()).toBeNull();
      expect(await store.get()).toBeNull();
      expect(navigate).toHaveBeenCalledWith('/connexion');
    });

    it('restores_a_session_from_a_stored_refresh_token', async () => {
      await store.set('stored');
      const restored = firstValueFrom(session.restore());
      await Promise.resolve();
      backend.expectOne('/api/auth/refresh').flush(loginResponse({ refreshToken: 'rotated' }));
      expect(await restored).toBe(true);
      expect(await store.get()).toBe('rotated');
    });

    it('restore_without_refresh_token_does_nothing', async () => {
      expect(await firstValueFrom(session.restore())).toBe(false);
    });
  });

  describe('guards', () => {
    it('sends_an_anonymous_visitor_to_login_with_the_return_url', async () => {
      const result = await runGuard(roleGuard(Role.MERCHANT), '/merchant/payments');
      expect(serialize(result)).toBe('/connexion?returnUrl=%2Fmerchant%2Fpayments');
    });

    it('lets_a_user_with_one_of_the_roles_in', async () => {
      await login();
      expect(await runGuard(roleGuard(Role.ADMIN, Role.MERCHANT), '/merchant')).toBe(true);
      expect(await runGuard(authGuard, '/merchant')).toBe(true);
    });

    it('sends_a_user_without_the_role_to_forbidden', async () => {
      await login();
      expect(serialize(await runGuard(roleGuard(Role.RESILIENCE_TESTER), '/console/faults'))).toBe('/forbidden');
    });

    it('forces_the_password_change_first', async () => {
      await login({ passwordChangeRequired: true });
      expect(serialize(await runGuard(roleGuard(Role.MERCHANT), '/merchant'))).toBe('/change-password');
      expect(await runGuard(authGuard, '/change-password')).toBe(true);
    });
  });
});

describe('decodeJwt', () => {
  it('reads_base64url_utf8_claims', () => {
    expect(decodeJwt(testJwt({ sub: 'é-1', roles: ['CLIENT'] }))).toEqual({ sub: 'é-1', roles: ['CLIENT'] });
  });

  it('returns_null_for_garbage', () => {
    expect(decodeJwt('not-a-jwt')).toBeNull();
    expect(decodeJwt('a.%%%.c')).toBeNull();
  });
});

describe('règles de mot de passe et de retour après connexion', () => {
  it('returns_only_to_internal_urls_with_the_application_fallback', () => {
    expect(safeReturnUrl('/tabs/inbox', '/tabs/home')).toBe('/tabs/inbox');
    expect(safeReturnUrl(null, '/tabs/home')).toBe('/tabs/home');
    expect(safeReturnUrl('//evil.example', '/tabs/home')).toBe('/tabs/home');
    expect(safeReturnUrl('/login?x=1', '/tabs/home')).toBe('/tabs/home');
  });

  it('applies_the_user_contract_password_rule', () => {
    expect(NEW_PASSWORD_PATTERN.test('Nouveau-2026')).toBe(true);
    expect(NEW_PASSWORD_PATTERN.test('court1A')).toBe(false);
  });
});
