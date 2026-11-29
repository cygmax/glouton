import { useEffect, useMemo, useState } from "react";
import type { Essai, Recette } from "./types.ts";
import { CLE_JOURNAL, creerDepotLocalStorage, dupliquerRecette, ecrireTableau, lireTableau, nouvelId } from "./storage.ts";
import type { Depot } from "./storage.ts";
import { Carnet } from "./components/Carnet.tsx";
import { FicheRecette } from "./components/FicheRecette.tsx";
import { FormulaireRecette } from "./components/FormulaireRecette.tsx";
import { ModeCuisine } from "./components/ModeCuisine.tsx";
import { ListeCourses } from "./components/ListeCourses.tsx";
import { QuoiCeSoir } from "./components/QuoiCeSoir.tsx";
import { Planning } from "./components/Planning.tsx";
import { Journal } from "./components/Journal.tsx";
import { Stats } from "./components/Stats.tsx";
import { Reglages } from "./components/Reglages.tsx";
import { isoLocal } from "./lib/dates.ts";
import { fusionnerRecettes, type RapportFusion } from "./lib/fusion.ts";
import {
  ajouterSuppression,
  detecterOrigineWorker,
  ecrireConfigCloud,
  ecrireSuppressions,
  fusionnerSuppressions,
  lireConfigCloud,
  lireSuppressions,
  pousserVersCloud,
  tirerDepuisCloud,
  type ConfigCloud,
  type StatutSynchro,
} from "./lib/synchro.ts";

export type Vue =
  | "carnet"
  | "fiche"
  | "formulaire"
  | "cuisine"
  | "courses"
  | "soir"
  | "planning"
  | "journal"
  | "stats"
  | "reglages";

type Route = { vue: Vue; id: string | null };

/**
 * Découpe le hash en route : `#/recette/<id>`, `#/cuisine/<id>`, `#/modifier/<id>`,
 * `#/nouveau`, `#/courses`, `#/soir`, `#/reglages`. Vide ou inconnu → carnet.
 */
