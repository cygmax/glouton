/**
 * Contexte d'exécution de l'app : « local » (dev Vite sur localhost, ou
 * fichier unique ouvert en file://) vs « hébergé » (https, ex. le Worker
 * Cloudflare glouton.cygma.store). En local : pas de Keycloak, l'app reste
 * 100 % hors-ligne (local-first). Module sans dépendance, testable en node.
 */
export function isLocalContext(): boolean {
  if (typeof location === "undefined") return true; // tests (node) : contexte local
  if (location.protocol !== "https:" && location.protocol !== "http:") return true; // file://…
  return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
}
