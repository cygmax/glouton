import type { Categorie, Difficulte, Etape, Ingredient, Recette } from "./types.ts";
import { CATEGORIES, DIFFICULTES } from "./types.ts";
import { recettesDemo } from "./data/demo.ts";

const CLE = "glouton.recettes.v2";
/** Ancienne clé (avant les étapes groupées) : lue une fois, migrée, posée en v2. */
const CLE_ANCIENNE = "glouton.recettes.v1";

/** Clés localStorage des modules UI (courses, planning, journal). */
export const CLE_CHOISIES = "glouton.courses.choisies.v1";
export const CLE_COCHES = "glouton.courses.coches.v1";
export const CLE_PLANNING = "glouton.planning.v1";
export const CLE_JOURNAL = "glouton.journal.v1";

/** Lit un tableau JSON stocké ; tableau vide si absent ou illisible. */
export function lireTableau<T>(cle: string): T[] {
  try {
    const brut = localStorage.getItem(cle);
    if (!brut) return [];
    const data = JSON.parse(brut);
    return Array.isArray(data) ? (data as T[]) : [];
  } catch {
    return [];
  }
}

/** Écrit un tableau JSON ; ne fait rien si le stockage est plein/refusé. */
export function ecrireTableau<T>(cle: string, valeurs: T[]): void {
  try {
    localStorage.setItem(cle, JSON.stringify(valeurs));
  } catch {
    // quota plein : l'état reste utilisable, il ne survivra juste pas au rechargement
  }
}

/** Lit un ensemble de chaînes stocké (Set JSON). */
export function lireEnsemble(cle: string): Set<string> {
  return new Set(lireTableau<string>(cle));
}

/** Écrit un ensemble de chaînes. */
export function ecrireEnsemble(cle: string, valeurs: Set<string>): void {
  ecrireTableau(cle, [...valeurs]);
}

/** Interface de stockage : locale aujourd'hui, remplaçable plus tard. */
export interface Depot {
  lister(): Recette[];
  obtenir(id: string): Recette | undefined;
  creer(recette: Recette): Recette;
  modifier(recette: Recette): Recette;
  supprimer(id: string): void;
  remplacerTout(recettes: Recette[]): void;
}

/**
 * Identifiant d'une nouvelle recette. `crypto.randomUUID` n'existe que dans un
 * contexte sécurisé (https ou localhost) : on prévoit le repli, sinon l'app se
 * tait au moment d'enregistrer.
 */
