import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import keycloak from "./keycloak.ts";
import "./styles.css";

const racineEl = document.getElementById("root");
if (!racineEl) {
  throw new Error("Élément #root introuvable dans index.html");
}
const racine: HTMLElement = racineEl;

/**
 * Contexte « local » : dev Vite (localhost) ou fichier unique (file://) —
 * pas de Keycloak, l'app reste ouverte et 100 % hors-ligne (local-first).
 */
function estContexteLocal(): boolean {
  if (location.protocol !== "https:" && location.protocol !== "http:") return true;
  return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
}

/** Affiche un message à la place de l'app quand l'authentification échoue. */
function afficherErreurAuth(message: string): void {
  racine.textContent = "";
  const p = document.createElement("p");
  p.textContent = message;
  p.style.cssText =
    "font-family: system-ui, sans-serif; max-width: 32rem; margin: 4rem auto; padding: 0 1rem; text-align: center;";
  racine.appendChild(p);
}

/**
 * Démarre l'app. Servie en ligne (glouton.cygma.store), une connexion
 * Keycloak est exigée AVANT le rendu : `login-required` redirige vers la
 * page de connexion Keycloak si personne n'est authentifié.
 */
async function demarrer(): Promise<void> {
  if (!estContexteLocal()) {
    try {
      const authentifie = await keycloak.init({
        onLoad: "login-required",
        pkceMethod: "S256",
        checkLoginIframe: false,
      });
      if (!authentifie && !keycloak.authenticated) {
        await keycloak.login();
        return; // la page navigue vers Keycloak : on ne rend pas l'app
      }
      // Renouvellement proactif du token, sinon la synchro casse à l'expiration.
      keycloak.onTokenExpired = () => {
        keycloak.updateToken(30).catch(() => keycloak.login());
      };
    } catch (e) {
      console.error("Keycloak indisponible :", e);
      afficherErreurAuth(
        "Connexion impossible : le serveur d'authentification (Keycloak) est injoignable. Réessayez plus tard — ou utilisez l'app en local, elle reste utilisable hors-ligne.",
      );
      return;
    }
  }
  createRoot(racine).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void demarrer();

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