import { HttpClient, HttpContext } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { PaymentsService, RefundsService } from '@cartati/shared/api/acquirer';
import { firstValueFrom } from 'rxjs';
import { AUTH_CLOCK } from '../auth/auth.config';
import { AuthSession } from '../auth/auth-session';
import { ApiError } from '../errors/api-error';
import { provideCartati } from '../provide-cartati';
import { NOW_MS, NOW_S, testJwt } from '../testing/test-jwt';
import { findOperation } from './contract-operations';
import { withIdempotencyKey, withTimeout } from './http-context';
import { RETRY_BASE_DELAY_MS } from './interceptors';

const TX = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const REFUND = '9b2f3c4d-1e2a-4b5c-8d9e-0f1a2b3c4d5e';
const accessToken = (n: number) => testJwt({ sub: 'u-1', roles: ['MERCHANT'], iat: NOW_S, exp: NOW_S + 900, n });

describe('CARTATI interceptors', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let session: AuthSession;
  let navigate: jest.SpyInstance;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideCartati(), provideHttpClientTesting(), { provide: AUTH_CLOCK, useValue: () => NOW_MS }],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    session = TestBed.inject(AuthSession);
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  afterEach(() => {
    backend.verify();
    jest.useRealTimers();
  });

  async function signIn(token = accessToken(1)): Promise<void> {
    const login = firstValueFrom(session.login('0600000001', 'secret'));
    backend.expectOne('/api/auth/login').flush({
      userId: 'u-1', role: 'MERCHANT', passwordChangeRequired: false, accessToken: token,
      refreshToken: 'refresh-1', tokenType: 'Bearer', expiresIn: 900,
    });
    await login;
  }

  /** Laisse s'exécuter les promesses du stockage du refresh token. */
  const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  describe('correlation', () => {
    it('adds_a_correlation_id_and_keeps_one_already_set', () => {
      http.get('/api/acquirer/merchants/me').subscribe();
      http.get('/api/acquirer/merchants/me', { headers: { 'X-Correlation-Id': 'fixed' } }).subscribe();
      const [first, second] = backend.match('/api/acquirer/merchants/me');
      expect(first.request.headers.get('X-Correlation-Id')).toMatch(/^[0-9a-f-]{36}$/);
      expect(second.request.headers.get('X-Correlation-Id')).toBe('fixed');
      first.flush({});
      second.flush({});
    });
  });

  describe('auth', () => {
    it('sends_the_access_token_on_api_calls_only', async () => {
      await signIn();
      http.get('/api/acquirer/merchants/me').subscribe();
      await settle();
      expect(backend.expectOne('/api/acquirer/merchants/me').request.headers.get('Authorization')).toBe(
        `Bearer ${accessToken(1)}`,
      );

      http.get('/assets/catalog.json').subscribe();
      expect(backend.expectOne('/assets/catalog.json').request.headers.has('Authorization')).toBe(false);
    });

    it('never_sends_the_jwt_with_a_checkout_token_or_to_auth_endpoints', async () => {
      await signIn();
      http.post('/api/acquirer/checkout/sessions/s-1/pay', {}, { headers: { 'X-Checkout-Token': 'ct' } }).subscribe();
      http.post('/api/auth/logout', {}).subscribe();
      expect(backend.expectOne('/api/acquirer/checkout/sessions/s-1/pay').request.headers.has('Authorization')).toBe(false);
      expect(backend.expectOne('/api/auth/logout').request.headers.has('Authorization')).toBe(false);
    });

    it('keeps_tokens_out_of_web_storage', async () => {
      await signIn();
      expect(JSON.stringify({ ...localStorage })).not.toContain('refresh-1');
      expect(JSON.stringify({ ...sessionStorage })).not.toContain('refresh-1');
      expect(JSON.stringify({ ...localStorage })).not.toContain(accessToken(1));
    });

    it('refreshes_once_for_concurrent_401_and_replays_each_request', async () => {
      await signIn();
      const results: unknown[] = [];
      http.get('/api/acquirer/payments').subscribe((r) => results.push(r));
      http.get('/api/acquirer/merchants/me').subscribe((r) => results.push(r));
      await settle();
      backend.expectOne('/api/acquirer/payments').flush({ code: 'UNAUTHENTICATED' }, { status: 401, statusText: 'KO' });
      backend.expectOne('/api/acquirer/merchants/me').flush({ code: 'UNAUTHENTICATED' }, { status: 401, statusText: 'KO' });
      await settle();

      const refresh = backend.expectOne('/api/auth/refresh');
      expect(refresh.request.body).toEqual({ refreshToken: 'refresh-1' });
      refresh.flush({
        userId: 'u-1', role: 'MERCHANT', passwordChangeRequired: false, accessToken: accessToken(2),
        refreshToken: 'refresh-2', tokenType: 'Bearer', expiresIn: 900,
      });
      await settle();

      for (const url of ['/api/acquirer/payments', '/api/acquirer/merchants/me']) {
        const replay = backend.expectOne(url);
        expect(replay.request.headers.get('Authorization')).toBe(`Bearer ${accessToken(2)}`);
        replay.flush({ ok: url });
      }
      expect(results).toHaveLength(2);
    });

    it('closes_the_session_and_goes_to_login_when_the_refresh_fails', async () => {
      await signIn();
      let error: unknown;
      http.get('/api/acquirer/payments').subscribe({ error: (e) => (error = e) });
      await settle();
      backend.expectOne('/api/acquirer/payments').flush({ code: 'UNAUTHENTICATED' }, { status: 401, statusText: 'KO' });
      await settle();
      backend.expectOne('/api/auth/refresh').flush({ code: 'INVALID_REFRESH_TOKEN' }, { status: 401, statusText: 'KO' });
      await settle();
      await settle();

      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).code).toBe('UNAUTHENTICATED');
      expect(session.isAuthenticated()).toBe(false);
      expect(navigate).toHaveBeenCalledWith(['/login'], expect.anything());
    });

    it('refreshes_before_sending_when_the_token_is_about_to_expire', async () => {
      await signIn(testJwt({ sub: 'u-1', roles: ['MERCHANT'], iat: NOW_S - 890, exp: NOW_S + 10 }));
      http.get('/api/acquirer/payments').subscribe();
      await settle();
      backend.expectOne('/api/auth/refresh').flush({
        userId: 'u-1', role: 'MERCHANT', passwordChangeRequired: false, accessToken: accessToken(3),
        refreshToken: 'refresh-3', tokenType: 'Bearer', expiresIn: 900,
      });
      await settle();
      const req = backend.expectOne('/api/acquirer/payments');
      expect(req.request.headers.get('Authorization')).toBe(`Bearer ${accessToken(3)}`);
      req.flush([]);
    });
  });

  describe('idempotency', () => {
    it('generated_client_sends_the_transaction_id_as_idempotency_key', () => {
      TestBed.inject(PaymentsService)
        .createPayment({
          idempotencyKey: TX,
          paymentRequest: { transactionId: TX, merchantId: 'm-1', amount: 1250, currency: 'MAD', channel: 'ECOMMERCE' },
        } as never)
        .subscribe();
      const req = backend.expectOne('/api/acquirer/payments');
      expect(req.request.headers.get('Idempotency-Key')).toBe(TX);
      expect(req.request.body.amount).toBe(1250);
      req.flush({});
    });

    it('derives_the_key_from_the_body_only_for_operations_that_declare_it', () => {
      http.post(`/api/acquirer/payments/${TX}/refunds`, { refundId: REFUND, amount: 500 }).subscribe();
      http.post(`/api/acquirer/payments/${TX}/otp`, { transactionId: TX, otp: '123456' }).subscribe();
      const refund = backend.expectOne(`/api/acquirer/payments/${TX}/refunds`);
      const otp = backend.expectOne(`/api/acquirer/payments/${TX}/otp`);
      expect(refund.request.headers.get('Idempotency-Key')).toBe(REFUND);
      expect(otp.request.headers.has('Idempotency-Key')).toBe(false);
      refund.flush({});
      otp.flush({});
    });

    it('uses_the_key_of_the_http_context', () => {
      TestBed.inject(RefundsService)
        .refundPayment({ transactionId: TX, idempotencyKey: REFUND, refundRequest: { refundId: REFUND, amount: 1 } } as never)
        .subscribe();
      http.post('/api/acquirer/checkout/sessions/s-1/pay', {}, { context: withIdempotencyKey(TX) }).subscribe();
      backend.expectOne(`/api/acquirer/payments/${TX}/refunds`).flush({});
      expect(backend.expectOne('/api/acquirer/checkout/sessions/s-1/pay').request.headers.get('Idempotency-Key')).toBe(TX);
    });
  });

  describe('retry', () => {
    it('retries_a_get_after_a_network_error_with_exponential_backoff', () => {
      jest.useFakeTimers();
      let body: unknown;
      http.get('/api/acquirer/merchants/me').subscribe((b) => (body = b));
      const first = backend.expectOne('/api/acquirer/merchants/me');
      const correlationId = first.request.headers.get('X-Correlation-Id');
      first.error(new ProgressEvent('error'), { status: 0 });

      jest.advanceTimersByTime(RETRY_BASE_DELAY_MS - 1);
      backend.expectNone('/api/acquirer/merchants/me');
      jest.advanceTimersByTime(1);
      backend.expectOne('/api/acquirer/merchants/me').flush(null, { status: 503, statusText: 'KO' });

      jest.advanceTimersByTime(RETRY_BASE_DELAY_MS * 2);
      const third = backend.expectOne('/api/acquirer/merchants/me');
      expect(third.request.headers.get('X-Correlation-Id')).toBe(correlationId);
      third.flush({ id: 'm-1' });
      expect(body).toEqual({ id: 'm-1' });
    });

    it('gives_up_after_two_retries', () => {
      jest.useFakeTimers();
      let error: ApiError | undefined;
      http.get('/api/acquirer/merchants/me').subscribe({ error: (e) => (error = e) });
      for (let attempt = 0; attempt < 3; attempt++) {
        backend.expectOne('/api/acquirer/merchants/me').flush(null, { status: 503, statusText: 'KO' });
        jest.advanceTimersByTime(10_000);
      }
      backend.expectNone('/api/acquirer/merchants/me');
      expect(error?.code).toBe('SERVICE_INDISPONIBLE');
    });

    it('never_replays_a_post_without_idempotency_key', () => {
      jest.useFakeTimers();
      let error: ApiError | undefined;
      http.post(`/api/acquirer/payments/${TX}/otp`, { otp: '123456' }).subscribe({ error: (e) => (error = e) });
      backend.expectOne(`/api/acquirer/payments/${TX}/otp`).error(new ProgressEvent('error'), { status: 0 });
      jest.advanceTimersByTime(10_000);
      backend.expectNone(`/api/acquirer/payments/${TX}/otp`);
      expect(error?.code).toBe('RESEAU_INDISPONIBLE');
      expect(error?.outcomeUnknown).toBe(true);
    });

    it('replays_a_post_with_idempotency_key_on_503_honouring_retry_after', () => {
      jest.useFakeTimers();
      http.post(`/api/acquirer/payments/${TX}/refunds`, { refundId: REFUND, amount: 500 }).subscribe();
      backend
        .expectOne(`/api/acquirer/payments/${TX}/refunds`)
        .flush(null, { status: 503, statusText: 'KO', headers: { 'Retry-After': '2' } });
      jest.advanceTimersByTime(1_999);
      backend.expectNone(`/api/acquirer/payments/${TX}/refunds`);
      jest.advanceTimersByTime(1);
      const replay = backend.expectOne(`/api/acquirer/payments/${TX}/refunds`);
      expect(replay.request.headers.get('Idempotency-Key')).toBe(REFUND);
      replay.flush({});
    });

    it('does_not_retry_a_business_error', () => {
      let error: ApiError | undefined;
      http.get('/api/acquirer/payments/x').subscribe({ error: (e) => (error = e) });
      backend
        .expectOne('/api/acquirer/payments/x')
        .flush({ status: 404, code: 'TRANSACTION_INCONNUE' }, { status: 404, statusText: 'KO' });
      backend.expectNone('/api/acquirer/payments/x');
      expect(error?.code).toBe('TRANSACTION_INCONNUE');
      expect(error?.message).toBe('Transaction introuvable.');
    });
  });

  describe('timeout', () => {
    it('applies_the_x_timeout_ms_budget_of_the_contract', () => {
      jest.useFakeTimers();
      let error: ApiError | undefined;
      // switch.yaml : GET /api/switch/transactions a x-timeout-ms = 2000
      http.get('/api/switch/transactions').subscribe({ error: (e) => (error = e) });
      const req = backend.expectOne('/api/switch/transactions');
      jest.advanceTimersByTime(1_999);
      expect(error).toBeUndefined();
      jest.advanceTimersByTime(1);
      expect(req.cancelled).toBe(true);
      expect(error?.code).toBe('DELAI_DEPASSE');
      expect(error?.isTimeout).toBe(true);
      // Un délai dépassé n'est jamais rejoué : le serveur a pu traiter la requête
      jest.advanceTimersByTime(10_000);
      backend.expectNone('/api/switch/transactions');
    });

    it('defaults_to_15_seconds_and_accepts_an_override', () => {
      jest.useFakeTimers();
      const errors: string[] = [];
      http.post(`/api/acquirer/payments/${TX}/otp`, {}).subscribe({ error: (e) => errors.push(`otp:${e.code}`) });
      http
        .get('/api/acquirer/merchants/me', { context: withTimeout(500, new HttpContext()) })
        .subscribe({ error: (e) => errors.push(`me:${e.code}`) });
      jest.advanceTimersByTime(500);
      expect(errors).toEqual(['me:DELAI_DEPASSE']);
      jest.advanceTimersByTime(14_500);
      expect(errors).toEqual(['me:DELAI_DEPASSE', 'otp:DELAI_DEPASSE']);
      backend.match(() => true);
    });
  });

  describe('errors', () => {
    it('converts_a_problem_detail_into_an_api_error', () => {
      let error: ApiError | undefined;
      http.post(`/api/acquirer/payments/${TX}/capture`, { amount: 99999 }).subscribe({ error: (e) => (error = e) });
      backend.expectOne(`/api/acquirer/payments/${TX}/capture`).flush(
        { status: 422, code: 'MONTANT_SUPERIEUR_AUTORISE', detail: 'stack trace interne', transactionId: TX },
        { status: 422, statusText: 'KO', headers: { 'Content-Type': 'application/problem+json' } },
      );
      expect(error).toBeInstanceOf(ApiError);
      expect(error?.status).toBe(422);
      expect(error?.message).toBe('Le montant dépasse le montant autorisé.');
      expect(error?.message).not.toContain('stack');
      expect(error?.transactionId).toBe(TX);
    });

    it('maps_a_response_without_problem_to_a_code_by_status', () => {
      const codes: string[] = [];
      for (const status of [403, 429, 502, 504, 500]) {
        http.get(`/api/acquirer/payments/${status}`).subscribe({ error: (e) => codes.push(e.code) });
        backend.expectOne(`/api/acquirer/payments/${status}`).flush('<html>', { status, statusText: 'KO' });
      }
      expect(codes).toEqual(['FORBIDDEN_OPERATION', 'RATE_LIMITED', 'SERVICE_INDISPONIBLE', 'DELAI_DEPASSE', 'ERREUR_INCONNUE']);
    });
  });
});

describe('findOperation', () => {
  it('matches_literal_paths_before_path_variables', () => {
    expect(findOperation('GET', '/api/issuer/cardholders/me')?.operationId).toBe('issuer.me');
    expect(findOperation('GET', '/api/issuer/cardholders/42')?.path).toBe('/api/issuer/cardholders/{id}');
  });

  it('ignores_origin_and_query_string', () => {
    expect(findOperation('get', 'http://localhost:8080/api/switch/transactions?page=2')?.timeoutMs).toBe(2000);
    expect(findOperation('DELETE', '/api/switch/transactions')).toBeUndefined();
  });

  it('knows_the_operations_that_declare_an_idempotency_key', () => {
    expect(findOperation('POST', '/api/acquirer/payments')?.idempotencyKey).toBe(true);
    expect(findOperation('POST', `/api/acquirer/payments/${TX}/refunds`)?.idempotencyKey).toBe(true);
    expect(findOperation('POST', `/api/acquirer/payments/${TX}/cancel`)?.idempotencyKey).toBe(false);
  });
});
