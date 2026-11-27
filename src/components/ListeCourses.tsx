import { useEffect, useMemo, useState } from "react";
import type { Ingredient, Recette } from "../types.ts";
import { agregerCourses } from "../lib/courses.ts";
import { miseEchelle } from "../lib/portions.ts";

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
};

export function ListeCourses({ recettes }: Props) {
  const [choisies, setChoisies] = useState<Set<string>>(() => lireEnsemble(CLE_CHOISIES));
  const [coches, setCoches] = useState<Set<string>>(() => lireEnsemble(CLE_COCHES));
  const [portionsParRecette, setPortionsParRecette] = useState<Record<string, number>>({});
  const [retour, setRetour] = useState("");

  useEffect(() => ecrireEnsemble(CLE_CHOISIES, choisies), [choisies]);
  useEffect(() => ecrireEnsemble(CLE_COCHES, coches), [coches]);

  const lignes = useMemo(() => {
    const ingredients: Ingredient[] = [];
    for (const r of recettes) {
      if (!choisies.has(r.id)) continue;
      const p = portionsParRecette[r.id] ?? r.portions;
      for (const ing of r.ingredients) {
        // Quantités mises à l'échelle selon les portions demandées pour cette recette.
        ingredients.push({ ...ing, quantite: miseEchelle(ing.quantite, r.portions, p) });
      }
    }
    return agregerCourses(ingredients).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  }, [recettes, choisies, portionsParRecette]);

  // Nettoie les références orphelines : une recette supprimée du carnet ne doit
  // plus rester choisie ici, ni ses lignes cochées, ni ses portions réglées.
  const idsValides = useMemo(() => new Set(recettes.map((r) => r.id)), [recettes]);
  useEffect(() => {
    setChoisies((s) => {
      const nettoye = new Set([...s].filter((id) => idsValides.has(id)));
      return nettoye.size === s.size ? s : nettoye;
    });
    setPortionsParRecette((m) => {
      let change = false;
      const nettoye: Record<string, number> = {};
      for (const [k, v] of Object.entries(m)) {
        if (idsValides.has(k)) nettoye[k] = v;
        else change = true;
      }
      return change ? nettoye : m;
    });
  }, [idsValides]);

  const clesValides = useMemo(() => new Set(lignes.map((l) => l.cle)), [lignes]);
  useEffect(() => {
    setCoches((s) => {
      const nettoye = new Set([...s].filter((c) => clesValides.has(c)));
      return nettoye.size === s.size ? s : nettoye;
    });
  }, [clesValides]);

  function basculer(ensemble: Set<string>, id: string): Set<string> {
    const copie = new Set(ensemble);
    if (copie.has(id)) copie.delete(id);
    else copie.add(id);
    return copie;
  }

  function changerPortions(id: string, valeur: number) {
    setPortionsParRecette((m) => ({ ...m, [id]: valeur }));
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
        Coche les recettes à cuisiner et règle les portions : les ingrédients
        s'additionnent (à la bonne échelle), les doublons sont regroupés.
      </p>

      <h2 className="section-titre">Recettes à cuisiner — {choisies.size} choisie(s)</h2>
      <div className="courses-choix">
        {recettes.map((r) => (
          <div className="courses-choix-item" key={r.id}>
            <label className="case">
              <input
                type="checkbox"
                checked={choisies.has(r.id)}
                onChange={() => setChoisies((s) => basculer(s, r.id))}
              />
              <span>{r.titre}</span>
            </label>
            <input
              type="number"
              min={1}
              max={100}
              className="portions-courses"
              value={portionsParRecette[r.id] ?? r.portions}
              aria-label={`Portions pour ${r.titre}`}
              title="Portions"
              onChange={(e) => {
                const v = Number(e.target.value);
                changerPortions(
                  r.id,
                  Number.isFinite(v) && v > 0 ? Math.min(100, Math.floor(v)) : 1,
                );
              }}
            />
            <a className="bouton discret" href={`#/recette/${r.id}`}>
              voir
            </a>
          </div>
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
