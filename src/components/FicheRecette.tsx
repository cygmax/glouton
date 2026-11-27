import { useState } from "react";
import type { Recette } from "../types.ts";
import { labelCategorie } from "../types.ts";
import { formaterDuree, formaterQuantite } from "../lib/format.ts";
import { miseEchelle } from "../lib/portions.ts";

type Props = {
  recette: Recette;
  onRetour: () => void;
  onEditer: () => void;
  onCuisiner: () => void;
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

export function FicheRecette({
  recette,
  onRetour,
  onEditer,
  onCuisiner,
  onSupprimer,
  onMaj,
}: Props) {
  const [portions, setPortions] = useState(recette.portions || 1);
  const [confirmation, setConfirmation] = useState(false);

  const total = recette.duree_preparation + recette.duree_cuisson + recette.temps_repos;

  function marquerFaite() {
    onMaj({
      ...recette,
      essais: recette.essais + 1,
      derniere_fois: new Date().toISOString(),
      modifie_le: new Date().toISOString(),
    });
  }

  return (
    <>
      <div className="fiche-actions">
        <button className="bouton" onClick={onRetour}>
          ← Le carnet
        </button>
        <button className="bouton" onClick={onCuisiner}>
          👨‍🍳 Mode cuisine
        </button>
        <button className="bouton" onClick={onEditer}>
          Modifier
        </button>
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
              setPortions(Number.isFinite(v) && v > 0 ? Math.min(100, Math.floor(v)) : 1);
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