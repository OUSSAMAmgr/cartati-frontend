/** JWT non signé pour les tests (le front ne vérifie jamais la signature : c'est le rôle de la gateway). */
export function testJwt(claims: Record<string, unknown>): string {
  const encode = (value: unknown) =>
    btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode(claims)}.signature`;
}

export const NOW_MS = Date.parse('2026-12-13T10:00:00Z');
export const NOW_S = NOW_MS / 1000;
