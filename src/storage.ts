import type { Recette } from "./types.ts";
import { recettesDemo } from "./data/demo.ts";

const CLE = "glouton.recettes.v1";

/** Interface de stockage : locale aujourd'hui, remplaçable plus tard. */
export interface Depot {
  lister(): Recette[];
  obtenir(id: string): Recette | undefined;
  creer(recette: Recette): Recette;
  modifier(recette: Recette): Recette;
  supprimer(id: string): void;
  remplacerTout(recettes: Recette[]): void;
}

function nouvelId(): string {
  // crypto.randomUUID existe dans tous les navigateurs cibles ; repli sinon.
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `r-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

export function nouvelIdIngredient(): string {
  return `i-${Math.floor(Math.random() * 1e9).toString(36)}`;
}

/** Lit le JSON stocké ; sur toute anomalie, repart proprement. */
function lireBrut(): Recette[] | null {
  try {
    const brut = localStorage.getItem(CLE);
    if (!brut) return null;
    const data = JSON.parse(brut);
    if (!Array.isArray(data)) return null;
    return data as Recette[];
  } catch {
    return null;
  }
}

function ecrire(recettes: Recette[]): void {
  try {
    localStorage.setItem(CLE, JSON.stringify(recettes));
  } catch {
    // quota plein ou stockage refusé : on n'empêche pas l'app de fonctionner
  }
}

/** Crée le dépôt localStorage ; sème les recettes de démo au premier lancement. */
export function creerDepotLocalStorage(): Depot {
  let cache: Recette[] | null = null;

  function charger(): Recette[] {
    if (cache) return cache;
    const lu = lireBrut();
    if (lu && lu.length > 0) {
      cache = lu;
    } else {
      cache = recettesDemo.map((r) => ({ ...r }));
      ecrire(cache);
    }
    return cache;
  }

  function sauver(): void {
    if (cache) ecrire(cache);
  }

  return {
    lister() {
      return [...charger()];
    },
    obtenir(id) {
      return charger().find((r) => r.id === id);
    },
    creer(recette) {
      const liste = charger();
      const cree: Recette = { ...recette, id: recette.id || nouvelId() };
      liste.push(cree);
      sauver();
      return cree;
    },
    modifier(recette) {
      const liste = charger();
      const i = liste.findIndex((r) => r.id === recette.id);
      if (i >= 0) {
        liste[i] = recette;
        sauver();
      }
      return recette;
    },
    supprimer(id) {
      const liste = charger();
      const i = liste.findIndex((r) => r.id === id);
      if (i >= 0) {
        liste.splice(i, 1);
        sauver();
      }
    },
    remplacerTout(recettes) {
      cache = recettes;
      sauver();
    },
  };
}

/** Sérialise tout le carnet en JSON lisible (sauvegarde). */
export function exporterJSON(recettes: Recette[]): string {
  return JSON.stringify(recettes, null, 2);
}

/** Parse un JSON de sauvegarde ; lève une Error explicite si le format est mauvais. */
export function importerJSON(texte: string): Recette[] {
  let data: unknown;
  try {
    data = JSON.parse(texte);
  } catch {
    throw new Error("Ce fichier n'est pas du JSON valide.");
  }
  if (!Array.isArray(data)) {
    throw new Error("Le fichier doit contenir une liste de recettes.");
  }
  const recettes = data as Recette[];
  for (const r of recettes) {
    if (typeof r !== "object" || r === null || typeof r.titre !== "string") {
      throw new Error("Une recette du fichier est incomplète (titre manquant).");
    }
  }
  return recettes;
}