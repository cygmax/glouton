# Glouton — cahier des charges v1

Carnet de recettes de cuisine personnel. Nom : **Glouton** (animal gourmand).
Usage : **PC et téléphone, à égalité**. Cible d'hébergement : **GitHub Pages** (historique) puis **Cloudflare Workers** sur `glouton.cygma.store` (worker + D1, synchro optionnelle du carnet — l'app reste local-first).

## 1. Stack imposée

- **React 19 + TypeScript + Vite**. Ce sont les seules dépendances de production
  (`react`, `react-dom`).
- Dev : `vite`, `@vitejs/plugin-react`, `typescript`, `vitest` (tests).
- **Pas** de routeur externe (react-router & co.) : l'état de navigation est local
  (useState / hash). **Pas** de lib UI, **pas** de Tailwind, **pas** de state manager.
  Le CSS est écrit à la main (CSS Modules ou un `styles.css` global — au choix).
- **Aucun appel réseau, aucun backend.** Aucun cookie, aucun analytics.
- `vite.config.ts` DOIT poser `base: "./"` — sinon les assets cassent sur
  `https://<user>.github.io/<repo>/`.

## 2. Environnement d'exécution (important)

Il n'y a **ni `node` ni `npm`** sur la machine. Uniquement **Deno 2.8**.
Donc :

```
deno install                        # lit package.json, installe dans node_modules
deno run -A npm:vite build          # build de production
deno run -A npm:vite dev            # dev server
npx tsc --noEmit                    # → à lancer via : deno run -A npm:typescript@5.9/tsc --noEmit
```

Le `package.json` doit garder les scripts npm classiques (`dev`, `build`, `preview`)
pour que cygma puisse s'en servir depuis un poste avec Node.

## 3. Modèle de données (TypeScript)

```ts
type Difficulte = "facile" | "moyen" | "difficile";

type Categorie =
  | "aperitif" | "entree" | "plat" | "accompagnement"
  | "dessert" | "patisserie" | "boisson" | "petit-dejeuner";

type Ingredient = {
  id: string;
  nom: string;          // "farine T55"
  quantite: number | null;   // null = "à volonté" (sel, poivre)
  unite: string;        // "g", "cl", "c. à s.", "" (pièce)
};

type Recette = {
  id: string;
  titre: string;
  ingredients: Ingredient[];   // STRUCTURÉS (pas du texte libre)
  etapes: string[];            // une étape = une entrée, ordre du tableau
  difficulte: Difficulte;
  categorie: Categorie;
  duree_preparation: number;   // minutes
  duree_cuisson: number;       // minutes
  temps_repos: number;         // minutes (marinade, pousse, frigo)
  portions: number;
  tips: string;
  note: number;                // 0..5
  favori: boolean;
  source: string;
  essais: number;              // combien de fois faite
  derniere_fois: string | null;// ISO date
  cree_le: string;             // ISO
  modifie_le: string;          // ISO
};
```

## 4. Persistance

- `src/storage.ts` expose une **interface** `Storage` (`list()`, `get(id)`,
  `create()`, `update()`, `remove()`) et une implémentation `localStorage`.
- Clé de stockage : `glouton.recettes.v1`. Versionner le schéma (`v1`) pour pouvoir
  migrer plus tard vers un vrai backend sans casser les données existantes.
- **Au premier lancement** (stockage vide) : charger un jeu de démo (voir §7).
- Donner à cygma un moyen d'**exporter/importer** tout le carnet en JSON (bouton dans
  un menu Réglages) — c'est sa seule sauvegarde tant qu'il n'y a pas de backend.

## 5. Écrans et fonctionnalités (v1)

