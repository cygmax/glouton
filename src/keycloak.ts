
import Keycloak from 'keycloak-js';

const keycloak = new Keycloak({
  url: 'https://auth.konf.sh',
  realm: 'cygma',
  clientId: 'glouton',
});

/**
 * Contexte « local » : dev Vite (localhost) ou fichier unique (file://) —
 * pas de Keycloak, l'app reste ouverte et 100 % hors-ligne (local-first).
 */
export function isLocalContext(): boolean {
  if (location.protocol !== 'https:' && location.protocol !== 'http:') return true;
  return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
}

/** Déconnexion : met fin à la session SSO Keycloak, puis revient sur l'app. */
export function logout(): void {
  keycloak.logout({ redirectUri: location.origin });
}

/** Access token Keycloak courant (undefined si pas authentifié ou contexte local). */
export function accessToken(): string | undefined {
  return keycloak.authenticated === true ? keycloak.token ?? undefined : undefined;
}

export default keycloak;
