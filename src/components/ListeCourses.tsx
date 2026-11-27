import { useEffect, useMemo, useState } from "react";
import type { Ingredient, Recette } from "../types.ts";
import { agregerCourses } from "../lib/courses.ts";

const CLE_COCHES = "glouton.courses.coches.v1";
const CLE_CHOISIES = "glouton.courses.choisies.v1";

function lireEnsemble(cle: string): Set<string> {
  try {
    const brut = localStorage.getItem(cle);
    if (!brut) return new Set();
    const data = JSON.parse(brut);
    return Array.isArray(data) ? new Set(data as string[]) : new Set();
  } catch {
    return new Set();
  }
}

function ecrireEnsemble(cle: string, valeurs: Set<string>): void {
  try {
    localStorage.setItem(cle, JSON.stringify([...valeurs]));
  } catch {
    // quota plein : la liste reste utilisable, elle ne survivra juste pas au rechargement
  }
}

type Props = {
  recettes: Recette[];
  onOuvrir: (id: string) => void;
};

export function ListeCourses({ recettes, onOuvrir }: Props) {
  const [choisies, setChoisies] = useState<Set<string>>(() => lireEnsemble(CLE_CHOISIES));
  const [coches, setCoches] = useState<Set<string>>(() => lireEnsemble(CLE_COCHES));
  const [retour, setRetour] = useState("");

  useEffect(() => ecrireEnsemble(CLE_CHOISIES, choisies), [choisies]);
  useEffect(() => ecrireEnsemble(CLE_COCHES, coches), [coches]);

  const lignes = useMemo(() => {
    const ingredients: Ingredient[] = [];
    for (const r of recettes) {
      if (!choisies.has(r.id)) continue;
      ingredients.push(...r.ingredients);
    }
    return agregerCourses(ingredients).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  }, [recettes, choisies]);

  function basculer(ensemble: Set<string>, id: string): Set<string> {
    const copie = new Set(ensemble);
    if (copie.has(id)) copie.delete(id);
    else copie.add(id);
    return copie;
  }

  async function copier() {
    const texte = lignes
      .filter((l) => !coches.has(l.cle))
      .map((l) => `- ${l.nom} : ${l.libelleQuantite}`)
      .join("\n");
    if (texte === "") {
      setRetour("Rien à copier : la liste est vide ou tout est déjà coché.");
      return;
    }
    try {
      await navigator.clipboard.writeText(texte);
      setRetour("Liste copiée dans le presse-papier.");
    } catch {
      setRetour("Copie refusée par le navigateur. Sélectionne le texte à la main.");
    }
  }

  return (
    <>
      <h1>Liste de courses</h1>
      <p className="vide" style={{ marginBottom: 16 }}>
        Coche les recettes à cuisiner : les ingrédients s'additionnent, les doublons
        sont regroupés.
      </p>

      <h2 className="section-titre">Recettes à cuisiner — {choisies.size} choisie(s)</h2>
      <div className="courses-choix">
        {recettes.map((r) => (
          <label className="case" key={r.id}>
            <input
              type="checkbox"
              checked={choisies.has(r.id)}
              onChange={() => setChoisies((s) => basculer(s, r.id))}
            />
            <span>{r.titre}</span>
            <button
              type="button"
              className="bouton discret"
              style={{ marginLeft: "auto" }}
              onClick={(e) => {
                e.preventDefault();
                onOuvrir(r.id);
              }}
            >
              voir
            </button>
          </label>
        ))}
      </div>

      {lignes.length > 0 && (
        <>
          <h2 className="section-titre">
            À acheter — {lignes.filter((l) => !coches.has(l.cle)).length} restant(s)
          </h2>
          <ul className="courses-liste">
            {lignes.map((l) => (
              <li key={l.cle}>
                <label className="case">
                  <input
                    type="checkbox"
                    checked={coches.has(l.cle)}
                    onChange={() => setCoches((s) => basculer(s, l.cle))}
                  />
                  <span className={coches.has(l.cle) ? "achete" : ""}>{l.nom}</span>
                  <span className="qte">{l.libelleQuantite}</span>
                </label>
              </li>
            ))}
          </ul>

          <div className="reglages-actions" style={{ marginTop: 16 }}>
            <button className="bouton" onClick={copier}>
              Copier la liste
            </button>
            <button className="bouton" onClick={() => setCoches(new Set())}>
              Tout décocher
            </button>
            <button
              className="bouton danger"
              onClick={() => {
                setChoisies(new Set());
                setCoches(new Set());
              }}
            >
              Vider la liste
            </button>
          </div>
        </>
      )}

      {retour !== "" && (
        <p className="vide" style={{ marginTop: 12 }} role="status">
          {retour}
        </p>
      )}
    </>
  );
}