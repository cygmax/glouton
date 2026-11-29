# Glouton — contexte agent

## C'est quoi ce projet

Glouton est un **carnet de recettes de cuisine personnel**, local-first : les données vivent dans le navigateur, aucune donnée n'est obligatoirement envoyée sur Internet. PC et téléphone à égalité (mobile-first). Fonctionnalités : carnet avec recherche/filtres/tris, fiche détaillée avec sélecteur de portions, mode cuisine plein écran étape par étape, liste de courses agrégée, tirage « ce soir ? », export/import JSON. **Synchro optionnelle** avec un Worker Cloudflare (voir ci-dessous).

- Stack : **React 19 + TypeScript strict + Vite 8**. Dépendances de production : uniquement `react` et `react-dom`. Dev : `vite`, `@vitejs/plugin-react`, `typescript`, `vitest`. **Pas de routeur** (navigation par hash `#/…` dans `App.tsx`), **pas de Tailwind** (CSS écrit à la main dans `src/styles.css`), **pas de state manager**. Appel réseau **uniquement** vers le Worker Cloudflare si la synchro est activée dans les réglages.
- Persistance : **localStorage** (clé `glouton.recettes.v2`), via l'interface `Depot` de `src/storage.ts`. Recettes de démo semées au premier lancement (`src/data/demo.ts`).
- Tests : **vitest** sur les fonctions pures de `src/lib/`, dans le dossier dédié **`tests/`** (`*.test.ts` + `testutils.ts` + fixtures ; `vitest.config.ts` pointe dessus). Le handler du Worker (`cloudflare/worker.ts`) y est testé aussi, avec une D1 mockée.

## Environnement d'exécution

Sur la machine de développement il n'y a **ni `node` ni `npm`** : uniquement **Deno 2.8**. Le `package.json` garde néanmoins les scripts npm classiques (`dev`, `build`, `preview`, `test`) pour un poste équipé de Node.

```bash
# Avec Deno (machine actuelle)
deno install                                  # lit package.json → node_modules
deno run -A npm:vite dev                      # serveur de dev, http://localhost:5173
deno run -A npm:vite build                    # tsc --noEmit est fait à part (voir ci-dessous)
deno run -A npm:typescript@5.9/tsc --noEmit   # vérification des types
deno run -A npm:vitest@3 run                  # tests

# Avec Node/npm (autre poste)
npm install
npm run dev        # vite
npm run build      # tsc --noEmit && vite build
npm test           # vitest run
npm run preview
```

## Cloudflare (hébergement + synchro optionnelle)

