import { useEffect, useMemo, useState } from "react";
import type { JournalEntry, Recipe } from "./types.ts";
import { KEY_JOURNAL, createLocalStorageStore, duplicateRecipe, writeArray, readArray, newId } from "./storage.ts";
import type { Store } from "./storage.ts";
import { RecipeBook } from "./components/RecipeBook.tsx";
import { RecipeDetail } from "./components/RecipeDetail.tsx";
import { RecipeForm } from "./components/RecipeForm.tsx";
import { ShareView } from "./components/ShareView.tsx";
import { CookingMode } from "./components/CookingMode.tsx";
import { ShoppingList } from "./components/ShoppingList.tsx";
import { WhatTonight } from "./components/WhatTonight.tsx";
import { Planning } from "./components/Planning.tsx";
import { Journal } from "./components/Journal.tsx";
import { Stats } from "./components/Stats.tsx";
import { Settings } from "./components/Settings.tsx";
import { toLocalISO } from "./lib/dates.ts";
import { accessToken } from "./keycloak.ts";
import { isLocalContext } from "./lib/context.ts";
import { mergeRecipes, mergeWithRemote, type MergeReport } from "./lib/merge.ts";
import {
  addTombstone,
  detectWorkerOrigin,
  writeCloudConfig,
  writeTombstones,
  readCloudConfig,
  readTombstones,
  pushToCloud,
  pullFromCloud,
  type CloudConfig,
  type SyncStatus,
} from "./lib/sync.ts";

export type View =
  | "book"
  | "recipe"
  | "form"
  | "cooking"
  | "share"
  | "shopping"
  | "tonight"
  | "planning"
  | "journal"
  | "stats"
  | "settings";

type Route = { view: View; id: string | null };

/**
 * Découpe le hash en route : `#/recipe/<id>`, `#/cooking/<id>`, `#/edit/<id>`,
 * `#/new`, `#/s/<payload>` (QR partagé), `#/shopping`, `#/tonight`, `#/settings`.
 * Vide ou inconnu → carnet. Le payload base64url ne contient pas de « / ».
 */
function lireHash(): Route {
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const [page, id] = parts;
  switch (page) {
    case "recipe":
      return { view: "recipe", id: id ?? null };
    case "s":
      return { view: "share", id: id ?? null };
    case "new":
      return { view: "form", id: null };
    case "edit":
      return { view: "form", id: id ?? null };
    case "cooking":
      return { view: "cooking", id: id ?? null };
    case "shopping":
      return { view: "shopping", id: null };
    case "tonight":
      return { view: "tonight", id: null };
    case "planning":
      return { view: "planning", id: null };
    case "journal":
      return { view: "journal", id: null };
    case "stats":
      return { view: "stats", id: null };
    case "settings":
      return { view: "settings", id: null };
    default:
      return { view: "book", id: null };
  }
}

/** Petit logo inline : aucune requête externe, fonctionne aussi dans le fichier unique. */
function Logo() {
  return (
    <svg className="marque-logo" viewBox="0 0 64 64" width="24" height="24" aria-hidden="true">
      <circle cx="32" cy="32" r="29.5" fill="#a86a2a" />
      <circle cx="32" cy="32" r="22.5" fill="#f7f1e7" />
      <path
        d="M11.5 32c0-4.1 3.6-7.2 8.2-7.2h24.6c4.6 0 8.2 3.1 8.2 7.2s-3.6 7.2-8.2 7.2H19.7c-4.6 0-8.2-3.1-8.2-7.2z"
        fill="#2b2118"
      />
      <circle cx="23.8" cy="32" r="3.8" fill="#fffdf8" />
      <circle cx="40.2" cy="32" r="3.8" fill="#fffdf8" />
      <circle cx="24.7" cy="32.6" r="1.85" fill="#2b2118" />
      <circle cx="39.3" cy="32.6" r="1.85" fill="#2b2118" />
    </svg>
  );
}

