import { HttpContext } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService, LoginResponse, Role } from '@cartati/shared/api/user';
import { Observable, catchError, defer, finalize, from, map, of, shareReplay, switchMap, tap, throwError } from 'rxjs';
import { NO_RETRY, SKIP_AUTH } from '../http/http-context';
import { AUTH_CLOCK, AUTH_CONFIG } from './auth.config';
import { JwtClaims, decodeJwt } from './jwt';
import { REFRESH_TOKEN_STORE } from './refresh-token-store';

export interface AuthUser {
  readonly userId: string;
  readonly roles: readonly Role[];
  readonly passwordChangeRequired: boolean;
}

interface SessionState {
  readonly accessToken: string;
  readonly claims: JwtClaims;
  readonly user: AuthUser;
}

const PUBLIC_CONTEXT = () => new HttpContext().set(SKIP_AUTH, true).set(NO_RETRY, true);

/**
 * Session de l'utilisateur connecté : access token JWT en mémoire uniquement (signal), refresh token dans le
 * REFRESH_TOKEN_STORE. Un seul refresh à la fois : les requêtes qui reçoivent un 401 en même temps attendent
 * le même (le refresh token est à usage unique : deux refresh parallèles révoqueraient toute la session).
 */
@Injectable({ providedIn: 'root' })
export class AuthSession {
  private readonly authApi = inject(AuthService);
  private readonly router = inject(Router);
  private readonly config = inject(AUTH_CONFIG);
  private readonly clock = inject(AUTH_CLOCK);
  private readonly store = inject(REFRESH_TOKEN_STORE);

  private readonly state = signal<SessionState | null>(null);
  private refreshing: Observable<string> | null = null;

  readonly user = computed(() => this.state()?.user ?? null);
  readonly isAuthenticated = computed(() => this.state() !== null);
  readonly roles = computed(() => this.state()?.user.roles ?? []);

  /** Access token courant (lecture synchrone, pour l'interceptor) */
  accessToken(): string | null {
    return this.state()?.accessToken ?? null;
  }

  hasAnyRole(roles: readonly Role[]): boolean {
    const mine = this.roles();
    return roles.some((role) => mine.includes(role));
  }

  /** Âge du jeton en secondes (claim iat) : le PAN complet exige un jeton de moins de 120 s. */
  tokenAgeSeconds(): number | null {
    const iat = this.state()?.claims.iat;
    return typeof iat === 'number' ? Math.floor(this.clock() / 1000) - iat : null;
  }

  login(phoneNumber: string, password: string): Observable<AuthUser> {
    return this.authApi
      .login({ loginRequest: { phoneNumber, password } }, 'body', false, { context: PUBLIC_CONTEXT() })
      .pipe(switchMap((response) => this.open(response)));
  }

  /**
   * Nouvelle paire de jetons. Partagé entre appels simultanés ; en cas d'échec la session est fermée et
   * l'erreur propagée (l'interceptor redirige alors vers la connexion).
   */
  refresh(): Observable<string> {
    if (!this.refreshing) {
      this.refreshing = defer(() => from(this.store.get())).pipe(
        switchMap((refreshToken) =>
          refreshToken
            ? this.authApi.refresh({ refreshTokenRequest: { refreshToken } }, 'body', false, { context: PUBLIC_CONTEXT() })
            : throwError(() => new Error('Aucun refresh token')),
        ),
        switchMap((response) => this.open(response)),
        map(() => this.accessToken() as string),
        catchError((error) => from(this.clear()).pipe(switchMap(() => throwError(() => error)))),
        finalize(() => (this.refreshing = null)),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    }
    return this.refreshing;
  }

  /**
   * Access token utilisable maintenant : rafraîchi s'il expire bientôt ; null sans session en mémoire
   * (requête anonyme envoyée telle quelle : reprendre une session est le rôle de restore(), via la garde).
   */
  validAccessToken(): Observable<string | null> {
    const current = this.state();
    if (!current) {
      return of(null);
    }
    return this.expiresSoon(current.claims) ? this.refresh() : of(current.accessToken);
  }

  /** Reprise de session au démarrage (mobile : refresh token du stockage sécurisé). */
  restore(): Observable<boolean> {
    if (this.isAuthenticated()) {
      return of(true);
    }
    return defer(() => from(this.store.get())).pipe(
      switchMap((refreshToken) => (refreshToken ? this.refresh().pipe(map(() => true)) : of(false))),
      catchError(() => of(false)),
    );
  }

  /** Déconnexion : révoque le refresh token côté serveur (best effort) puis retourne à la connexion. */
  logout(): Observable<void> {
    return defer(() => from(this.store.get())).pipe(
      switchMap((refreshToken) =>
        refreshToken
          ? this.authApi
              .logout({ refreshTokenRequest: { refreshToken } }, 'body', false, { context: PUBLIC_CONTEXT() })
              .pipe(catchError(() => of(null)))
          : of(null),
      ),
      switchMap(() => from(this.clear())),
      tap(() => void this.router.navigateByUrl(this.config.loginPath)),
      map(() => undefined),
    );
  }

  /** Session expirée ou révoquée : on oublie tout et on renvoie vers la connexion, avec l'URL de retour. */
  expire(): void {
    const returnUrl = this.router.url;
    void this.clear().then(() =>
      this.router.navigate([this.config.loginPath], {
        queryParams: returnUrl && returnUrl !== '/' && !returnUrl.startsWith(this.config.loginPath) ? { returnUrl } : {},
      }),
    );
  }

  private async clear(): Promise<void> {
    this.state.set(null);
    await this.store.clear();
  }

  private open(response: LoginResponse): Observable<AuthUser> {
    const claims = decodeJwt(response.accessToken) ?? {};
    const roles = (Array.isArray(claims.roles) ? claims.roles : [response.role]).filter(
      (role): role is Role => Object.values(Role).includes(role as Role),
    );
    const user: AuthUser = {
      userId: claims.sub ?? response.userId,
      // Tant que le mot de passe n'est pas changé, le jeton ne porte aucun rôle (contrat user.yaml)
      roles: response.passwordChangeRequired ? [] : roles,
      passwordChangeRequired: response.passwordChangeRequired,
    };
    return from(this.store.set(response.refreshToken)).pipe(
      tap(() => this.state.set({ accessToken: response.accessToken, claims, user })),
      map(() => user),
    );
  }

  private expiresSoon(claims: JwtClaims): boolean {
    return typeof claims.exp === 'number' && claims.exp * 1000 - this.clock() < this.config.refreshMarginMs;
  }
}
