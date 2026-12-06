import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import keycloak, { isLocalContext } from "./keycloak.ts";
import "./styles.css";

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Élément #root introuvable dans index.html");
}
const root: HTMLElement = rootEl;

/** Affiche un message à la place de l'app quand l'authentification échoue. */
function showAuthError(message: string): void {
  root.textContent = "";
  const p = document.createElement("p");
  p.textContent = message;
  p.style.cssText =
    "font-family: system-ui, sans-serif; max-width: 32rem; margin: 4rem auto; padding: 0 1rem; text-align: center;";
  root.appendChild(p);
}

/**
 * Démarre l'app. Servie en ligne (glouton.cygma.store), une connexion
 * Keycloak est exigée AVANT le rendu : `login-required` redirige vers la
 * page de connexion Keycloak si personne n'est authentifié.
 * Exception : un lien de partage `#/s/…` (QR code) reste PUBLIC — on tente
 * juste `check-sso` : avec une session, l'app est complète (synchro incluse) ;
 * sans session, l'app se rend quand même en local-first (le visiteur peut
 * lire la recette reçue, la télécharger en .txt, voire l'enregistrer en local).
 */
async function start(): Promise<void> {
  if (!isLocalContext()) {
    const shareHash = location.hash.startsWith("#/s/");
    try {
      const authenticated = await keycloak.init({
        onLoad: shareHash ? "check-sso" : "login-required",
        // Conserve le hash (#/s/…) au retour de la redirection Keycloak.
        redirectUri: window.location.href,
        pkceMethod: "S256",
        checkLoginIframe: false,
      });
      if (!authenticated && !keycloak.authenticated && !shareHash) {
        await keycloak.login();
        return; // la page navigue vers Keycloak : on ne rend pas l'app
      }
      // Renouvellement proactif du token, sinon la synchro casse à l'expiration.
      keycloak.onTokenExpired = () => {
        keycloak.updateToken(30).catch(() => keycloak.login());
      };
    } catch (e) {
      console.error("Keycloak indisponible :", e);
      showAuthError(
        "Connexion impossible : le serveur d'authentification (Keycloak) est injoignable. Réessayez plus tard — ou utilisez l'app en local, elle reste utilisable hors-ligne.",
      );
      return;
    }
  }
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void start();

// Service worker de la PWA : uniquement en build de production avec
// VITE_PWA=true (jamais en dev ni dans le fichier unique file://).
// Enregistrement manuel (injectRegister: "null" côté plugin) : pas besoin
// de workbox-window, et un refus d'enregistrement ne bloque pas l'app.
if (import.meta.env.PROD && import.meta.env.VITE_PWA === "true") {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {
      // contexte non sécurisé ou SW indisponible : l'app fonctionne quand même
    });
  });
}