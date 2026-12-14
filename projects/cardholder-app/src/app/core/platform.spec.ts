import { MemoryRefreshTokenStore } from '@cartati/shared';
import { STATUS_BAR_COLOR, initNativeShell } from './native-shell';
import { NATIVE_GATEWAY_URL, apiBaseUrl } from './runtime';
import { REFRESH_TOKEN_KEY, SecureKeyValueStorage, SecureRefreshTokenStore, cardholderRefreshTokenStore } from './secure-refresh-token-store';

/** Faux stockage sécurisé : rejette comme le plugin quand la clé est absente. */
function fakeStorage(): SecureKeyValueStorage & { readonly items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    get: async ({ key }) => {
      if (!items.has(key)) {
        throw new Error('Item with given key does not exist');
      }
      return { value: items.get(key) as string };
    },
    set: async ({ key, value }) => {
      items.set(key, value);
      return { value: true };
    },
    remove: async ({ key }) => {
      if (!items.delete(key)) {
        throw new Error('Item with given key does not exist');
      }
      return { value: true };
    },
  };
}

describe('plateforme de l’app porteur', () => {
  afterEach(() => localStorage.clear());

  it('calls_the_api_on_the_same_origin_on_the_web_and_on_the_gateway_on_android', () => {
    expect(apiBaseUrl(false)).toBe('');
    expect(apiBaseUrl(true)).toBe(NATIVE_GATEWAY_URL);
  });

  it('keeps_the_refresh_token_in_secure_storage_on_android', async () => {
    const storage = fakeStorage();
    const store = new SecureRefreshTokenStore(storage);

    expect(await store.get()).toBeNull();
    await store.set('rt-1');
    expect(storage.items.get(REFRESH_TOKEN_KEY)).toBe('rt-1');
    expect(await store.get()).toBe('rt-1');

    await store.clear();
    expect(await store.get()).toBeNull();
    await expect(store.clear()).resolves.toBeUndefined();
  });

  it('keeps_the_refresh_token_in_memory_only_on_the_web_never_in_local_storage', async () => {
    const store = cardholderRefreshTokenStore(false);
    expect(store).toBeInstanceOf(MemoryRefreshTokenStore);

    await store.set('rt-web');
    expect(await store.get()).toBe('rt-web');
    expect(localStorage.length).toBe(0);
  });

  it('uses_the_secure_store_on_android', () => {
    expect(cardholderRefreshTokenStore(true)).toBeInstanceOf(SecureRefreshTokenStore);
  });

  it('colors_the_status_bar_then_hides_the_splash_screen_on_android_only', async () => {
    const plugins = {
      statusBar: { setStyle: jest.fn(async () => undefined), setBackgroundColor: jest.fn(async () => undefined) },
      splashScreen: { hide: jest.fn(async () => undefined) },
    };

    await initNativeShell(false, plugins);
    expect(plugins.splashScreen.hide).not.toHaveBeenCalled();

    await initNativeShell(true, plugins);
    expect(plugins.statusBar.setBackgroundColor).toHaveBeenCalledWith({ color: STATUS_BAR_COLOR });
    expect(plugins.splashScreen.hide).toHaveBeenCalledTimes(1);
  });

  it('hides_the_splash_screen_even_if_the_status_bar_plugin_fails', async () => {
    const plugins = {
      statusBar: { setStyle: jest.fn(async () => Promise.reject(new Error('non pris en charge'))), setBackgroundColor: jest.fn() },
      splashScreen: { hide: jest.fn(async () => undefined) },
    };

    await initNativeShell(true, plugins);

    expect(plugins.splashScreen.hide).toHaveBeenCalledTimes(1);
  });
});