export function nouvelId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `r-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

export function nouvelIdIngredient(): string {
  return `i-${Math.floor(Math.random() * 1e9).toString(36)}`;
}

/** Ancien format de recette : `etapes` en chaînes + `durees_etapes` parallèle. */
type RecetteAncienne = Omit<Recette, "etapes"> & {
  etapes: unknown;
  durees_etapes?: (number | null)[];
};

/** Convertit une recette de l'ancien format (étapes en texte brut) vers `Etape[]`. */
function migrerRecette(r: RecetteAncienne): Recette {
  if (!Array.isArray(r.etapes) || !r.etapes.every((e) => typeof e === "string")) {
    return r as unknown as Recette;
  }
  const durees = Array.isArray(r.durees_etapes) ? r.durees_etapes : [];
  const etapes: Etape[] = (r.etapes as string[]).map((texte, i) => {
    const d = durees[i];
    return {
      id: nouvelId(),
      texte,
      groupe: null,
      minuteur: typeof d === "number" && d > 0 ? d : null,
    };
  });
  const copie: Record<string, unknown> = { ...r };
  delete copie.etapes;
  delete copie.durees_etapes;
  return { ...(copie as unknown as Omit<Recette, "etapes">), etapes };
}

/**
 * Lit le JSON stocké en distinguant trois cas : « absent » (premier lancement),
 * « corrompu » (clé présente mais illisible) et « ok ». Ne jamais confondre
 * absent et corrompu : une valeur corrompue ne doit pas être écrasée.
 * L'ancienne clé v1 est lue en repli et migrée.
 */
function lireBrut(): {
  statut: "absent" | "corrompu" | "ok";
  recettes: Recette[];
  depuisAncienne: boolean;
} {
  let brut = localStorage.getItem(CLE);
  let depuisAncienne = false;
  if (brut === null) {
    brut = localStorage.getItem(CLE_ANCIENNE);
    depuisAncienne = brut !== null;
  }
  if (brut === null) return { statut: "absent", recettes: [], depuisAncienne: false };
  try {
    const data = JSON.parse(brut);
    if (Array.isArray(data)) {
      return {
        statut: "ok",
        recettes: (data as RecetteAncienne[]).map(migrerRecette),
        depuisAncienne,
      };
    }
  } catch {
    // JSON illisible
  }
  return { statut: "corrompu", recettes: [], depuisAncienne: false };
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
    if (lu.statut === "absent") {
      // Premier lancement : semer les recettes de démo.
      cache = recettesDemo.map((r) => ({ ...r }));
      ecrire(cache);
    } else if (lu.statut === "corrompu") {
      // On n'écrase jamais une valeur illisible (elle reste récupérable à la
      // main dans le localStorage) : le carnet apparaît vide, et l'import JSON
      // permet de restaurer une sauvegarde.
      cache = [];
    } else {
      // Liste valide, même vide : un carnet volontairement vidé reste vide.
      cache = lu.recettes;
      if (lu.depuisAncienne) ecrire(cache); // pose la clé v2 migrée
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

/**
 * Copie d'une recette (« enregistrer comme variante ») : nouvel id, titre
 * suffixé « (copie) », compteurs remis à zéro, dates à maintenant.
 */
export function dupliquerRecette(r: Recette, maintenant: Date = new Date()): Recette {
  const iso = maintenant.toISOString();
  return {
    ...r,
    id: nouvelId(),
    titre: `${r.titre} (copie)`,
    essais: 0,
    derniere_fois: null,
    cree_le: iso,
    modifie_le: iso,
  };
}

/** Taille max d'un fichier d'import : au-delà, on refuse (évite de bloquer le navigateur). */
const TAILLE_MAX_IMPORT = 5_000_000; // 5 Mo

/**
 * Sérialise tout le carnet en JSON lisible (sauvegarde), avec une enveloppe de
 * version pour préparer les futures migrations de schéma.
 */
export function exporterJSON(recettes: Recette[]): string {
  return JSON.stringify(
    { version: 2, exporte_le: new Date().toISOString(), recettes },
    null,
    2,
  );
}

function estNombre(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/**
 * Valide une recette importée et complète les champs optionnels manquants.
 * Lève une Error explicite (avec le numéro de recette) si un champ requis est
 * cassé — jamais d'import partiel silencieux.
 */
function validerRecette(r: unknown, i: number): Recette {
  const p = `Recette n°${i + 1}`;
  if (typeof r !== "object" || r === null) throw new Error(`${p} : objet attendu.`);
  const o = r as Record<string, unknown>;
  if (typeof o.titre !== "string" || o.titre.trim() === "") {
    throw new Error(`${p} : titre manquant.`);
  }
  if (!Array.isArray(o.ingredients)) {
    throw new Error(`${p} : liste d'ingrédients manquante.`);
  }
  const ingredients: Ingredient[] = o.ingredients.map((ing, j) => {
    if (
      typeof ing !== "object" ||
      ing === null ||
      typeof (ing as Record<string, unknown>).nom !== "string" ||
      (ing as Record<string, unknown>).nom === ""
    ) {
      throw new Error(`${p}, ingrédient n°${j + 1} : nom manquant.`);
    }
    const g = ing as Record<string, unknown>;
    return {
      id: typeof g.id === "string" && g.id !== "" ? g.id : nouvelIdIngredient(),
      nom: (g.nom as string).trim(),
      quantite: g.quantite === null ? null : estNombre(g.quantite) ? g.quantite : null,
      unite: typeof g.unite === "string" ? g.unite : "",
    };
  });
  if (ingredients.length === 0) throw new Error(`${p} : au moins un ingrédient est requis.`);
  // Étapes : accepte le format v2 (Etape[]) et l'ancien v1 (string[] + durees_etapes).
  const brutes = o.etapes;
  let etapes: Etape[];
  if (Array.isArray(brutes) && brutes.every((e) => typeof e === "string")) {
    const durees = Array.isArray(o.durees_etapes) ? o.durees_etapes : [];
    etapes = (brutes as string[]).map((texte, i) => {
      const d = durees[i];
      return {
        id: nouvelId(),
        texte: texte.trim(),
        groupe: null,
        minuteur: typeof d === "number" && d > 0 ? Math.floor(d) : null,
      };
    });
  } else if (
    Array.isArray(brutes) &&
    brutes.every((e) => typeof e === "object" && e !== null && typeof (e as Etape).texte === "string")
  ) {
    etapes = brutes.map((e) => {
      const g = e as Record<string, unknown>;
      const min = g.minuteur;
      return {
        id: typeof g.id === "string" && g.id !== "" ? g.id : nouvelId(),
        texte: (g.texte as string).trim(),
        groupe: typeof g.groupe === "string" && g.groupe.trim() !== "" ? g.groupe.trim() : null,
        minuteur: typeof min === "number" && min > 0 ? Math.floor(min) : null,
      };
    });
  } else {
    throw new Error(`${p} : liste d'étapes manquante.`);
  }
  etapes = etapes.filter((e) => e.texte !== "");
  if (etapes.length === 0) throw new Error(`${p} : au moins une étape est requise.`);
  if (typeof o.categorie !== "string" || !CATEGORIES.some((c) => c.value === o.categorie)) {
    throw new Error(`${p} : catégorie inconnue.`);
  }
  if (typeof o.difficulte !== "string" || !(DIFFICULTES as string[]).includes(o.difficulte)) {
    throw new Error(`${p} : difficulté inconnue.`);
  }
  const duree = (v: unknown) => (estNombre(v) && v >= 0 ? v : 0);
  const maintenant = new Date().toISOString();
  return {
    id: typeof o.id === "string" && o.id !== "" ? o.id : nouvelId(),
    titre: o.titre.trim(),
    ingredients,
    etapes,
    categorie: o.categorie as Categorie,
    difficulte: o.difficulte as Difficulte,
    duree_preparation: duree(o.duree_preparation),
    duree_cuisson: duree(o.duree_cuisson),
    temps_repos: duree(o.temps_repos),
    portions: estNombre(o.portions) && o.portions > 0 ? Math.floor(o.portions) : 4,
    tips: typeof o.tips === "string" ? o.tips : "",
    note: estNombre(o.note) ? Math.max(0, Math.min(5, o.note)) : 0,
    favori: o.favori === true,
    source: typeof o.source === "string" ? o.source : "",
    essais: duree(o.essais),
    derniere_fois: typeof o.derniere_fois === "string" ? o.derniere_fois : null,
    cree_le: typeof o.cree_le === "string" ? o.cree_le : maintenant,
    modifie_le: typeof o.modifie_le === "string" ? o.modifie_le : maintenant,
  };
}

