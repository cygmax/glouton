import { useState } from "react";
import type { Recette } from "../types.ts";
import { labelCategorie } from "../types.ts";
import { dureeTotale, formaterDuree, formaterQuantite } from "../lib/format.ts";
import { miseEchelle } from "../lib/portions.ts";

const CLE_PORTIONS = "glouton.portions.v1";

/** Dernier nombre de portions choisi par recette, persisté (clé = id recette). */
function lirePortions(): Record<string, number> {
  try {
    const brut = localStorage.getItem(CLE_PORTIONS);
    if (!brut) return {};
    const data = JSON.parse(brut);
    return data && typeof data === "object" && !Array.isArray(data)
      ? (data as Record<string, number>)
      : {};
  } catch {
    return {};
  }
}

function ecrirePortions(m: Record<string, number>): void {
  try {
    localStorage.setItem(CLE_PORTIONS, JSON.stringify(m));
  } catch {
    // quota plein : le réglage de portions ne survivra juste pas au rechargement
  }
}

type Props = {
  recette: Recette;
  onSupprimer: () => void;
  onMaj: (recette: Recette) => void;
};

function formaterDate(iso: string | null): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  return new Date(t).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function FicheRecette({ recette, onSupprimer, onMaj }: Props) {
  const [portions, setPortions] = useState(() => {
    const memorisee = lirePortions()[recette.id];
    if (memorisee && memorisee > 0) return Math.min(100, Math.floor(memorisee));
    return recette.portions || 1;
  });
  const [confirmation, setConfirmation] = useState(false);

  const total = dureeTotale(recette);

  function changerPortions(v: number) {
    setPortions(v);
    const m = lirePortions();
    m[recette.id] = v;
    ecrirePortions(m);
  }

  function marquerFaite() {
    const maintenant = new Date().toISOString();
    onMaj({
      ...recette,
      essais: recette.essais + 1,
      derniere_fois: maintenant,
      modifie_le: maintenant,
    });
  }

  return (
    <>
      <div className="fiche-actions">
        <a className="bouton" href="#/">
          ← Le carnet
        </a>
        <a className="bouton" href={`#/cuisine/${recette.id}`}>
          👨‍🍳 Mode cuisine
        </a>
        <a className="bouton" href={`#/modifier/${recette.id}`}>
          Modifier
        </a>
        <button className="bouton" onClick={() => window.print()}>
          Imprimer
        </button>
        <button className="bouton" onClick={marquerFaite}>
          Je l'ai faite aujourd'hui
        </button>
        {confirmation ? (
          <>
            <button className="bouton danger" onClick={onSupprimer}>
              Confirmer la suppression
            </button>
            <button className="bouton discret" onClick={() => setConfirmation(false)}>
              Annuler
            </button>
          </>
        ) : (
          <button className="bouton danger" onClick={() => setConfirmation(true)}>
            Supprimer
          </button>
        )}
      </div>

      <article className="fiche">
        <h1>
          {recette.favori && "★ "}
          {recette.titre}
        </h1>
        <div className="meta">
          <span className={`badge ${recette.difficulte}`}>{recette.difficulte}</span>
          <span>{labelCategorie(recette.categorie)}</span>
          <span>Préparation {formaterDuree(recette.duree_preparation)}</span>
          <span>Cuisson {formaterDuree(recette.duree_cuisson)}</span>
          {recette.temps_repos > 0 && <span>Repos {formaterDuree(recette.temps_repos)}</span>}
          <span>Total {formaterDuree(total)}</span>
          {recette.note > 0 && <span>★ {recette.note}/5</span>}
        </div>

        <div className="portions">
          <label htmlFor="portions-fiche">Pour</label>
          <input
            id="portions-fiche"
            type="number"
            min={1}
            max={100}
            value={portions}
            onChange={(e) => {
              const v = Number(e.target.value);
              changerPortions(Number.isFinite(v) && v > 0 ? Math.min(100, Math.floor(v)) : 1);
            }}
          />
          <span>
            personne{portions > 1 ? "s" : ""}
            {recette.portions > 0 && portions !== recette.portions
              ? ` (recette écrite pour ${recette.portions})`
              : ""}
          </span>
        </div>

        <h3>Ingrédients</h3>
        <ul>
          {recette.ingredients.map((ing) => {
            const q = miseEchelle(ing.quantite, recette.portions, portions);
            return (
              <li key={ing.id}>
                {ing.nom} — {formaterQuantite(q, ing.unite)}
              </li>
            );
          })}
        </ul>

        <h3>Préparation</h3>
        <ol>
          {recette.etapes.map((etape, i) => (
            <li key={i}>{etape}</li>
          ))}
        </ol>

        {recette.tips.trim() !== "" && (
          <>
            <h3>Astuces</h3>
            <p className="tip">{recette.tips}</p>
          </>
        )}

        <div className="pied-fiche">
          {[
            recette.source && `Source : ${recette.source}`,
            recette.essais > 0 && `faite ${recette.essais} fois`,
            recette.derniere_fois && `dernière fois le ${formaterDate(recette.derniere_fois)}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </div>
      </article>
    </>
  );
}
