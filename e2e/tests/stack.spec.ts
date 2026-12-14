import { expect, test } from '@playwright/test';

// Préalable de tous les parcours : la stack commune répond (Nginx → gateway → user-service).
const gateway = process.env['GATEWAY_URL'] ?? 'http://127.0.0.1:8080';

test('la gateway publie les clés de signature des JWT', async ({ request }) => {
  const response = await request.get(`${gateway}/.well-known/jwks.json`);
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body.keys.length).toBeGreaterThan(0);
});

test('une route protégée sans jeton renvoie un ProblemDetail 401', async ({ request }) => {
  const response = await request.get(`${gateway}/api/acquirer/payments`);
  expect(response.status()).toBe(401);
  expect(response.headers()['content-type']).toContain('application/problem+json');
});