/**
 * Parse un JSON de sauvegarde. Accepte l'enveloppe versionnée
 * `{ version: 1, recettes: [...] }` et, pour la rétrocompatibilité, l'ancien
 * format (tableau nu de recettes). Lève une Error explicite si le format est
 * mauvais.
 */
export function importerJSON(texte: string): Recette[] {
  if (texte.length > TAILLE_MAX_IMPORT) {
    throw new Error("Fichier trop volumineux (5 Mo max).");
  }
  let data: unknown;
  try {
    data = JSON.parse(texte);
  } catch {
    throw new Error("Ce fichier n'est pas du JSON valide.");
  }
  let liste: unknown;
  if (Array.isArray(data)) {
    liste = data; // ancien format
  } else if (
    typeof data === "object" &&
    data !== null &&
    Array.isArray((data as { recettes?: unknown }).recettes)
  ) {
    const version = (data as { version?: unknown }).version;
    // v1 = étapes en texte brut, v2 = étapes groupées (Etape[]).
    if (version !== undefined && version !== 1 && version !== 2) {
      throw new Error(`Version de sauvegarde inconnue (${String(version)}).`);
    }
    liste = (data as { recettes: unknown[] }).recettes;
  } else {
    throw new Error("Le fichier doit contenir une liste de recettes ou une sauvegarde Glouton.");
  }
  return (liste as unknown[]).map((r, i) => validerRecette(r, i));
}