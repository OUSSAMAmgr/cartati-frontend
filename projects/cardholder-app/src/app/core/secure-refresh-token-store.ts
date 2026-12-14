import { MemoryRefreshTokenStore, RefreshTokenStore } from '@cartati/shared';
import { SecureStoragePlugin } from 'capacitor-secure-storage-plugin';
import { isNativePlatform } from './runtime';

/** Sous-ensemble du plugin utilisé ici (remplaçable dans les tests). */
export interface SecureKeyValueStorage {
  get(options: { key: string }): Promise<{ value: string }>;
  set(options: { key: string; value: string }): Promise<{ value: boolean }>;
  remove(options: { key: string }): Promise<{ value: boolean }>;
}

export const REFRESH_TOKEN_KEY = 'cartati.refresh-token';

/**
 * Refresh token dans le stockage sécurisé du téléphone (Android Keystore, iOS Keychain) via
 * capacitor-secure-storage-plugin. L'access token, lui, reste en mémoire (AuthSession).
 * Le plugin rejette la promesse quand la clé est absente : traité comme « pas de session ».
 */
export class SecureRefreshTokenStore implements RefreshTokenStore {
  constructor(private readonly storage: SecureKeyValueStorage = SecureStoragePlugin) {}

  async get(): Promise<string | null> {
    try {
      const { value } = await this.storage.get({ key: REFRESH_TOKEN_KEY });
      return value || null;
    } catch {
      return null;
    }
  }

  async set(token: string): Promise<void> {
    await this.storage.set({ key: REFRESH_TOKEN_KEY, value: token });
  }

  async clear(): Promise<void> {
    try {
      await this.storage.remove({ key: REFRESH_TOKEN_KEY });
    } catch {
      // Déjà absent
    }
  }
}

/**
 * Mobile : stockage sécurisé (la session survit au redémarrage de l'app).
 * Web : mémoire seulement. L'implémentation web du plugin écrit dans localStorage (simple base64) :
 * jamais pour un jeton (lisible par tout script de l'origine). Un rechargement redemande la connexion.
 */
export function cardholderRefreshTokenStore(native: boolean = isNativePlatform()): RefreshTokenStore {
  return native ? new SecureRefreshTokenStore() : new MemoryRefreshTokenStore();
}
