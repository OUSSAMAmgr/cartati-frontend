/** Claims du JWT RS256 émis par user-service (lecture seule : la signature est vérifiée par la gateway). */
export interface JwtClaims {
  readonly sub?: string;
  readonly roles?: readonly string[];
  /** secondes depuis l'époque */
  readonly exp?: number;
  readonly iat?: number;
  readonly [claim: string]: unknown;
}

/** Décode la charge utile d'un JWT (base64url, UTF-8) ; null si le jeton est illisible. */
export function decodeJwt(token: string): JwtClaims | null {
  const payload = token.split('.')[1];
  if (!payload) {
    return null;
  }
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(payload.length / 4) * 4, '=');
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const claims: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return claims && typeof claims === 'object' ? (claims as JwtClaims) : null;
  } catch {
    return null;
  }
}