- **Worker** `cloudflare/worker.ts` + `cloudflare/wrangler.toml` : sert le build `dist/` (binding `ASSETS`) et une API JSON en **D1** (binding `DB`, table `sauvegarde` dans `cloudflare/migrations/`) — `GET/PUT /api/recettes`, `GET /api/sante`. Si le secret `ACCES_CODE` est posé, l'API exige l'en-tête `x-glouton-code`. Domaine perso : `glouton.cygma.store` (custom domain dans `wrangler.toml`, zone `cygma.store` sur Cloudflare).
- **Verrou « compte »** (optionnel) : `cloudflare/acces.ts` + table D1 `comptes` (migration `0002`, un compte = nom + hash PBKDF2-SHA-256 du mot de passe, posé via `deno run -A cloudflare/ajouter-compte.ts`). Dès qu'au moins un compte existe, le Worker sert une **page de connexion utilisateur + mot de passe** sur tout le site et exige un **cookie de session signé** (`glouton_session=<exp>.<HMAC>`, clé = secret `SESSION_SECRET`, repli `ACCES_CODE`, 30 jours) : `POST /api/connexion { utilisateur, mot_de_passe }` / `POST /api/deconnexion`, `/api/sante` reste public (sonde, champ `verrou: true`). Seuls les utilisateurs référencés dans `comptes` peuvent entrer (message identique pour user inconnu / mauvais mot de passe). L'en-tête `x-glouton-code` reste accepté sur `/api/*` pour la synchro depuis `file://`. Sans compte en D1, le site reste ouvert (rétrocompatible). Testé dans `tests/worker.test.ts`. **Piège** : `run_worker_first = true` est posé dans `[assets]` de `wrangler.toml` — sans lui, Cloudflare sert les assets AVANT le Worker et le verrou serait contourné.
- **Mise en place** : `npx wrangler d1 create glouton` (copier le `database_id` dans `wrangler.toml`) + `npx wrangler d1 migrations apply glouton --remote --config cloudflare/wrangler.toml` (le `--config` est obligatoire hors de `cloudflare/`), la zone `cygma.store` active sur le compte Cloudflare, éventuellement `npx wrangler secret put ACCES_CODE`, puis `npm run deploy:cloud` (build PWA + `wrangler deploy`). En CI : `.github/workflows/deploy-cloudflare.yml` (secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`). L'ancien workflow GitHub Pages (`deploy.yml`) reste en place tant que la migration n'est pas confirmée.
- **Dev local du Worker** : `npm run dev:cloud` (`wrangler dev --config cloudflare/wrangler.toml`) ; avec Deno : `deno run -A npm:wrangler@4 dev --config cloudflare/wrangler.toml`.
- **Côté client** : `src/lib/synchro.ts` (config `glouton.cloud.v1` en localStorage, `pousserVersCloud`/`tirerDepuisCloud`, `detecterOrigineWorker()` qui sonde `/api/sante` sur l'origine courante). `App.tsx` : si l'app est servie par le Worker et qu'aucune config n'existe, la synchro s'active **automatiquement** sur cette origine (les données partent en D1) ; sinon elle se règle dans Réglages. Au démarrage : pull + application des tombstones + fusion ; après chaque mutation : push (carnet + tombstones). Les **suppressions sont propagées** via des tombstones (`glouton.supprimes.v1` en local + champ `supprimes` de l'enveloppe cloud, conservés 90 jours) ; l'app marche sans serveur.

```bash
# Commandes Cloudflare utiles
deno run -A npm:wrangler@4 dev --config cloudflare/wrangler.toml     # dev local du worker
deno run -A npm:wrangler@4 deploy --config cloudflare/wrangler.toml  # après build:pwa
```

## Deux façons de faire tourner l'app

1. **Build normal** (`vite.config.ts`, `base: "./"`) : produit des modules ES servis par HTTP. C'est ce que déploie GitHub Pages. `index.html` pointe vers `/src/main.tsx` — **ne jamais ouvrir `index.html` directement en double-cliquant** (page blanche, Vite n'est pas là pour compiler).
2. **Fichier unique** (`vite.config.file.ts` + `assembler.py`) : produit `dist-file/glouton.html`, un script **classique iife** ouvrable par double-clic depuis `file://` (les modules ES y sont bloqués par CORS). Commandes :
   ```bash
   deno run -A npm:vite build --config vite.config.file.ts   # → dist-file/app.js + app.css
   python3 assembler.py                                       # → dist-file/glouton.html
   ```

## Déploiement

Deux déploiements coexistent pendant la migration : GitHub Pages (`https://<user>.github.io/<repo>/`, workflow `.github/workflows/deploy.yml`) et **Cloudflare** (workflow `.github/workflows/deploy-cloudflare.yml` : `tsc` → `vitest` → `build:pwa` → `wrangler deploy` du Worker qui sert `dist/`). `base: "./"` dans `vite.config.ts` reste obligatoire pour le sous-chemin GitHub Pages. Un `package-lock.json` committé est attendu (`npm ci` sinon repli sur `npm install`).

## Arborescence

```
index.html               ← entrée de DÉVELOPPEMENT (servie par Vite, ne pas ouvrir en file://)
assembler.py             ← fabrique dist-file/glouton.html (fichier unique double-clic)
vite.config.ts           ← config normale : base "./", react
vitest.config.ts         ← config des tests uniquement (include: tests/**/*.test.ts)
vite.config.file.ts      ← config du fichier unique : format iife, outDir dist-file
src/
├── main.tsx             ← point d'entrée, monte <App/> et importe styles.css
├── App.tsx              ← état de navigation local (useState), header/nav/footer, rend la vue active
├── styles.css           ← thème « carnet » en CSS pur : variables :root (crème/rouille), mobile-first,
│                           @media print pour la fiche. Aucun framework CSS.
├── types.ts             ← SOURCE DE VÉRITÉ du domaine : Difficulte, Categorie, Etape, Ingredient, Recette
│                           + listes CATEGORIES / DIFFICULTES / UNITES + labelCategorie()
├── storage.ts           ← interface Depot (lister/obtenir/creer/modifier/supprimer/remplacerTout)
│                           + implémentation localStorage (clé glouton.recettes.v2, v1 migrée) + export/import JSON
├── data/demo.ts         ← 3 recettes de démo semées au premier lancement
├── lib/                 ← fonctions pures (recherche, portions, courses, format, tirages, …)
└── components/
    ├── Carnet.tsx           ← liste + recherche + filtres (catégorie, difficulté) + 6 tris + favoris
    ├── FicheRecette.tsx     ← fiche détaillée, sélecteur de portions, impression, « faite aujourd'hui »
    ├── FormulaireRecette.tsx← ajout/modification (ingrédients en lignes, étapes réordonnables)
    ├── ModeCuisine.tsx      ← plein écran, étape par étape, Wake Lock avec repli silencieux
    ├── ListeCourses.tsx     ← agrégation + cases « acheté » persistantes
    ├── QuoiCeSoir.tsx       ← tirage avec explication
    └── Reglages.tsx         ← export / import JSON du carnet complet
tests/                   ← tests vitest, un *.test.ts par module de src/lib/
├── testutils.ts         ← fabriques etape() / recetteTest()
├── qrcode.fixtures.json ← QR générés par la lib Python `qrcode` (référence)
└── *.test.ts
cloudflare/
├── worker.ts            ← Worker : assets dist/ + API /api/recettes (D1), testé dans tests/worker.test.ts
├── wrangler.toml        ← bindings ASSETS + DB (D1) + custom domain glouton.cygma.store
└── migrations/          ← schéma D1 (table sauvegarde)
.github/workflows/
├── deploy.yml           ← GitHub Pages (historique)
└── deploy-cloudflare.yml← build PWA + wrangler deploy (secrets CLOUDFLARE_API_TOKEN/ACCOUNT_ID)
dist/                    ← build normal (servi par Pages OU par le Worker)
glouton.html             ← fichier unique autonome (assembler.py)
```

Flux de données : `App.tsx` détient la liste des recettes via le `Depot` (`storage.ts`) et la passe en props aux composants ; la navigation est un `useState<Vue>` local (« carnet » | « fiche » | « formulaire » | « cuisine » | « courses » | « soir » | « réglages »), **pas de react-router**. Les fonctions pures (recherche, portions, courses, format, tirages) vivent dans `src/lib/` et sont testées unitairement dans `tests/`.

## Conventions du projet

- **Tout en français** : UI, noms de variables/fonctions, commentaires. Champs du modèle en **snake_case** (`duree_preparation`, `derniere_fois`, `cree_le`).
- **Imports avec extension** : `import … from "./types.ts"` / `"./App.tsx"` (`allowImportingTsExtensions: true`). Toujours `import type` pour les types (`verbatimModuleSyntax`).
- **TypeScript strict** : `noUnusedLocals`, `noUnusedParameters`, `strict`. Aucun `enum` (préférer les unions de littéraux + tableau de référence, ex. `Categorie` + `CATEGORIES`).
- **Recherche insensible à la casse ET aux accents** : toujours passer par `normaliser()` (`src/lib/recherche.ts`) — « boeuf » trouve « bœuf », « creme » trouve « crème ».
- **Quantités** : `quantite: null` signifie « à volonté » (sel, poivre). Mise à l'échelle via `miseEchelle()` avec `arrondiLisible()` (≥100 → entier, ≥10 → 0,5, <10 → 0,1). Affichage via `formaterQuantite()` (virgule française).
- **Durées en minutes** (entiers), affichage via `formaterDuree()` (« 1 h 30 »). Dates stockées en **chaînes ISO** (`cree_le`, `modifie_le`, `derniere_fois`).
- **Design « carnet de cuisine »** : fond crème `#fffdf8` / `#f7f1e7`, texte brun `#2b2118`, accent rouille `#a86a2a`. Serif (Georgia) sur les titres, sans-serif sur le corps. Pas de gradients, pas d'ombres lourdes, bordures fines, coins arrondis ~10 px. Toutes les couleurs passent par les **variables CSS de `:root`** dans `styles.css` — pas de couleurs en dur dans les composants. Difficulté : vert (facile) / ambre (moyen) / rouge (difficile).
- **Mobile-first** : tout part de 360 px, media queries qui montent. Cibles tactiles ≥ 44 px (`--cible`). Vérifier à 360 px ET 1440 px. Contraste AA sur le texte courant.
- **Impression** : `@media print` dans `styles.css` — fiche seule, sans navigation ni boutons, lisible en noir sur blanc.
- **Accessibilité** : boutons iconiques avec `aria-label`, champs de formulaire avec `<label htmlFor>`, navigation au clavier fonctionnelle.
- **Sauvegarde** : export/import JSON complet du carnet (composant `Reglages`, fonctions `exporterJSON`/`importerJSON` de `storage.ts`). C'est la seule sauvegarde — les données ne vivent que dans le localStorage de ce navigateur.
- **Wake Lock** (mode cuisine) : `navigator.wakeLock` avec **repli silencieux** si l'API est absente ou refusée ; toujours libérer le lock à la sortie du mode.
- **Vérification avant de livrer** : `tsc --noEmit` passe, `vitest run` passe, `vite build` passe. Zéro erreur, zéro warning.
