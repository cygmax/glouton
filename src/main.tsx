import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./styles.css";

const racine = document.getElementById("root");
if (!racine) {
  throw new Error("Élément #root introuvable dans index.html");
}

createRoot(racine).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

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