1. **Le carnet** (écran d'accueil)
   - Barre de recherche : matche le titre, les noms d'ingrédients et les tips ;
     **insensible à la casse et aux accents** (« boeuf » doit trouver « bœuf » et
     inversement — normaliser avec `String.normalize("NFD")` + `œ→oe`).
   - Filtres : catégorie, difficulté. Tri : modifiées récemment, mieux notées, les
     plus rapides (préparation + cuisson), plus cuisinées, dernière fois faite,
     alphabétique.
   - Les **favoris** apparaissent dans une section « Les incontournables » en haut,
     hors filtres, quand aucun filtre/recherche n'est actif.
   - Chaque recette : une **carte** (titre, pastille difficulté colorée, catégorie,
     temps total, note, nombre d'essais, 2-3 ingrédients en aperçu).
   - Grille responsive : plusieurs colonnes sur PC, une seule sur téléphone.

2. **La fiche recette**
   - Métadonnées (temps prépa / cuisson / repos, difficulté, catégorie, portions,
     source, note, nombre d'essais, dernière fois).
   - Ingrédients listés, **quantités recalculées selon le sélecteur de portions**
     (ex. recette écrite pour 6, réglé sur 3 → toutes les quantités divisées par 2 ;
     gérer proprement les fractions et ne PAS afficher « 0.6666666 g » mais une
     valeur arrondie lisible).
   - Étapes numérotées, tips dans un encadré.
   - Boutons : Modifier, Supprimer (avec confirmation), « Je l'ai faite aujourd'hui »
     (incrémente `essais`, met `derniere_fois` à maintenant), Imprimer.
   - **Impression** : `@media print` propre — une fiche seule, sans navigation ni
     boutons, lisible en noir sur blanc.

3. **Ajouter / modifier une recette**
   - Formulaire complet. Ingrédients : lignes ajoutables/supprimables
     (nom + quantité + unité). Étapes : liste de textarea ajoutables/supprimables,
     réordonnables (monter/descendre).
   - Validation : titre, au moins un ingrédient, au moins une étape, difficulté.
     Message d'erreur visible, jamais un échec silencieux.

4. **Mode cuisine**
   - Plein écran, **une étape à la fois**, gros caractères, navigation
     Précédent / Suivant, indicateur « étape 3 / 7 », les ingrédients accessibles
     d'un geste (panneau latéral ou bouton).
   - La liste des ingrédients et des étapes reste lisible à bout de bras :
     c'est l'écran qu'on utilise les mains mouillées.
   - **Wake Lock API** (`navigator.wakeLock`) pour que l'écran ne s'éteigne pas,
     avec repli silencieux si l'API est absente ou refusée. Le libérer à la sortie.
   - Grosses zones tactiles, navigation à un pouce.

5. **Liste de courses**
   - Depuis le carnet, cocher plusieurs recettes → un écran agrège tous les
     ingrédients.
   - **Agrégation des doublons** : même nom + même unité → quantités additionnées.
   - Cases à cocher « acheté » (état persistant, pas perdu au rechargement).
   - Bouton pour copier/vider la liste.

6. **« Qu'est-ce qu'on mange ce soir ? »**
   - Un bouton qui propose 1 à 3 recettes selon : temps disponible saisi par
     l'utilisateur, et priorité à ce qui n'a pas été fait depuis longtemps.
   - Expliquer le tirage (« je te propose ça : 45 min dispo, faite il y a 6 mois »).

7. **Jeu de démo** (à charger au premier lancement — mêmes recettes que la base
   d'ontologie de cygma, à reprendre telles quelles) :
   - *Tarte au citron meringuée* — pâtisserie, moyen, prépa 40, cuisson 30, repos 120,
     8 parts, note 5, favori, essais 4, dernière fois 2026-11-15.
     Ingrédients : pâte sablée 1 ; citrons non traités 4 ; sucre 150 g ;
     œufs 3 ; blancs d'œufs 3 ; maïzena 20 g ; beurre 80 g.
     Tips : zester deux citrons dans la crème ; sortir les blancs du frigo 20 min avant.
   - *Tiramisu classique* — dessert, facile, prépa 20, repos 240, 6 parts, note 4,
     essais 3. Ingrédients : mascarpone 250 g ; œufs 3 ; sucre 80 g ;
     biscuits à la cuillère 24 ; café fort 30 cl ; cacao amer (quantité libre).
   - *Bœuf bourguignon de mamie* — plat, facile, prépa 15, cuisson 150, repos 15,
     6 parts, note 4, favori, essais 12.
     Ingrédients : paleron ou joue de bœuf 1,5 kg ; carottes 3 ; oignons 2 ;
     vin rouge 30 cl ; farine 1 c. à s. ; bouquet garni 1 ; sel, poivre (quantité libre).
   Récupérer les étapes exactes auprès de moi si besoin — sinon les écrire proprement,
   ce n'est pas bloquant.

## 6. Design

Thème **carnet de cuisine** : chaud, pas clinique.

- Fond crème (`#fffdf8` / `#f7f1e7`), texte brun foncé (`#2b2118`),
  **accent rouille** (`#a86a2a` / `#c8913c`).
- **Serif sur les titres** (reçus, éditorial), sans-serif sur le corps et les contrôles.
- Pas de gradients, pas d'ombres lourdes : à plat, bordures fines, coins arrondis 10 px.
- Difficulté : vert (facile), ambre (moyen), rouge (difficile) — en badges.
- Responsive **mobile-first**. Vérifier à 360 px de large ET à 1440 px.
  Sur téléphone : navigation basse ou menu compact accessible au pouce, cibles
  tactiles ≥ 44 px.
- Le contraste doit passer AA sur le texte courant.

## 7. Fichiers attendus

```
package.json          tsconfig.json        vite.config.ts
index.html
README.md             ← comment lancer, comment builder, comment publier sur GitHub Pages
.github/workflows/deploy.yml  ← build + deploy Pages (actions/upload-pages-artifact)
src/main.tsx  src/App.tsx  src/styles.css
src/types.ts  src/storage.ts
src/lib/  (recherche, portées, agrégation courses, tirages, formatage des durées/quantités)
src/components/  (Carnet, CarteRecette, FicheRecette, FormulaireRecette,
                  ModeCuisine, ListeCourses, QuoiCeSoir, Reglages)
src/data/demo.ts
tests/  ← tests vitest des fonctions pures de src/lib/ (un *.test.ts par module)
cloudflare/worker.ts + wrangler.toml  ← Worker Cloudflare (glouton.cygma.store) : assets dist/ + API /api/recettes (D1)
```