export function App() {
  const depot: Store = useMemo(() => createLocalStorageStore(), []);
  const [recipes, setRecipes] = useState<Recipe[]>(() => depot.list());
  const [route, setRoute] = useState<Route>(() => lireHash());
  const [editingRecipe, setEditingRecipe] = useState<Recipe | null>(null);
  /** Brouillon venant d'un QR partagé (`#/s/…`) : pré-remplit le formulaire « + ». */
  const [shareDraft, setShareDraft] = useState<Recipe | null>(null);
  // Synchro Cloudflare (optionnelle) : local-first, le cloud n'est qu'une
  // sauvegarde/synchro — l'app marche sans.
  const [cloudConfig, setCloudConfig] = useState<CloudConfig | null>(() => readCloudConfig());
  const cloudActive = cloudConfig?.active === true;
  const [sync, setSync] = useState<SyncStatus>(() =>
    cloudConfig?.active ? { status: "syncing" } : { status: "idle" },
  );

  const { view, id: activeId } = route;

  // La route vient du hash : bouton retour du navigateur, liens profonds et
  // rechargement directement sur une fiche fonctionnent ainsi.
  useEffect(() => {
    function watchHash() {
      const r = lireHash();
      setRoute(r);
      setEditingRecipe(r.view === "form" && r.id ? depot.get(r.id) ?? null : null);
      // Hors du formulaire, un éventuel brouillon de partage est oublié.
      if (r.view !== "form" && r.view !== "share") setShareDraft(null);
    }
    watchHash();
    window.addEventListener("hashchange", watchHash);
    return () => window.removeEventListener("hashchange", watchHash);
  }, [depot]);

  /** Pousse le carnet + les tombstones vers le Worker si la synchro est active. */
  async function pushNow(): Promise<void> {
    if (!cloudConfig?.active) return;
    setSync({ status: "syncing" });
    try {
      await pushToCloud(cloudConfig, depot.list(), readTombstones(), accessToken());
      setSync({ status: "ok", when: new Date().toISOString() });
    } catch (e) {
      setSync({ status: "error", message: e instanceof Error ? e.message : String(e) });
    }
  }

  /**
   * Tire le carnet depuis le serveur, applique les suppressions (tombstones des
   * deux côtés — une recette supprimée ne doit jamais être ressuscitée), fusionne
   * le reste (ajout + mise à jour), puis repousse le résultat.
   * Renvoie un message pour l'UI.
   */
  async function pullAndPush(): Promise<string> {
    if (!cloudConfig?.active) return "Synchronisation désactivée.";
    setSync({ status: "syncing" });
    try {
      const remote = await pullFromCloud(cloudConfig, accessToken());
      const merged = mergeWithRemote(depot.list(), remote.recipes, remote.tombstones, readTombstones());
      writeTombstones(merged.tombstones);
      if (merged.deletedLocal > 0 || merged.added > 0 || merged.updated > 0) {
        depot.replaceAll(merged.result);
        setRecipes(depot.list());
      }
      await pushToCloud(cloudConfig, depot.list(), merged.tombstones, accessToken());
      setSync({ status: "ok", when: new Date().toISOString() });
      return `Synchro OK : ${merged.added} ajoutée(s), ${merged.updated} mise(s) à jour, ${merged.deletedLocal} supprimée(s) depuis le serveur — ${merged.result.length} recette(s) au total.`;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setSync({ status: "error", message });
      return `Échec de la synchro : ${message}`;
    }
  }

  function refresh() {
    setRecipes(depot.list());
    void pushNow();
  }

  // Au démarrage (et à l'activation de la synchro) : tirer le cloud et fusionner.
  useEffect(() => {
    if (cloudActive) void pullAndPush();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudActive]);

  // Si l'app est servie par le Worker Glouton (glouton.cygma.store) et qu'aucune
  // config cloud n'existe encore, l'activer automatiquement sur cette origine :
  // les données partent alors dans D1 via l'API. Une config existante (même
  // désactivée) est toujours respectée.
  useEffect(() => {
    if (readCloudConfig() !== null) return;
    // En hébergé sans session Keycloak (visiteur arrivé par un QR partagé,
    // route #/s/ publique) il n'y a pas de token : la synchro ne peut pas
    // fonctionner, on ne l'active donc pas automatiquement.
    if (!isLocalContext() && !accessToken()) return;
    let cancelled = false;
    void detectWorkerOrigin().then((cfg) => {
      if (cancelled || !cfg) return;
      writeCloudConfig(cfg);
      setCloudConfig(cfg);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function saveCloudConfig(c: CloudConfig) {
    writeCloudConfig(c);
    setCloudConfig(c);
  }

  function navigate(h: string) {
    location.hash = h;
  }

  function save(recipe: Recipe) {
    if (editingRecipe) {
      depot.update(recipe);
    } else {
      depot.create(recipe);
    }
    setShareDraft(null);
    refresh();
    navigate(`#/recipe/${recipe.id}`);
  }

  function remove(id: string) {
    depot.remove(id);
    // Tombstone : la suppression est propagée au cloud puis aux autres appareils.
    writeTombstones(addTombstone(readTombstones(), id));
    refresh();
    navigate("#/");
  }

  /** Import en fusion : ajoute ce qui n'existe pas, ne efface rien. */
  function importMerge(list: Recipe[]): MergeReport {
    const report = mergeRecipes(recipes, list);
    depot.replaceAll(report.result);
    refresh();
    return report;
  }

  /** Duplique la recette et ouvre le formulaire sur la copie. */
  function duplicate(r: Recipe) {
    const copy = duplicateRecipe(r);
    depot.create(copy);
    refresh();
    navigate(`#/edit/${copy.id}`);
  }

  /** « Je l'ai faite aujourd'hui » : compteur + dernière fois + entrée au journal. */
  function markCooked(r: Recipe) {
    const now = new Date();
    depot.update({
      ...r,
      times_made: r.times_made + 1,
      last_made_at: now.toISOString(),
      updated_at: now.toISOString(),
    });
    const journal = readArray<JournalEntry>(KEY_JOURNAL);
    journal.push({
      id: newId(),
      recipe_id: r.id,
      date: toLocalISO(now),
      comment: "",
    });
    writeArray(KEY_JOURNAL, journal);
    refresh();
  }

  const activeRecipe = activeId ? recipes.find((r) => r.id === activeId) ?? null : null;

  // Garde-fou : une fiche/mode cuisine vers une recette supprimée renvoie au carnet.
  useEffect(() => {
    if ((view === "recipe" || view === "cooking") && activeId && !activeRecipe) {
      location.hash = "#/";
    }
    // Un lien de partage sans payload renvoie au carnet.
    if (view === "share" && !activeId) {
      location.hash = "#/";
    }
  }, [view, activeId, activeRecipe]);

  // Titre d'onglet.
  useEffect(() => {
    document.title = activeRecipe && view !== "book" ? `${activeRecipe.title} — Glouton` : "Glouton";
  }, [activeRecipe, view]);

  return (
    <div className="app">
      <header className="entete">
        <a className="marque" href="#/" title="Retour au carnet">
          <Logo />
          <span className="marque-titre">Glouton</span>
        </a>
        <nav className="nav" aria-label="Navigation principale">
          <a className={view === "book" ? "actif" : ""} href="#/">
            Carnet
          </a>
          <a className={view === "planning" ? "actif" : ""} href="#/planning">
            Planning
          </a>
          <a className={view === "shopping" ? "actif" : ""} href="#/shopping">
            Courses
          </a>
          <a className={view === "tonight" ? "actif" : ""} href="#/tonight">
            Ce soir ?
          </a>
          <a className={view === "settings" ? "actif" : ""} href="#/settings">
            Réglages
          </a>
        </nav>
      </header>

      <main className="contenu">
        {view === "book" && <RecipeBook recipes={recipes} />}

        {view === "recipe" && activeRecipe && (
          <RecipeDetail
            recipe={activeRecipe}
            onDelete={() => remove(activeRecipe.id)}
            onCooked={() => markCooked(activeRecipe)}
            onDuplicate={() => duplicate(activeRecipe)}
          />
        )}

        {view === "form" && (
          <RecipeForm
            initialRecipe={editingRecipe ?? shareDraft}
            onSave={save}
            onCancel={() =>
              editingRecipe ? navigate(`#/recipe/${editingRecipe.id}`) : navigate("#/")
            }
          />
        )}

        {view === "share" && activeId && (
          <ShareView
            payload={activeId}
            onAdd={(r) => {
              // « Comme si on avait tapé + » : le formulaire s'ouvre pré-rempli
              // avec la recette reçue, en attente de confirmation.
              setShareDraft(r);
              navigate("#/new");
            }}
            onIgnore={() => navigate("#/")}
          />
        )}

        {view === "cooking" && activeRecipe && <CookingMode recipe={activeRecipe} />}

        {view === "shopping" && <ShoppingList recipes={recipes} />}

        {view === "tonight" && <WhatTonight recipes={recipes} />}

        {view === "planning" && <Planning recipes={recipes} />}

        {view === "journal" && <Journal recipes={recipes} />}

        {view === "stats" && <Stats recipes={recipes} />}

        {view === "settings" && (
          <Settings
            recipes={recipes}
            onImportMerge={importMerge}
            onReplaceAll={(list) => {
              depot.replaceAll(list);
              refresh();
            }}
            cloudConfig={cloudConfig}
            syncStatus={sync}
            onSaveCloudConfig={saveCloudConfig}
            onSync={pullAndPush}
          />
        )}
      </main>

      <footer className="pied">
        Glouton — carnet de recettes personnel.{" "}
        {cloudActive
          ? "Synchronisé avec ton serveur Cloudflare, avec une copie locale dans ce navigateur."
          : "Données enregistrées dans ce navigateur."}{" "}
        · <a href="#/journal">Journal</a> · <a href="#/stats">Statistiques</a>
      </footer>
    </div>
  );
}
