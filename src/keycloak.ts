
import Keycloak from 'keycloak-js';

// isLocalContext vit dans lib/context.ts (sans dépendance, testable) et est
// réexporté ici pour les importateurs historiques.
export { isLocalContext } from './lib/context.ts';

const keycloak = new Keycloak({
  url: 'https://auth.konf.sh',
  realm: 'cygma',
  clientId: 'glouton',
});

/** Déconnexion : met fin à la session SSO Keycloak, puis revient sur l'app. */
export function logout(): void {
  keycloak.logout({ redirectUri: location.origin });
}

/** Access token Keycloak courant (undefined si pas authentifié ou contexte local). */
export function accessToken(): string | undefined {
  return keycloak.authenticated === true ? keycloak.token ?? undefined : undefined;
}

export default keycloak;
