import type { Recette } from "../types.ts";
import { normaliser } from "./recherche.ts";

export type RapportFusion = {
  /** carnet résultant de la fusion */
  resultat: Recette[];
  ajoutes: number;
  misesAJour: number;
  doublons: number;
};

function ts(iso: string): number {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
}

/**
 * Fusionne des recettes importées dans le carnet actuel, SANS rien effacer :
 *  - id inconnu et titre inconnu → ajoutée ;
 *  - même id, importée plus récente (`modifie_le`) → mise à jour (dernier modifié gagne) ;
 *  - même id mais moins récente, ou même titre (normalisé, accents/casse ignorés) → doublon ignoré.
 */
export function fusionnerRecettes(actuelles: Recette[], importees: Recette[]): RapportFusion {
  const resultat = [...actuelles];
  const parId = new Map(resultat.map((r) => [r.id, r]));
  const parTitre = new Map(resultat.map((r) => [normaliser(r.titre), r]));
  let ajoutes = 0;
  let misesAJour = 0;
  let doublons = 0;

  for (const imp of importees) {
    const existante = parId.get(imp.id) ?? parTitre.get(normaliser(imp.titre));
    if (!existante) {
      resultat.push(imp);
      parId.set(imp.id, imp);
      parTitre.set(normaliser(imp.titre), imp);
      ajoutes++;
    } else if (parId.get(imp.id) === existante && ts(imp.modifie_le) > ts(existante.modifie_le)) {
      const i = resultat.findIndex((r) => r.id === existante.id);
      resultat[i] = imp;
      parId.set(imp.id, imp);
      parTitre.delete(normaliser(existante.titre));
      parTitre.set(normaliser(imp.titre), imp);
      misesAJour++;
    } else {
      doublons++;
    }
  }

  return { resultat, ajoutes, misesAJour, doublons };
}
