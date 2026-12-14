import { Injectable, InjectionToken } from '@angular/core';

/**
 * Où garder le refresh token (opaque, usage unique, 8 h).
 * Web : en mémoire (perdu au rechargement, jamais dans localStorage). Mobile : stockage sécurisé Capacitor
 * (@capacitor-community/secure-storage, fourni par l'app porteur). L'access token, lui, reste toujours en mémoire.
 */
export interface RefreshTokenStore {
  get(): Promise<string | null>;
  set(token: string): Promise<void>;
  clear(): Promise<void>;
}

@Injectable()
export class MemoryRefreshTokenStore implements RefreshTokenStore {
  private token: string | null = null;

  async get(): Promise<string | null> {
    return this.token;
  }

  async set(token: string): Promise<void> {
    this.token = token;
  }

  async clear(): Promise<void> {
    this.token = null;
  }
}

export const REFRESH_TOKEN_STORE = new InjectionToken<RefreshTokenStore>('cartati.auth.refresh-token-store', {
  providedIn: 'root',
  factory: () => new MemoryRefreshTokenStore(),
});
