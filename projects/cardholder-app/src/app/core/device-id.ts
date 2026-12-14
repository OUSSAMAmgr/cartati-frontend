import { newUuid } from '@cartati/shared';

export const DEVICE_ID_KEY = 'cartati.wallet.deviceId';

/**
 * Identifiant de ce téléphone pour le portefeuille (contrat : « généré et conservé par l'app »). Un token est
 * lié à une carte ET à un appareil : ajouter deux fois la même carte depuis ce téléphone rend le même token.
 * Ce n'est pas un secret (ni PAN ni clé) : le stockage local de la WebView suffit, sur le web comme sur Android.
 * Stockage indisponible (navigation privée stricte) : un id par session, le portefeuille reste utilisable.
 */
export function deviceId(storage: Storage | null = safeLocalStorage()): string {
  const known = storage?.getItem(DEVICE_ID_KEY);
  if (known) {
    return known;
  }
  const created = newUuid();
  try {
    storage?.setItem(DEVICE_ID_KEY, created);
  } catch {
    // quota ou stockage interdit : id de session
  }
  return created;
}

let sessionFallback: Storage | null = null;

function safeLocalStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return (sessionFallback ??= memoryStorage());
  }
}

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => void values.delete(key),
    setItem: (key, value) => void values.set(key, value),
  };
}
