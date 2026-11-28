import { useState } from "react";
import type { Categorie, Difficulte, Etape, Ingredient, Recette } from "../types.ts";
import { CATEGORIES, DIFFICULTES, UNITES } from "../types.ts";
import { nouvelId, nouvelIdIngredient } from "../storage.ts";

type Props = {
  recetteInitiale: Recette | null;
  onEnregistrer: (recette: Recette) => void;
  onAnnuler: () => void;
};

type BrouillonIngredient = {
  cle: string;
  id: string;
  nom: string;
  quantite: string; // texte : "" = à volonté
  unite: string;
};

function versBrouillon(ing: Ingredient): BrouillonIngredient {
  return {
    cle: ing.id,
    id: ing.id,
    nom: ing.nom,
    quantite: ing.quantite === null ? "" : String(ing.quantite),
    unite: ing.unite,
  };
}

function brouillonVide(): BrouillonIngredient {
  const id = nouvelIdIngredient();
  return { cle: id, id, nom: "", quantite: "", unite: "" };
}

type BrouillonEtape = {
  cle: string;
  texte: string;
  /** titre du groupe ("" = pas de groupe) */
  groupe: string;
  /** minutes, en texte ("" = pas de minuteur) */
  minuteur: string;
};

export function FormulaireRecette({ recetteInitiale, onEnregistrer, onAnnuler }: Props) {
  const initiale = recetteInitiale;

  const [titre, setTitre] = useState(initiale?.titre ?? "");
  const [categorie, setCategorie] = useState<Categorie>(initiale?.categorie ?? "plat");
  const [difficulte, setDifficulte] = useState<Difficulte>(initiale?.difficulte ?? "facile");
  const [preparation, setPreparation] = useState(String(initiale?.duree_preparation ?? 0));
  const [cuisson, setCuisson] = useState(String(initiale?.duree_cuisson ?? 0));
  const [repos, setRepos] = useState(String(initiale?.temps_repos ?? 0));
  const [portions, setPortions] = useState(String(initiale?.portions ?? 4));
  const [note, setNote] = useState(String(initiale?.note ?? 0));
  const [essais, setEssais] = useState(String(initiale?.essais ?? 0));
  const [source, setSource] = useState(initiale?.source ?? "");
  const [tips, setTips] = useState(initiale?.tips ?? "");
  const [favori, setFavori] = useState(initiale?.favori ?? false);

  const [ingredients, setIngredients] = useState<BrouillonIngredient[]>(
    initiale && initiale.ingredients.length > 0
      ? initiale.ingredients.map(versBrouillon)
      : [brouillonVide()],
  );
  const [etapes, setEtapes] = useState<BrouillonEtape[]>(
    initiale && initiale.etapes.length > 0
      ? initiale.etapes.map((e) => ({
          cle: e.id || nouvelId(),
          texte: e.texte,
          groupe: e.groupe ?? "",
          minuteur: e.minuteur != null ? String(e.minuteur) : "",
        }))
      : [{ cle: nouvelId(), texte: "", groupe: "", minuteur: "" }],
  );

  const [erreur, setErreur] = useState("");

  function majIngredient(cle: string, champ: keyof BrouillonIngredient, valeur: string) {
    setIngredients((liste) =>
      liste.map((i) => (i.cle === cle ? { ...i, [champ]: valeur } : i)),
    );
  }

  function ajouterIngredient() {
    setIngredients((liste) => [...liste, brouillonVide()]);
  }

  function retirerIngredient(cle: string) {
    setIngredients((liste) => (liste.length <= 1 ? liste : liste.filter((i) => i.cle !== cle)));
  }

  function majEtape(cle: string, valeur: string) {
    setEtapes((liste) => liste.map((e) => (e.cle === cle ? { ...e, texte: valeur } : e)));
  }

  function majGroupeEtape(cle: string, valeur: string) {
    setEtapes((liste) => liste.map((e) => (e.cle === cle ? { ...e, groupe: valeur } : e)));
  }

  function majDureeEtape(cle: string, valeur: string) {
    setEtapes((liste) => liste.map((e) => (e.cle === cle ? { ...e, minuteur: valeur } : e)));
  }

  function ajouterEtape() {
    setEtapes((liste) => [
      ...liste,
      // Une nouvelle étape hérite du groupe de la précédente : pratique pour
      // remplir un groupe d'un bloc (la pâte, la farce, la mise en forme…).
      {
        cle: nouvelId(),
        texte: "",
        groupe: liste.length > 0 ? liste[liste.length - 1].groupe : "",
        minuteur: "",
      },
    ]);
  }

  function retirerEtape(cle: string) {
    setEtapes((liste) => (liste.length <= 1 ? liste : liste.filter((e) => e.cle !== cle)));
  }

  function deplacerEtape(index: number, delta: number) {
    setEtapes((liste) => {
      const cible = index + delta;
      if (cible < 0 || cible >= liste.length) return liste;
      const copie = [...liste];
      const tmp = copie[index];
      copie[index] = copie[cible];
      copie[cible] = tmp;
      return copie;
    });
  }

  function nombre(texte: string, defaut = 0): number {
    const v = Number(String(texte).replace(",", "."));
    return Number.isFinite(v) && v >= 0 ? v : defaut;
  }

  /**
   * Valide et enregistre. Appelée directement par le bouton ET par la touche
   * Entrée (événement submit du formulaire) : on ne dépend donc pas de la
   * soumission native d'un formulaire, qui est entravée dans certains
   * contextes (iframe sandboxée, `form-action 'none'`).
   */
  function soumettre() {
    if (titre.trim() === "") {
      setErreur("Un titre est nécessaire.");
      return;
    }
    const ingredientsRetenus: Ingredient[] = ingredients
      .filter((i) => i.nom.trim() !== "")
      .map((i) => {
        const q = i.quantite.trim();
        return {
          id: i.id,
          nom: i.nom.trim(),
          quantite: q === "" ? null : nombre(q, 0),
          unite: i.unite,
        };
      });
    if (ingredientsRetenus.length === 0) {
      setErreur("Il faut au moins un ingrédient.");
      return;
    }
    const etapesRetenues: Etape[] = etapes
      .filter((e) => e.texte.trim() !== "")
      .map((e) => {
        const groupe = e.groupe.trim();
        const m = nombre(e.minuteur);
        return {
          id: e.cle,
          texte: e.texte.trim(),
          groupe: groupe === "" ? null : groupe,
          minuteur: m > 0 ? Math.min(999, Math.floor(m)) : null,
        };
      });
    if (etapesRetenues.length === 0) {
      setErreur("Il faut au moins une étape.");
      return;
    }

    setErreur("");
    const maintenant = new Date().toISOString();
    const recette: Recette = {
      id: initiale?.id ?? nouvelId(),
      titre: titre.trim(),
      ingredients: ingredientsRetenus,
      etapes: etapesRetenues,
      difficulte,
      categorie,
      duree_preparation: nombre(preparation),
      duree_cuisson: nombre(cuisson),
      temps_repos: nombre(repos),
      portions: Math.max(1, nombre(portions, 1)),
      tips: tips.trim(),
      note: Math.min(5, nombre(note)),
      favori,
      source: source.trim(),
      essais: nombre(essais),
      derniere_fois: initiale?.derniere_fois ?? null,
      cree_le: initiale?.cree_le ?? maintenant,
      modifie_le: maintenant,
    };

    try {
      onEnregistrer(recette);
    } catch (e) {
      setErreur(
        "Enregistrement impossible : " + (e instanceof Error ? e.message : String(e)),
      );
    }
  }

  return (
    <form
      className="formulaire"
      onSubmit={(e) => {
        e.preventDefault();
        soumettre();
      }}
    >
      <h1>{initiale ? "Modifier la recette" : "Nouvelle recette"}</h1>

      {erreur !== "" && (
        <p className="erreur" role="alert">
          {erreur}
        </p>
      )}

      <div className="champ">
        <label htmlFor="f-titre">Titre *</label>
        <input
          id="f-titre"
          type="text"
          value={titre}
          placeholder="ex : Tarte au citron meringuée"
          onChange={(e) => setTitre(e.target.value)}
        />
      </div>

      <div className="ligne">
        <div className="champ">
          <label htmlFor="f-categorie">Catégorie</label>
          <select
            id="f-categorie"
            value={categorie}
            onChange={(e) => setCategorie(e.target.value as Categorie)}
          >
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <div className="champ">
          <label htmlFor="f-difficulte">Difficulté *</label>
          <select
            id="f-difficulte"
            value={difficulte}
            onChange={(e) => setDifficulte(e.target.value as Difficulte)}
          >
            {DIFFICULTES.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="ligne">
        <div className="champ">
          <label htmlFor="f-prepa">Préparation (min)</label>
          <input
            id="f-prepa"
            type="number"
            min={0}
            value={preparation}
            onChange={(e) => setPreparation(e.target.value)}
          />
        </div>
        <div className="champ">
          <label htmlFor="f-cuisson">Cuisson (min)</label>
          <input
            id="f-cuisson"
            type="number"
            min={0}
            value={cuisson}
            onChange={(e) => setCuisson(e.target.value)}
          />
        </div>
        <div className="champ">
          <label htmlFor="f-repos">Repos (min)</label>
          <input
            id="f-repos"
            type="number"
            min={0}
            value={repos}
            onChange={(e) => setRepos(e.target.value)}
          />
        </div>
      </div>

      <div className="ligne">
        <div className="champ">
          <label htmlFor="f-portions">Portions</label>
          <input
            id="f-portions"
            type="number"
            min={1}
            max={100}
            value={portions}
            onChange={(e) => setPortions(e.target.value)}
          />
        </div>
        <div className="champ">
          <label htmlFor="f-note">Note / 5</label>
          <input
            id="f-note"
            type="number"
            min={0}
            max={5}
            step={1}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        <div className="champ">
          <label htmlFor="f-essais">Déjà faite (fois)</label>
          <input
            id="f-essais"
            type="number"
            min={0}
            value={essais}
            onChange={(e) => setEssais(e.target.value)}
          />
        </div>
      </div>

      <div className="champ">
        <label>Ingrédients * — laisse la quantité vide pour « à volonté »</label>
        {ingredients.map((ing) => (
          <div className="ing-ligne" key={ing.cle}>
            <input
              className="ing-nom"
              type="text"
              value={ing.nom}
              placeholder="farine T55"
              aria-label="Nom de l'ingrédient"
              onChange={(e) => majIngredient(ing.cle, "nom", e.target.value)}
            />
            <input
              className="ing-qte"
              type="number"
              min={0}
              step="any"
              value={ing.quantite}
              placeholder="200"
              aria-label="Quantité"
              onChange={(e) => majIngredient(ing.cle, "quantite", e.target.value)}
            />
            <select
              className="ing-unite"
              value={ing.unite}
              aria-label="Unité"
              onChange={(e) => majIngredient(ing.cle, "unite", e.target.value)}
            >
              {UNITES.map((u) => (
                <option key={u} value={u}>
                  {u === "" ? "pièce" : u}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="bouton-mini"
              aria-label="Supprimer cet ingrédient"
              title="Supprimer"
              disabled={ingredients.length <= 1}
              onClick={() => retirerIngredient(ing.cle)}
            >
              ✕
            </button>
          </div>
        ))}
        <button type="button" className="bouton" onClick={ajouterIngredient}>
          + Ajouter un ingrédient
        </button>
      </div>

      <div className="champ">
        <label>Étapes * — dans l'ordre (le groupe range les étapes consécutives sous un même titre)</label>
        {etapes.map((etape, i) => (
          <div className="etape-ligne" key={etape.cle}>
            <span className="etape-num">{i + 1}.</span>
            <div className="etape-corps">
              <div className="etape-haut">
                <input
                  className="etape-groupe"
                  type="text"
                  value={etape.groupe}
                  placeholder="Groupe (ex : la pâte) — vide = sans groupe"
                  aria-label={`Groupe de l'étape ${i + 1}`}
                  onChange={(e) => majGroupeEtape(etape.cle, e.target.value)}
                />
                <input
                  className="etape-min"
                  type="number"
                  min={0}
                  max={999}
                  value={etape.minuteur}
                  placeholder="min"
                  title="Minuteur de cette étape (minutes)"
                  aria-label={`Minuteur de l'étape ${i + 1} en minutes`}
                  onChange={(e) => majDureeEtape(etape.cle, e.target.value)}
                />
                <span className="etape-boutons">
                  <button
                    type="button"
                    className="bouton-mini"
                    aria-label={`Monter l'étape ${i + 1}`}
                    title="Monter"
                    disabled={i === 0}
                    onClick={() => deplacerEtape(i, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="bouton-mini"
                    aria-label={`Descendre l'étape ${i + 1}`}
                    title="Descendre"
                    disabled={i === etapes.length - 1}
                    onClick={() => deplacerEtape(i, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="bouton-mini"
                    aria-label={`Supprimer l'étape ${i + 1}`}
                    title="Supprimer"
                    disabled={etapes.length <= 1}
                    onClick={() => retirerEtape(etape.cle)}
                  >
                    ✕
                  </button>
                </span>
              </div>
              <textarea
                value={etape.texte}
                placeholder="Préchauffer le four à 180 °C."
                aria-label={`Étape ${i + 1}`}
                onChange={(e) => majEtape(etape.cle, e.target.value)}
              />
            </div>
          </div>
        ))}
        <button type="button" className="bouton" onClick={ajouterEtape}>
          + Ajouter une étape
        </button>
      </div>

      <div className="champ">
        <label htmlFor="f-tips">Astuces</label>
        <textarea
          id="f-tips"
          value={tips}
          placeholder="Ce qui fait la différence la prochaine fois…"
          onChange={(e) => setTips(e.target.value)}
        />
      </div>

      <div className="champ">
        <label htmlFor="f-source">Source</label>
        <input
          id="f-source"
          type="text"
          value={source}
          placeholder="mamie, un livre, un site…"
          onChange={(e) => setSource(e.target.value)}
        />
      </div>

      <label className="case">
        <input type="checkbox" checked={favori} onChange={(e) => setFavori(e.target.checked)} />
        Favori (mis en avant en haut du carnet)
      </label>

      <div className="form-actions">
        <button type="button" className="bouton" onClick={onAnnuler}>
          Annuler
        </button>
        {/* type="button" : c'est `onClick` qui enregistre, pas la soumission native
            du formulaire (voir le commentaire de `soumettre`). La touche Entrée
            reste gérée par `onSubmit`. */}
        <button type="button" className="bouton principal" onClick={soumettre}>
          {initiale ? "Enregistrer" : "Ajouter au carnet"}
        </button>
      </div>
    </form>
  );
}