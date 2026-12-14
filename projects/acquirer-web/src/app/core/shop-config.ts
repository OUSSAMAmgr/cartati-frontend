import { HttpClient } from '@angular/common/http';
import { APP_INITIALIZER, EnvironmentProviders, Injectable, inject, makeEnvironmentProviders, signal } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';

/**
 * Configuration de la boutique, lue au démarrage dans /shop-config.json (fichier statique, réécrit au démarrage
 * de l'image Nginx à partir de SHOP_MERCHANT_KEY et SHOP_NAME) : la même image sert n'importe quel commerçant.
 * La clé publiable (pk_...) n'est pas un secret : elle ne permet que d'ouvrir une session de paiement.
 */
export interface ShopConfig {
  readonly shopName: string;
  readonly merchantKey: string;
}

export const SHOP_CONFIG_URL = 'shop-config.json';
export const DEFAULT_SHOP_CONFIG: ShopConfig = { shopName: 'Boutique de démo', merchantKey: '' };

@Injectable({ providedIn: 'root' })
export class ShopConfigService {
  private readonly config = signal<ShopConfig>(DEFAULT_SHOP_CONFIG);

  readonly shopName = () => this.config().shopName;
  readonly merchantKey = () => this.config().merchantKey;
  /** Sans clé publiable, la boutique s'affiche mais le paiement est impossible. */
  readonly canCheckout = () => this.config().merchantKey.startsWith('pk_');

  set(config: Partial<ShopConfig>): void {
    this.config.set({
      shopName: config.shopName?.trim() || DEFAULT_SHOP_CONFIG.shopName,
      merchantKey: config.merchantKey?.trim() ?? '',
    });
  }

  load(http: HttpClient): Observable<void> {
    return http.get<Partial<ShopConfig>>(SHOP_CONFIG_URL).pipe(
      catchError(() => of({})),
      map((config) => this.set(config ?? {})),
    );
  }
}

export function provideShopConfig(): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: APP_INITIALIZER,
      multi: true,
      useFactory: () => {
        const service = inject(ShopConfigService);
        const http = inject(HttpClient);
        return () => service.load(http);
      },
    },
  ]);
}
