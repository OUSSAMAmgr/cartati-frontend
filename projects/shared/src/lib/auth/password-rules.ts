/** Règle du contrat user.yaml : 10 à 64 caractères, une minuscule, une majuscule et un chiffre. */
export const NEW_PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{10,64}$/;

/**
 * Après connexion : l'URL demandée si elle est interne à l'application (jamais une autre origine, ni la
 * page de connexion elle-même), sinon l'écran d'accueil de l'application.
 */
export function safeReturnUrl(returnUrl: string | null | undefined, fallback: string, loginPath = '/login'): string {
  return returnUrl && returnUrl.startsWith('/') && !returnUrl.startsWith('//') && !returnUrl.startsWith(loginPath)
    ? returnUrl
    : fallback;
}
