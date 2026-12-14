import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { Role } from '@cartati/shared/api/user';
import { Observable, map, of } from 'rxjs';
import { AUTH_CONFIG } from './auth.config';
import { AuthSession } from './auth-session';

/**
 * Garde d'accès : session (reprise si possible), mot de passe changé, et l'un des rôles demandés.
 * Sans rôle demandé, une session suffit. Le contrôle réel reste côté serveur (gateway + @PreAuthorize) :
 * la garde évite seulement d'afficher un écran inutilisable.
 */
export function roleGuard(...roles: Role[]): CanActivateFn {
  return (_route, state): Observable<boolean | UrlTree> => {
    const session = inject(AuthSession);
    const router = inject(Router);
    const config = inject(AUTH_CONFIG);
    const ready = session.isAuthenticated() ? of(true) : session.restore();
    return ready.pipe(
      map((authenticated) => {
        if (!authenticated) {
          return router.createUrlTree([config.loginPath], { queryParams: { returnUrl: state.url } });
        }
        if (session.user()?.passwordChangeRequired) {
          return state.url.startsWith(config.changePasswordPath) || router.createUrlTree([config.changePasswordPath]);
        }
        return roles.length === 0 || session.hasAnyRole(roles) || router.createUrlTree([config.forbiddenPath]);
      }),
    );
  };
}

/** Une session suffit (n'importe quel rôle). */
export const authGuard: CanActivateFn = (route, state) => roleGuard()(route, state);