function lireHash(): Route {
  const parties = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const [page, id] = parties;
  switch (page) {
    case "recette":
      return { vue: "fiche", id: id ?? null };
    case "nouveau":
      return { vue: "formulaire", id: null };
    case "modifier":
      return { vue: "formulaire", id: id ?? null };
    case "cuisine":
      return { vue: "cuisine", id: id ?? null };
    case "courses":
      return { vue: "courses", id: null };
    case "soir":
      return { vue: "soir", id: null };
    case "planning":
      return { vue: "planning", id: null };
    case "journal":
      return { vue: "journal", id: null };
    case "stats":
      return { vue: "stats", id: null };
    case "reglages":
      return { vue: "reglages", id: null };
    default:
      return { vue: "carnet", id: null };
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
  const depot: Depot = useMemo(() => creerDepotLocalStorage(), []);
  const [recettes, setRecettes] = useState<Recette[]>(() => depot.lister());
  const [route, setRoute] = useState<Route>(() => lireHash());
  const [recetteEdition, setRecetteEdition] = useState<Recette | null>(null);
  // Synchro Cloudflare (optionnelle) : local-first, le cloud n'est qu'une
  // sauvegarde/synchro — l'app marche sans.
  const [cfgCloud, setCfgCloud] = useState<ConfigCloud | null>(() => lireConfigCloud());
  const cloudActif = cfgCloud?.actif === true;
  const [synchro, setSynchro] = useState<StatutSynchro>(() =>
    cfgCloud?.actif ? { etat: "en-cours" } : { etat: "inactif" },
  );

  const { vue, id: idActif } = route;

  // La route vient du hash : bouton retour du navigateur, liens profonds et
  // rechargement directement sur une fiche fonctionnent ainsi.
  useEffect(() => {
    function surveiller() {
      const r = lireHash();
      setRoute(r);
      setRecetteEdition(r.vue === "formulaire" && r.id ? depot.obtenir(r.id) ?? null : null);
    }
    surveiller();
    window.addEventListener("hashchange", surveiller);
    return () => window.removeEventListener("hashchange", surveiller);
  }, [depot]);

  /** Pousse le carnet + les tombstones vers le Worker si la synchro est active. */
  async function pousserMaintenant(): Promise<void> {
    if (!cfgCloud?.actif) return;
    setSynchro({ etat: "en-cours" });
    try {
      await pousserVersCloud(cfgCloud, depot.lister(), lireSuppressions());
      setSynchro({ etat: "ok", quand: new Date().toISOString() });
    } catch (e) {
      setSynchro({ etat: "erreur", message: e instanceof Error ? e.message : String(e) });
    }
  }

  /**
   * Tire le carnet depuis le serveur, applique les suppressions (tombstones),
   * fusionne le reste (ajout + mise à jour), puis repousse le résultat.
   * Renvoie un message pour l'UI.
   */
  async function tirerEtPousser(): Promise<string> {
    if (!cfgCloud?.actif) return "Synchronisation désactivée.";
    setSynchro({ etat: "en-cours" });
    try {
      const distante = await tirerDepuisCloud(cfgCloud);
      const idsSupprimes = new Set(distante.supprimes.map((s) => s.id));
      const locaux = depot.lister();
      const survivants = locaux.filter((r) => !idsSupprimes.has(r.id));
      const supprimes = fusionnerSuppressions(lireSuppressions(), distante.supprimes);
      const rapport = fusionnerRecettes(survivants, distante.recettes);
      ecrireSuppressions(supprimes);
      if (survivants.length !== locaux.length || rapport.ajoutes > 0 || rapport.misesAJour > 0) {
        depot.remplacerTout(rapport.resultat);
        setRecettes(depot.lister());
      }
      await pousserVersCloud(cfgCloud, depot.lister(), supprimes);
      setSynchro({ etat: "ok", quand: new Date().toISOString() });
      const supprimees = locaux.length - survivants.length;
      return `Synchro OK : ${rapport.ajoutes} ajoutée(s), ${rapport.misesAJour} mise(s) à jour, ${supprimees} supprimée(s) depuis le serveur — ${rapport.resultat.length} recette(s) au total.`;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setSynchro({ etat: "erreur", message });
      return `Échec de la synchro : ${message}`;
    }
  }

  function rafraichir() {
    setRecettes(depot.lister());
    void pousserMaintenant();
  }

  // Au démarrage (et à l'activation de la synchro) : tirer le cloud et fusionner.
  useEffect(() => {
    if (cloudActif) void tirerEtPousser();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudActif]);

  // Si l'app est servie par le Worker Glouton (glouton.cygma.store) et qu'aucune
  // config cloud n'existe encore, l'activer automatiquement sur cette origine :
  // les données partent alors dans D1 via l'API. Une config existante (même
  // désactivée) est toujours respectée.
  useEffect(() => {
    if (lireConfigCloud() !== null) return;
    let annule = false;
    void detecterOrigineWorker().then((cfg) => {
      if (annule || !cfg) return;
      ecrireConfigCloud(cfg);
      setCfgCloud(cfg);
    });
    return () => {
      annule = true;
    };
  }, []);

  function enregistrerConfigCloud(c: ConfigCloud) {
    ecrireConfigCloud(c);
    setCfgCloud(c);
  }

  function naviguer(h: string) {
    location.hash = h;
  }

  function enregistrer(recette: Recette) {
    if (recetteEdition) {
      depot.modifier(recette);
    } else {
      depot.creer(recette);
    }
    rafraichir();
    naviguer(`#/recette/${recette.id}`);
  }

  function supprimer(id: string) {
    depot.supprimer(id);
    // Tombstone : la suppression est propagée au cloud puis aux autres appareils.
    ecrireSuppressions(ajouterSuppression(lireSuppressions(), id));
    rafraichir();
    naviguer("#/");
  }

  /** Import en fusion : ajoute ce qui n'existe pas, ne efface rien. */
  function importerFusion(liste: Recette[]): RapportFusion {
    const rapport = fusionnerRecettes(recettes, liste);
    depot.remplacerTout(rapport.resultat);
    rafraichir();
    return rapport;
  }

  /** Duplique la recette et ouvre le formulaire sur la copie. */
  function dupliquer(r: Recette) {
    const copie = dupliquerRecette(r);
    depot.creer(copie);
    rafraichir();
    naviguer(`#/modifier/${copie.id}`);
  }

  /** « Je l'ai faite aujourd'hui » : compteur + dernière fois + entrée au journal. */
  function marquerFaite(r: Recette) {
    const maintenant = new Date();
    depot.modifier({
      ...r,
      essais: r.essais + 1,
      derniere_fois: maintenant.toISOString(),
      modifie_le: maintenant.toISOString(),
    });
    const journal = lireTableau<Essai>(CLE_JOURNAL);
    journal.push({
      id: nouvelId(),
      recette_id: r.id,
      date: isoLocal(maintenant),
      commentaire: "",
    });
    ecrireTableau(CLE_JOURNAL, journal);
    rafraichir();
  }

  const recetteActive = idActif ? recettes.find((r) => r.id === idActif) ?? null : null;

  // Garde-fou : une fiche/mode cuisine vers une recette supprimée renvoie au carnet.
  useEffect(() => {
    if ((vue === "fiche" || vue === "cuisine") && idActif && !recetteActive) {
      location.hash = "#/";
    }
  }, [vue, idActif, recetteActive]);

  // Titre d'onglet.
  useEffect(() => {
    document.title = recetteActive && vue !== "carnet" ? `${recetteActive.titre} — Glouton` : "Glouton";
  }, [recetteActive, vue]);

  return (
    <div className="app">
      <header className="entete">
        <a className="marque" href="#/" title="Retour au carnet">
          <Logo />
          <span className="marque-titre">Glouton</span>
        </a>
        <nav className="nav" aria-label="Navigation principale">
          <a className={vue === "carnet" ? "actif" : ""} href="#/">
            Carnet
          </a>
          <a className={vue === "planning" ? "actif" : ""} href="#/planning">
            Planning
          </a>
          <a className={vue === "courses" ? "actif" : ""} href="#/courses">
            Courses
          </a>
          <a className={vue === "soir" ? "actif" : ""} href="#/soir">
            Ce soir ?
          </a>
          <a className={vue === "reglages" ? "actif" : ""} href="#/reglages">
            Réglages
          </a>
        </nav>
      </header>

      <main className="contenu">
        {vue === "carnet" && <Carnet recettes={recettes} />}

        {vue === "fiche" && recetteActive && (
          <FicheRecette
            recette={recetteActive}
            onSupprimer={() => supprimer(recetteActive.id)}
            onFaite={() => marquerFaite(recetteActive)}
            onDupliquer={() => dupliquer(recetteActive)}
          />
        )}

        {vue === "formulaire" && (
          <FormulaireRecette
            recetteInitiale={recetteEdition}
            onEnregistrer={enregistrer}
            onAnnuler={() =>
              recetteEdition ? naviguer(`#/recette/${recetteEdition.id}`) : naviguer("#/")
            }
          />
        )}

        {vue === "cuisine" && recetteActive && <ModeCuisine recette={recetteActive} />}

        {vue === "courses" && <ListeCourses recettes={recettes} />}

        {vue === "soir" && <QuoiCeSoir recettes={recettes} />}

        {vue === "planning" && <Planning recettes={recettes} />}

        {vue === "journal" && <Journal recettes={recettes} />}

        {vue === "stats" && <Stats recettes={recettes} />}

        {vue === "reglages" && (
          <Reglages
            recettes={recettes}
            onImporterFusion={importerFusion}
            onRemplacerTout={(liste) => {
              depot.remplacerTout(liste);
              rafraichir();
            }}
            configCloud={cfgCloud}
            statutSynchro={synchro}
            onEnregistrerConfigCloud={enregistrerConfigCloud}
            onSynchroniser={tirerEtPousser}
          />
        )}
      </main>

      <footer className="pied">
        Glouton — carnet de recettes personnel.{" "}
        {cloudActif
          ? "Synchronisé avec ton serveur Cloudflare, avec une copie locale dans ce navigateur."
          : "Données enregistrées dans ce navigateur."}{" "}
        · <a href="#/journal">Journal</a> · <a href="#/stats">Statistiques</a>
      </footer>
    </div>
  );
}
