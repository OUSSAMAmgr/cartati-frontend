import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { RouteReuseStrategy, provideRouter, withComponentInputBinding } from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular/standalone';
import { provideCartati } from '@cartati/shared';
import { routes } from './app.routes';
import { apiBaseUrl } from './core/runtime';
import { cardholderRefreshTokenStore } from './core/secure-refresh-token-store';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    // Style Material Design sur toutes les plateformes (même rendu web et Android)
    provideIonicAngular({ mode: 'md' }),
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    provideRouter(routes, withComponentInputBinding()),
    provideCartati({ apiBaseUrl: apiBaseUrl(), refreshTokenStore: () => cardholderRefreshTokenStore() }),
  ],
};
