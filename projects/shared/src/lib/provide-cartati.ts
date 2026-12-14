import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { EnvironmentProviders, Provider, makeEnvironmentProviders } from '@angular/core';
import { AcquirerConfiguration } from '@cartati/shared/api/acquirer';
import { IssuerConfiguration } from '@cartati/shared/api/issuer';
import { SwitchConfiguration } from '@cartati/shared/api/switch';
import { TokenConfiguration } from '@cartati/shared/api/token';
import { UserConfiguration } from '@cartati/shared/api/user';
import { AUTH_CONFIG, AuthConfig, DEFAULT_AUTH_CONFIG } from './auth/auth.config';
import { REFRESH_TOKEN_STORE, RefreshTokenStore } from './auth/refresh-token-store';
import { CARTATI_INTERCEPTORS } from './http/interceptors';

export interface CartatiOptions {
  /**
   * Préfixe des URL d'API. Défaut '' : même origine, Nginx (ou le proxy de ng serve) relaie /api vers la
   * gateway ; les chemins des contrats commencent déjà par /api. Mobile (Capacitor) : URL de la gateway.
   */
  readonly apiBaseUrl?: string;
  readonly auth?: Partial<AuthConfig>;
  /** Stockage du refresh token (défaut : mémoire) */
  readonly refreshTokenStore?: () => RefreshTokenStore;
}

/**
 * À placer dans les providers de l'application : HttpClient avec la chaîne d'interceptors CARTATI et la
 * configuration des 5 clients générés (user, acquirer, switch, token, issuer).
 */
export function provideCartati(options: CartatiOptions = {}): EnvironmentProviders {
  const basePath = options.apiBaseUrl ?? '';
  const providers: Provider[] = [
    { provide: UserConfiguration, useFactory: () => new UserConfiguration({ basePath }) },
    { provide: AcquirerConfiguration, useFactory: () => new AcquirerConfiguration({ basePath }) },
    { provide: SwitchConfiguration, useFactory: () => new SwitchConfiguration({ basePath }) },
    { provide: TokenConfiguration, useFactory: () => new TokenConfiguration({ basePath }) },
    { provide: IssuerConfiguration, useFactory: () => new IssuerConfiguration({ basePath }) },
    { provide: AUTH_CONFIG, useValue: { ...DEFAULT_AUTH_CONFIG, ...options.auth } },
  ];
  if (options.refreshTokenStore) {
    providers.push({ provide: REFRESH_TOKEN_STORE, useFactory: options.refreshTokenStore });
  }
  return makeEnvironmentProviders([provideHttpClient(withInterceptors([...CARTATI_INTERCEPTORS])), ...providers]);
}
