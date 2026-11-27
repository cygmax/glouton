import { useMemo, useState } from "react";
import type { Recette } from "../types.ts";
import { CATEGORIES, DIFFICULTES, labelCategorie } from "../types.ts";
import { correspondRecherche } from "../lib/recherche.ts";
import { formaterDuree, formaterQuantite } from "../lib/format.ts";

export type Tri =
  | "recentes"
  | "notees"
  | "rapides"
  | "cuisinees"
  | "anciennes"
  | "alpha";

const TRIS: { value: Tri; label: string }[] = [
  { value: "recentes", label: "Modifiées récemment" },
  { value: "notees", label: "Mieux notées" },
  { value: "rapides", label: "Les plus rapides" },
  { value: "cuisinees", label: "Les plus cuisinées" },
  { value: "anciennes", label: "À refaire en premier" },
  { value: "alpha", label: "Ordre alphabétique" },
];

function dureeTotale(r: Recette): number {
  return r.duree_preparation + r.duree_cuisson + r.temps_repos;
}

function dateMs(iso: string | null): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
}

function trier(recettes: Recette[], tri: Tri): Recette[] {
  const copie = [...recettes];
  switch (tri) {
    case "recentes":
      return copie.sort((a, b) => dateMs(b.modifie_le) - dateMs(a.modifie_le));
    case "notees":
      return copie.sort((a, b) => b.note - a.note || a.titre.localeCompare(b.titre, "fr"));
    case "rapides":
      return copie.sort((a, b) => dureeTotale(a) - dureeTotale(b));
    case "cuisinees":
      return copie.sort((a, b) => b.essais - a.essais);
    case "anciennes":
      // jamais faite (0) passe en premier : c'est ce qu'on veut revoir.
      return copie.sort((a, b) => dateMs(a.derniere_fois) - dateMs(b.derniere_fois));
    case "alpha":
      return copie.sort((a, b) => a.titre.localeCompare(b.titre, "fr"));
  }
}

type Props = {
  recettes: Recette[];
  onOuvrir: (id: string) => void;
  onNouveau: () => void;
  onCuisiner: (id: string) => void;
};

export function Carnet({ recettes, onOuvrir, onNouveau, onCuisiner }: Props) {
  const [requete, setRequete] = useState("");
  const [categorie, setCategorie] = useState("");
  const [difficulte, setDifficulte] = useState("");
  const [tri, setTri] = useState<Tri>("recentes");

  const filtres = useMemo(() => {
    const list = recettes.filter((r) => {
      if (categorie && r.categorie !== categorie) return false;
      if (difficulte && r.difficulte !== difficulte) return false;
      return correspondRecherche(requete, {
        titre: r.titre,
        ingredients: r.ingredients,
        tips: r.tips,
        etapes: r.etapes,
      });
    });
    return trier(list, tri);
  }, [recettes, requete, categorie, difficulte, tri]);

  const filtresActifs = requete.trim() !== "" || categorie !== "" || difficulte !== "";
  const favoris = recettes.filter((r) => r.favori);

  return (
    <>
      <div className="barre">
        <input
          className="recherche"
          type="search"
          placeholder="Chercher une recette, un ingrédient…"
          aria-label="Rechercher une recette"
          value={requete}
          onChange={(e) => setRequete(e.target.value)}
        />
        <select
          aria-label="Filtrer par catégorie"
          value={categorie}
          onChange={(e) => setCategorie(e.target.value)}
        >
          <option value="">Toutes catégories</option>
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Filtrer par difficulté"
          value={difficulte}
          onChange={(e) => setDifficulte(e.target.value)}
        >
          <option value="">Toutes difficultés</option>
          {DIFFICULTES.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <select aria-label="Trier" value={tri} onChange={(e) => setTri(e.target.value as Tri)}>
          {TRIS.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
        <button className="bouton principal ajouter" onClick={onNouveau}>
          + Ajouter une recette
        </button>
      </div>

      {favoris.length > 0 && !filtresActifs && (
        <>
          <h2 className="section-titre">★ Les incontournables</h2>
          <div className="grille">
            {favoris.map((r) => (
              <CarteRecette
                key={r.id}
                recette={r}
                onOuvrir={onOuvrir}
                onCuisiner={onCuisiner}
              />
            ))}
          </div>
        </>
      )}

      <h2 className="section-titre">
        {filtresActifs ? "Résultats" : "Toutes les recettes"} — {filtres.length}
      </h2>

      {filtres.length === 0 ? (
        <p className="vide">
          {recettes.length === 0
            ? "Le carnet est vide : ajoute ta première recette."
            : "Aucune recette ne correspond à cette recherche."}
        </p>
      ) : (
        <div className="grille">
          {filtres.map((r) => (
            <CarteRecette key={r.id} recette={r} onOuvrir={onOuvrir} onCuisiner={onCuisiner} />
          ))}
        </div>
      )}
    </>
  );
}

function CarteRecette({
  recette,
  onOuvrir,
  onCuisiner,
}: {
  recette: Recette;
  onOuvrir: (id: string) => void;
  onCuisiner: (id: string) => void;
}) {
  const apercu = recette.ingredients
    .slice(0, 3)
    .map((i) => i.nom)
    .join(" · ");

  return (
    <div
      className="carte"
      role="button"
      tabIndex={0}
      onClick={() => onOuvrir(recette.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOuvrir(recette.id);
        }
      }}
    >
      <div className="titre">
        {recette.favori && (
          <span className="etoile" aria-label="Favori">
            ★
          </span>
        )}
        <span>{recette.titre}</span>
      </div>
      <div className="meta">
        <span className={`badge ${recette.difficulte}`}>{recette.difficulte}</span>
        <span>{labelCategorie(recette.categorie)}</span>
        <span>⏱ {formaterDuree(dureeTotale(recette))}</span>
        {recette.note > 0 && <span>★ {recette.note}/5</span>}
        {recette.essais > 0 && <span>faite {recette.essais}×</span>}
      </div>
      {apercu && <div className="apercu">{apercu}</div>}
      <div className="meta">
        <button
          className="bouton discret"
          onClick={(e) => {
            e.stopPropagation();
            onCuisiner(recette.id);
          }}
        >
          👨‍🍳 Cuisiner
        </button>
      </div>
    </div>
  );
}

/** Exporté pour les tests de la mise à l'échelle et l'affichage. */
export { formaterQuantite };