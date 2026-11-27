import { useEffect, useMemo, useState } from "react";
import type { Recette } from "./types.ts";
import { creerDepotLocalStorage } from "./storage.ts";
import type { Depot } from "./storage.ts";
import { Carnet } from "./components/Carnet.tsx";
import { FicheRecette } from "./components/FicheRecette.tsx";
import { FormulaireRecette } from "./components/FormulaireRecette.tsx";
import { ModeCuisine } from "./components/ModeCuisine.tsx";
import { ListeCourses } from "./components/ListeCourses.tsx";
import { QuoiCeSoir } from "./components/QuoiCeSoir.tsx";
import { Reglages } from "./components/Reglages.tsx";

export type Vue = "carnet" | "fiche" | "formulaire" | "cuisine" | "courses" | "soir" | "reglages";

export function App() {
  const depot: Depot = useMemo(() => creerDepotLocalStorage(), []);
  const [recettes, setRecettes] = useState<Recette[]>(() => depot.lister());
  const [vue, setVue] = useState<Vue>("carnet");
  const [idActif, setIdActif] = useState<string | null>(null);
  const [recetteEdition, setRecetteEdition] = useState<Recette | null>(null);

  function rafraichir() {
    setRecettes(depot.lister());
  }

  function ouvrirFiche(id: string) {
    setIdActif(id);
    setVue("fiche");
  }

  function lancerCuisine(id: string) {
    setIdActif(id);
    setVue("cuisine");
  }

  function nouveau() {
    setRecetteEdition(null);
    setVue("formulaire");
  }

  function editer(id: string) {
    const r = depot.obtenir(id);
    if (!r) return;
    setRecetteEdition(r);
    setVue("formulaire");
  }

  function enregistrer(recette: Recette) {
    if (recetteEdition) {
      depot.modifier(recette);
    } else {
      depot.creer(recette);
    }
    rafraichir();
    ouvrirFiche(recette.id);
  }

  function supprimer(id: string) {
    depot.supprimer(id);
    rafraichir();
    setVue("carnet");
  }

  const recetteActive = idActif ? recettes.find((r) => r.id === idActif) ?? null : null;

  // Titre d'onglet + navigation retour simple via le hash.
  useEffect(() => {
    document.title = recetteActive && vue !== "carnet" ? `${recetteActive.titre} — Glouton` : "Glouton";
  }, [recetteActive, vue]);

  return (
    <div className="app">
      <header className="entete">
        <img className="marque-logo" src="./glouton.svg" alt="" width="24" height="24" />
        <button className="marque" onClick={() => setVue("carnet")} title="Retour au carnet">
          <span className="marque-titre">Glouton</span>
        </button>
        <nav className="nav" aria-label="Navigation principale">
          <button className={vue === "carnet" ? "actif" : ""} onClick={() => setVue("carnet")}>
            Carnet
          </button>
          <button className={vue === "soir" ? "actif" : ""} onClick={() => setVue("soir")}>
            Ce soir ?
          </button>
          <button className={vue === "courses" ? "actif" : ""} onClick={() => setVue("courses")}>
            Courses
          </button>
          <button className={vue === "reglages" ? "actif" : ""} onClick={() => setVue("reglages")}>
            Réglages
          </button>
        </nav>
      </header>

      <main className="contenu">
        {vue === "carnet" && (
          <Carnet
            recettes={recettes}
            onOuvrir={ouvrirFiche}
            onNouveau={nouveau}
            onCuisiner={lancerCuisine}
          />
        )}

        {vue === "fiche" && recetteActive && (
          <FicheRecette
            recette={recetteActive}
            onRetour={() => setVue("carnet")}
            onEditer={() => editer(recetteActive.id)}
            onCuisiner={() => lancerCuisine(recetteActive.id)}
            onSupprimer={() => supprimer(recetteActive.id)}
            onMaj={(r) => {
              depot.modifier(r);
              rafraichir();
            }}
          />
        )}

        {vue === "formulaire" && (
          <FormulaireRecette
            recetteInitiale={recetteEdition}
            onEnregistrer={enregistrer}
            onAnnuler={() => (recetteEdition ? ouvrirFiche(recetteEdition.id) : setVue("carnet"))}
          />
        )}

        {vue === "cuisine" && recetteActive && (
          <ModeCuisine recette={recetteActive} onQuitter={() => ouvrirFiche(recetteActive.id)} />
        )}

        {vue === "courses" && <ListeCourses recettes={recettes} onOuvrir={ouvrirFiche} />}

        {vue === "soir" && <QuoiCeSoir recettes={recettes} onOuvrir={ouvrirFiche} />}

        {vue === "reglages" && (
          <Reglages
            recettes={recettes}
            onRemplacerTout={(liste) => {
              depot.remplacerTout(liste);
              rafraichir();
            }}
          />
        )}
      </main>

      <footer className="pied">
        Glouton — carnet de recettes personnel. Données enregistrées dans ce navigateur.
      </footer>
    </div>
  );
}