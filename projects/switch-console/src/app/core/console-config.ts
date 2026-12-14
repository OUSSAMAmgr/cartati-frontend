import { HttpClient } from '@angular/common/http';
import { APP_INITIALIZER, EnvironmentProviders, Injectable, inject, makeEnvironmentProviders, signal } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';

/**
 * Configuration de la console lue au démarrage dans /console-config.json (réécrit au démarrage de l'image Nginx
 * à partir de JAEGER_URL) : l'adresse de l'interface Jaeger vue depuis le navigateur.
 */
export interface ConsoleConfig {
  readonly jaegerUrl: string;
}

export const CONSOLE_CONFIG_URL = 'console-config.json';
export const DEFAULT_CONSOLE_CONFIG: ConsoleConfig = { jaegerUrl: 'http://localhost:16686' };

/** Seules les URL http(s) sont acceptées (un lien javascript: ne doit jamais atteindre le DOM). */
export function normalizeJaegerUrl(value: string | null | undefined): string {
  const text = (value ?? '').trim().replace(/\/+$/, '');
  return /^https?:\/\/[^\s"'<>]+$/i.test(text) ? text : DEFAULT_CONSOLE_CONFIG.jaegerUrl;
}

/**
 * Recherche Jaeger des traces d'une transaction : chaque span HTTP porte le tag transactionId (L16), aucun
 * traceId n'est stocké. Le switch est le service de départ de la recherche (contrat switch.yaml).
 */
export function jaegerSearchUrl(jaegerUrl: string, transactionId: string): string {
  const params = new URLSearchParams({
    service: 'switch-service',
    tags: JSON.stringify({ transactionId }),
    lookback: '7d',
  });
  return `${normalizeJaegerUrl(jaegerUrl)}/search?${params.toString()}`;
}

@Injectable({ providedIn: 'root' })
export class ConsoleConfigService {
  private readonly config = signal<ConsoleConfig>(DEFAULT_CONSOLE_CONFIG);

  readonly jaegerUrl = () => this.config().jaegerUrl;

  set(config: Partial<ConsoleConfig>): void {
    this.config.set({ jaegerUrl: normalizeJaegerUrl(config.jaegerUrl) });
  }

  traceSearchUrl(transactionId: string): string {
    return jaegerSearchUrl(this.jaegerUrl(), transactionId);
  }

  load(http: HttpClient): Observable<void> {
    return http.get<Partial<ConsoleConfig>>(CONSOLE_CONFIG_URL).pipe(
      catchError(() => of({})),
      map((config) => this.set(config ?? {})),
    );
  }
}

export function provideConsoleConfig(): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: APP_INITIALIZER,
      multi: true,
      useFactory: () => {
        const service = inject(ConsoleConfigService);
        const http = inject(HttpClient);
        return () => service.load(http);
      },
    },
  ]);
}
