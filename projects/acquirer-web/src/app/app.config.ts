import { ApplicationConfig, inject, provideZoneChangeDetection } from '@angular/core';
import { MatPaginatorIntl } from '@angular/material/paginator';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideCartati } from '@cartati/shared';
import { AcquirerConfiguration } from '@cartati/shared/api/acquirer';
import { routes } from './app.routes';
import { FrenchPaginatorIntl } from './core/paginator-intl';
import { ShopConfigService, provideShopConfig } from './core/shop-config';
import { CheckoutSessionStore } from './features/checkout/checkout-session.store';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes, withComponentInputBinding()),
    provideAnimationsAsync(),
    provideCartati(),
    provideShopConfig(),
    { provide: MatPaginatorIntl, useClass: FrenchPaginatorIntl },
    // Boutique : la clé publiable ouvre la session, le jeton de session (en mémoire et dans l'onglet) la paie.
    // Remplace la configuration de provideCartati (déclarée après elle).
    {
      provide: AcquirerConfiguration,
      useFactory: () => {
        const shop = inject(ShopConfigService);
        const checkout = inject(CheckoutSessionStore);
        return new AcquirerConfiguration({
          basePath: '',
          credentials: {
            merchantKey: () => shop.merchantKey() || undefined,
            checkoutToken: () => checkout.token(),
          },
        });
      },
    },
  ],
};
