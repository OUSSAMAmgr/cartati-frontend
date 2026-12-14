import { ConsoleConfigService, jaegerSearchUrl, normalizeJaegerUrl } from './console-config';
import { safeReturnUrl } from '../features/auth/login-page.component';

describe('configuration de la console', () => {
  it('opens_jaeger_on_the_transaction_id_tag', () => {
    const url = new URL(jaegerSearchUrl('http://localhost:16686/', 'abc-123'));
    expect(url.origin + url.pathname).toBe('http://localhost:16686/search');
    expect(url.searchParams.get('service')).toBe('switch-service');
    expect(JSON.parse(url.searchParams.get('tags') ?? '')).toEqual({ transactionId: 'abc-123' });
  });

  it('accepts_only_http_urls_for_jaeger', () => {
    expect(normalizeJaegerUrl('https://jaeger.example/ui/')).toBe('https://jaeger.example/ui');
    expect(normalizeJaegerUrl('javascript:alert(1)')).toBe('http://localhost:16686');
    expect(normalizeJaegerUrl('')).toBe('http://localhost:16686');
    expect(normalizeJaegerUrl(undefined)).toBe('http://localhost:16686');
  });

  it('keeps_the_configured_jaeger_url', () => {
    const service = new ConsoleConfigService();
    service.set({ jaegerUrl: 'http://jaeger:16686' });
    expect(service.traceSearchUrl('t1')).toMatch(/^http:\/\/jaeger:16686\/search\?/);
    service.set({});
    expect(service.jaegerUrl()).toBe('http://localhost:16686');
  });

  it('returns_only_to_internal_urls_after_login', () => {
    expect(safeReturnUrl('/faults')).toBe('/faults');
    expect(safeReturnUrl(undefined)).toBe('/journal');
    expect(safeReturnUrl('https://evil.example')).toBe('/journal');
    expect(safeReturnUrl('//evil.example')).toBe('/journal');
  });
});
