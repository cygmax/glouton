import { Fragment, useState } from "react";
import {
  ArrowLeft,
  ChefHat,
  Check,
  Copy,
  Pencil,
  Printer,
  Share2,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import type { Recette } from "../types.ts";
import { labelCategorie } from "../types.ts";
import { exporterJSON } from "../storage.ts";
import { dureeTotale, formaterDuree, formaterQuantite } from "../lib/format.ts";
import { miseEchelle } from "../lib/portions.ts";
import { dureeEtape } from "../lib/minuteur.ts";
import { nomFichierRecette, recetteEnTexte } from "../lib/partage.ts";
import { QrCode } from "./QrCode.tsx";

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
  onFaite: () => void;
  onDupliquer: () => void;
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

export function FicheRecette({ recette, onSupprimer, onFaite, onDupliquer }: Props) {
  const [portions, setPortions] = useState(() => {
    const memorisee = lirePortions()[recette.id];
    if (memorisee && memorisee > 0) return Math.min(100, Math.floor(memorisee));
    return recette.portions || 1;
  });
  const [confirmation, setConfirmation] = useState(false);
  const [partageOuvert, setPartageOuvert] = useState(false);
  const [retourPartage, setRetourPartage] = useState("");

  const total = dureeTotale(recette);

  async function copierPressePapier(texte: string, ok: string) {
    try {
      await navigator.clipboard.writeText(texte);
      setRetourPartage(ok);
    } catch {
      setRetourPartage("Copie refusée par le navigateur.");
    }
  }

  function telechargerJSON() {
    const nom = nomFichierRecette(recette);
    const blob = new Blob([exporterJSON([recette])], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nom;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setRetourPartage(`Fichier téléchargé : ${nom}`);
  }

  function changerPortions(v: number) {
    setPortions(v);
    const m = lirePortions();
    m[recette.id] = v;
    ecrirePortions(m);
  }



  return (
    <>
      <div className="fiche-actions">
        <a className="bouton" href="#/" title="Retour au carnet">
          <ArrowLeft className="btn-icone" aria-hidden="true" />
          <span className="btn-texte">Le carnet</span>
        </a>
        <a className="bouton" href={`#/cuisine/${recette.id}`} title="Mode cuisine plein écran">
          <ChefHat className="btn-icone" aria-hidden="true" />
          <span className="btn-texte">Mode cuisine</span>
        </a>
        <a className="bouton" href={`#/modifier/${recette.id}`} title="Modifier la recette">
          <Pencil className="btn-icone" aria-hidden="true" />
          <span className="btn-texte">Modifier</span>
        </a>
        <button className="bouton" onClick={onDupliquer} title="Créer une copie éditable">
          <Copy className="btn-icone" aria-hidden="true" />
          <span className="btn-texte">Dupliquer</span>
        </button>
        <button className="bouton" onClick={() => window.print()} title="Imprimer la fiche">
          <Printer className="btn-icone" aria-hidden="true" />
          <span className="btn-texte">Imprimer</span>
        </button>
        <button
          className="bouton"
          title="Partager la recette"
          onClick={() => {
            setPartageOuvert((v) => !v);
            setRetourPartage("");
          }}
        >
          <Share2 className="btn-icone" aria-hidden="true" />
          <span className="btn-texte">Partager</span>
        </button>
        <button className="bouton" onClick={onFaite} title="Marquer comme faite aujourd'hui">
          <Check className="btn-icone" aria-hidden="true" />
          <span className="btn-texte">Faite aujourd'hui</span>
        </button>
        {confirmation ? (
          <>
            <button className="bouton danger" onClick={onSupprimer} title="Confirmer la suppression">
              <TriangleAlert className="btn-icone" aria-hidden="true" />
              <span className="btn-texte">Confirmer</span>
            </button>
            <button
              className="bouton discret"
              onClick={() => setConfirmation(false)}
              title="Annuler"
            >
              <X className="btn-icone" aria-hidden="true" />
              <span className="btn-texte">Annuler</span>
            </button>
          </>
        ) : (
          <button
            className="bouton danger"
            onClick={() => setConfirmation(true)}
            title="Supprimer la recette"
          >
            <Trash2 className="btn-icone" aria-hidden="true" />
            <span className="btn-texte">Supprimer</span>
          </button>
        )}
      </div>

      {partageOuvert && (
        <div className="partage">
          <h2>Partager « {recette.titre} »</h2>
          <div className="reglages-actions">
            <button
              className="bouton"
              onClick={() =>
                copierPressePapier(
                  recetteEnTexte(recette, portions),
                  `Texte copié (quantités pour ${portions} personne${portions > 1 ? "s" : ""}).`,
                )
              }
            >
              Copier le texte
            </button>
            <button
              className="bouton"
              onClick={() =>
                copierPressePapier(exporterJSON([recette]), "JSON copié dans le presse-papier.")
              }
            >
              Copier le JSON
            </button>
            <button className="bouton" onClick={telechargerJSON}>
              Télécharger le JSON
            </button>
            <button
              className="bouton"
              onClick={() => copierPressePapier(location.href, "Lien copié dans le presse-papier.")}
            >
              Copier le lien
            </button>
          </div>
          <div className="partage-qr">
            <QrCode valeur={recetteEnTexte(recette, portions)} taille={200} />
            <p className="partage-aide">
              Scanne ce QR code avec un téléphone : il contient <strong>le texte complet de la
              recette</strong> (ingrédients à l'échelle des {portions} personne
              {portions > 1 ? "s" : ""}, étapes, astuce) — copiable tel quel.
            </p>
          </div>
          <p className="partage-aide">
            Le bouton « Copier le lien » ci-dessus rouvre cette fiche dans ce navigateur. Le
            fichier JSON s'importe dans les Réglages du destinataire.
          </p>
          {retourPartage !== "" && (
            <p className="vide" role="status">
              {retourPartage}
            </p>
          )}
        </div>
      )}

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
        <ol className="etapes-liste">
          {recette.etapes.map((etape, i) => {
            const d = dureeEtape(recette, i);
            // Un groupe commence quand le titre change par rapport à l'étape
            // précédente : les étapes consécutives de même groupe sont rangées
            // sous ce titre (un seul niveau).
            const debutGroupe =
              etape.groupe != null &&
              (i === 0 || recette.etapes[i - 1].groupe !== etape.groupe);
            return (
              <Fragment key={etape.id || i}>
                {debutGroupe && (
                  <li className="etape-groupe-titre">{etape.groupe}</li>
                )}
                <li className="etape-item">
                  {etape.texte}
                  {d !== null && <span className="duree-etape"> · ⏱ {formaterDuree(d)}</span>}
                </li>
              </Fragment>
            );
          })}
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
