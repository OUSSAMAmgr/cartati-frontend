import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { MatPaginatorIntl } from '@angular/material/paginator';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideCartati } from '@cartati/shared';
import { routes } from './app.routes';
import { provideConsoleConfig } from './core/console-config';
import { FrenchPaginatorIntl } from './core/paginator-intl';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes, withComponentInputBinding()),
    provideAnimationsAsync(),
    provideCartati(),
    provideConsoleConfig(),
    { provide: MatPaginatorIntl, useClass: FrenchPaginatorIntl },
  ],
};
