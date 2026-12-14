import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { Network } from '@capacitor/network';
import type { PluginListenerHandle } from '@capacitor/core';

/**
 * État du réseau (plugin Network : événements du système sur Android, navigator.onLine sur le web).
 * Hors ligne : bannière et opérations désactivées. Aucune file d'attente : une opération sur la carte
 * n'est jamais rejouée en différé (on affiche une erreur, le porteur recommence).
 */
@Injectable({ providedIn: 'root' })
export class NetworkStatus {
  private readonly state = signal(true);
  readonly online = this.state.asReadonly();

  constructor() {
    let handle: PluginListenerHandle | null = null;
    let destroyed = false;
    void Network.getStatus()
      .then((status) => this.state.set(status.connected))
      .catch(() => undefined);
    void Network.addListener('networkStatusChange', (status) => this.state.set(status.connected))
      .then((h) => {
        if (destroyed) {
          void h.remove();
        } else {
          handle = h;
        }
      })
      .catch(() => undefined);
    inject(DestroyRef).onDestroy(() => {
      destroyed = true;
      void handle?.remove();
    });
  }
}
