# Glouton 🦝

**Tes meilleures recettes, dans un carnet qui ne se tache pas.**

Carnet de recettes de cuisine personnel. Sur ordinateur comme sur téléphone.
Toutes les données restent **dans le navigateur** : rien n'est envoyé nulle part.

## Voir l'app tout de suite (sans rien installer)

Ouvre **`glouton.html`** — par double-clic, depuis ton explorateur de fichiers.
C'est l'application complète en un seul fichier, qui fonctionne sans serveur, sans
installation et sans Internet.

> **Ne double-clique pas sur `index.html`** : c'est le fichier de *développement*.
> Il pointe vers `/src/main.tsx`, que seul Vite sait compiler. Ouvert tel quel, il
> affiche une page blanche. C'est le piège classique.

## Ce que l'app fait

- **Le carnet** — la liste de toutes tes recettes, avec recherche (titre,
  ingrédients, étapes, astuces ; insensible à la casse **et aux accents** :
  « boeuf » trouve « bœuf »), filtres par catégorie et difficulté, et six tris.
  Les favoris se retrouvent en tête.
- **La fiche** — temps de préparation / cuisson / repos, difficulté, source,
  note, nombre de fois faite. Le sélecteur de portions **recalcule les quantités**
  (recette écrite pour 6, réglée sur 3 → tout est divisé par deux, avec un
  arrondi lisible et jamais 0,6666666). Bouton « je l'ai faite aujourd'hui »,
  et impression propre sur une page.
- **Le mode cuisine** — plein écran, une étape à la fois, gros caractères,
  navigation Précédent / Suivant, ingrédients à portée de pouce. L'écran ne
  s'éteint pas (Wake Lock, quand le navigateur le permet — sinon on continue
  sans rien dire).
- **Les courses** — coche les recettes à cuisiner, les ingrédients s'additionnent
  et les doublons se regroupent. Les cases « acheté » survivent au rechargement.
- **Ce soir ?** — tu donnes le temps disponible, il propose ce qui n'a pas été
  fait depuis longtemps et qui tient dedans, en expliquant pourquoi.
- **Réglages** — export et import du carnet en JSON. C'est ta sauvegarde.

## Développement

```bash
npm install
npm run dev        # serveur de développement, http://localhost:5173
npm run build      # vérifie les types PUIS construit dans dist/
npm run build:pwa  # idem + PWA (service worker + manifest, VITE_PWA=true)
npm run preview    # sert le build de production localement
npm test           # tests des fonctions pures (vitest)
```

### Si tu n'as pas Node, seulement Deno

```bash
deno install
deno run -A npm:vite build
deno run -A npm:vite dev
deno run -A npm:typescript@5.9/tsc --noEmit   # vérification des types
deno run -A npm:vitest@3 run                   # tests
```

### Reconstruire `glouton.html`

```bash
deno run -A npm:vite build --config vite.config.file.ts   # -> dist-file/app.js (iife) + app.css
python3 assembler.py                                       # -> dist-file/glouton.html
```

La config `vite.config.file.ts` est **nécessaire** pour la version fichier unique :
elle produit un script **classique** (`format: "iife"`) au lieu d'un module ES.
Un module ES est refusé par le navigateur sur une URL `file://` (CORS), et la page
reste blanche. Le fichier `dist/index.html` du build normal, lui, doit être **servi
par un serveur HTTP** — c'est le cas de GitHub Pages.

## Déployer sur GitHub Pages

1. Pousse le dépôt sur GitHub.
2. **Settings → Pages → Source : GitHub Actions.**
3. Le workflow `.github/workflows/deploy.yml` se charge du reste à chaque
   push sur `main` : types, tests, puis `npm run build:pwa` — la PWA est
   active (service worker + manifest), l'app s'installe sur téléphone et
   fonctionne **hors-ligne** (les recettes restent dans le navigateur).

Il te faut un `package-lock.json` dans le dépôt (`npm install` le génère) : sans
lui, `npm ci` échoue — le workflow prévoit un repli sur `npm install`, mais il
vaut mieux le committer.

`vite.config.ts` pose `base: "./"` : sans ça, les assets seraient cherchés à la
racine du domaine et l'app afficherait une page blanche sur
`https://<ton-compte>.github.io/<le-repo>/`.

## Structure

```
glouton.html             l'app complète en un fichier (double-clic)
index.html               entrée de DÉVELOPPEMENT (ne pas ouvrir directement)
assembler.py             fabrique glouton.html
vite.config.ts           config normale (dev, build, tests)
vite.config.file.ts      config du fichier unique (script iife)
src/
  types.ts               les types du domaine (Recette, Ingredient, Catégorie…)
  storage.ts             dépôt localStorage + export/import JSON
  data/demo.ts           les 3 recettes chargées au premier lancement
  lib/
    recherche.ts         normalisation accents/casse, correspondance
    portions.ts          mise à l'échelle + arrondi lisible
    courses.ts           agrégation de la liste de courses
    format.ts            durées et quantités en français
    tirages.ts           « qu'est-ce qu'on mange ce soir ? »
  components/
    Carnet.tsx           liste, recherche, filtres, tris
    FicheRecette.tsx     la fiche détaillée
    FormulaireRecette.tsx  ajout / modification
    ModeCuisine.tsx      plein écran, étape par étape
    ListeCourses.tsx     agrégation et cases à cocher
    QuoiCeSoir.tsx       le tirage du soir
    Reglages.tsx         export / import
  styles.css             thème « carnet », mobile-first, styles d'impression
```

## Les données

Stockées sous la clé `glouton.recettes.v1` du `localStorage`.

**À savoir :** le carnet est propre à **cet appareil et à ce navigateur**.
Une recette ajoutée sur le téléphone n'apparaîtra pas sur l'ordinateur, et vider
les données du navigateur efface tout. L'export JSON (Réglages) est le seul
moyen de transporter ou de sauvegarder le carnet. Une synchronisation entre
appareils demanderait un serveur — ce n'est pas dans cette version.

## Hors périmètre de cette version

Pas de compte, pas de synchronisation, pas de photos, pas de conversion
d'unités, pas de valeurs nutritionnelles, pas de mode hors-ligne (service worker).