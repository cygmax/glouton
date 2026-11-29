# Glouton — contexte agent

## C'est quoi ce projet

Glouton est un **carnet de recettes de cuisine personnel**, local-first : les données vivent dans le navigateur, aucune donnée n'est obligatoirement envoyée sur Internet. PC et téléphone à égalité (mobile-first). Fonctionnalités : carnet avec recherche/filtres/tris, fiche détaillée avec sélecteur de portions, mode cuisine plein écran étape par étape, liste de courses agrégée, tirage « ce soir ? », export/import JSON. **Synchro optionnelle** avec un Worker Cloudflare (voir ci-dessous).

- Stack : **React 19 + TypeScript strict + Vite 8**. Dépendances de production : `react`, `react-dom` et `keycloak-js` (authentification). Dev : `vite`, `@vitejs/plugin-react`, `typescript`, `vitest`. **Pas de routeur** (navigation par hash `#/…` dans `App.tsx`), **pas de Tailwind** (CSS écrit à la main dans `src/styles.css`), **pas de state manager**. Appel réseau **uniquement** vers le Worker Cloudflare si la synchro est activée dans les réglages.
- Persistance : **localStorage** (clé `glouton.recipes.v3`, anciennes clés françaises relues/migrées), via l'interface `Store` de `src/storage.ts`. Recettes de démo semées au premier lancement (`src/data/demo.ts`).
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

- **Worker** `cloudflare/worker.ts` + `cloudflare/wrangler.toml` : sert le build `dist/` (binding `ASSETS`) et une API JSON en **D1** (binding `DB`, table `backup` — **une ligne par utilisateur** — dans `cloudflare/migrations/0001_schema.sql`) — `GET/PUT /api/recipes`, `GET /api/health`. Domaine perso : `glouton.cygma.store` (custom domain dans `wrangler.toml`, zone `cygma.store` sur Cloudflare).
- **Authentification Keycloak, sans secret côté front** : les comptes (login + mot de passe) sont gérés par **Keycloak** (`src/keycloak.ts`, instance `keycloak-js`). `src/main.tsx` initialise Keycloak avec `onLoad: "login-required"` **uniquement en contexte hébergé** (https, hors localhost) ; en local (dev) et en `file://`, pas de Keycloak (local-first). Le front envoie `Authorization: Bearer <access token>` sur `/api/*` (`accessToken()` dans `keycloak.ts`, transmis par `sync.ts`). Le Worker vérifie le JWT RS256 via la clé publique du realm (JWKS, `cloudflare/jwt.ts`, cache + re-fetch si `kid` inconnu) et contrôle `iss`/`aud`/`exp` (`[vars]` `KEYCLOAK_ISSUER`/`KEYCLOAK_CLIENT_ID` de `wrangler.toml`) : le claim `sub` devient le `user_id` de la ligne D1 → **chaque utilisateur Keycloak a sa propre sauvegarde**, isolée. Repli : si le secret `ACCESS_CODE` est posé, l'en-tête `x-glouton-code` est accepté et écrit dans le bucket partagé `shared` (synchro depuis `file://`, qui n'a pas de token). Sans Bearer valide ni code → 401 (`/api/health` reste public).
- **Mise en place** : `npx wrangler d1 create glouton` (copier le `database_id` dans `wrangler.toml`) + `npx wrangler d1 migrations apply glouton --remote --config cloudflare/wrangler.toml` (le `--config` est obligatoire hors de `cloudflare/`), la zone `cygma.store` active sur le compte Cloudflare, éventuellement `npx wrangler secret put ACCESS_CODE` (code d'accès de l'API, utile pour la synchro depuis `file://`), puis `npm run deploy:cloud` (build PWA + `wrangler deploy`). Côté Keycloak : client `glouton` avec les redirect URI de `https://glouton.cygma.store/*` (et localhost en dev si besoin). En CI : `.github/workflows/deploy-cloudflare.yml` (secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`). L'ancien workflow GitHub Pages (`deploy.yml`) reste en place tant que la migration n'est pas confirmée.
- **Dev local du Worker** : `npm run dev:cloud` (`wrangler dev --config cloudflare/wrangler.toml`) ; avec Deno : `deno run -A npm:wrangler@4 dev --config cloudflare/wrangler.toml`.
- **Côté client** : `src/lib/sync.ts` (config `glouton.cloud.v1` en localStorage, `pushToCloud`/`pullFromCloud`, `detectWorkerOrigin()` qui sonde `/api/health` sur l'origine courante). `App.tsx` : si l'app est servie par le Worker et qu'aucune config n'existe, la synchro s'active **automatiquement** sur cette origine (les données partent en D1) ; sinon elle se règle dans Réglages. Au démarrage : pull + application des tombstones + fusion ; après chaque mutation : push (carnet + tombstones). Les **suppressions sont propagées** via des tombstones (`glouton.tombstones.v1` en local + champ `deleted` de l'enveloppe cloud v3, conservés 90 jours) ; l'app marche sans serveur.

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
├── main.tsx             ← point d'entrée : init Keycloak (login-required, contexte hébergé) puis monte <App/>
├── keycloak.ts          ← instance keycloak-js (url/realm/clientId) + estContexteLocal() + deconnecter()
├── App.tsx              ← état de navigation local (useState), header/nav/footer, rend la vue active
├── styles.css           ← thème « carnet » en CSS pur : variables :root (crème/rouille), mobile-first,
│                           @media print pour la fiche. Aucun framework CSS.
├── types.ts             ← SOURCE DE VÉRITÉ du domaine : Difficulty, Category, Step, Ingredient, Recipe,
│                           JournalEntry + listes CATEGORIES / DIFFICULTIES / UNITS + categoryLabel()/
│                           difficultyLabel() (labels UI français) + LEGACY_CATEGORY/LEGACY_DIFFICULTY
├── storage.ts           ← interface Store (list/get/create/update/remove/replaceAll)
│                           + localStorage (clé glouton.recipes.v3, v1/v2 françaises migrées) + export/import JSON v3
├── data/demo.ts         ← 3 recettes de démo semées au premier lancement
├── lib/                 ← fonctions pures (search, portions, shopping, format, draws, sync, …)
└── components/
    ├── RecipeBook.tsx       ← liste + recherche + filtres (category, difficulty) + 6 tris + favoris + FAB « + »
    ├── RecipeDetail.tsx     ← fiche détaillée, sélecteur de servings, impression, « faite aujourd'hui »
    ├── RecipeForm.tsx       ← ajout/modification (ingredients en lignes, steps réordonnables)
    ├── CookingMode.tsx      ← plein écran, étape par étape, Wake Lock avec repli silencieux
    ├── ShoppingList.tsx     ← agrégation + cases « acheté » persistantes
    ├── WhatTonight.tsx      ← tirage avec explication
    └── Settings.tsx         ← export / import JSON + déconnexion Keycloak (bouton « Se déconnecter », contexte hébergé seulement)
tests/                   ← tests vitest, un *.test.ts par module de src/lib/
├── testutils.ts         ← fabriques step() / recipeTest()
├── qrcode.fixtures.json ← QR générés par la lib Python `qrcode` (référence)
└── *.test.ts
cloudflare/
├── worker.ts            ← Worker : assets dist/ + API /api/recipes + /api/health (D1 par user_id), testé dans tests/worker.test.ts
├── jwt.ts               ← vérification des access tokens Keycloak (JWKS, RS256) — testé dans tests/jwt.test.ts
├── wrangler.toml        ← bindings ASSETS + DB (D1) + [vars] Keycloak + custom domain glouton.cygma.store
└── migrations/          ← schéma D1 anglais (0001_schema.sql : table backup(user_id), copie/suppression des anciennes)
.github/workflows/
├── deploy.yml           ← GitHub Pages (historique)
└── deploy-cloudflare.yml← build PWA + wrangler deploy (secrets CLOUDFLARE_API_TOKEN/ACCOUNT_ID)
dist/                    ← build normal (servi par Pages OU par le Worker)
glouton.html             ← fichier unique autonome (assembler.py)
```

Flux de données : `App.tsx` détient la liste des recettes via le `Store` (`storage.ts`) et la passe en props aux composants ; la navigation est un `useState<View>` local (« book » | « recipe » | « form » | « cooking » | « shopping » | « tonight » | « settings », routes hash `#/recipe/<id>`, `#/new`, `#/edit/<id>`, `#/cooking/<id>`, `#/shopping`, `#/tonight`, `#/settings`), **pas de react-router**. Les fonctions pures vivent dans `src/lib/` et sont testées unitairement dans `tests/`.

## Conventions du projet

- **Code en anglais, UI et commentaires en français** — règle absolue, y compris pour le nouveau code (helpers, scripts, tests, composants) : noms de fichiers, fonctions, variables, types, composants, props, clés de schéma (localStorage, D1, enveloppes JSON, routes API/hash) en **anglais** (camelCase en JS, snake_case dans les données stockées) ; seuls les textes affichés à l'utilisateur, les commentaires et les classes CSS restent en français. Aucun identifiant français, même provisoire. Le nom de l'app (`glouton`, préfixe des clés localStorage, en-tête `x-glouton-code`, base D1) reste tel quel. Champs du modèle stocké en **snake_case anglais** (`prep_time`, `last_made_at`, `created_at`) ; identifiants JS en camelCase. Les anciennes valeurs françaises des données (champs v1/v2, enum `plat`/`facile`, clés `glouton.recettes.v2`) sont relues et migrées à la volée (`migrateLegacyFields` dans `storage.ts`, alias `LEGACY_CATEGORY`/`LEGACY_DIFFICULTY` dans `types.ts`, repli de clés dans `migrateLegacyKeys`).
- **Imports avec extension** : `import … from "./types.ts"` / `"./App.tsx"` (`allowImportingTsExtensions: true`). Toujours `import type` pour les types (`verbatimModuleSyntax`).
- **TypeScript strict** : `noUnusedLocals`, `noUnusedParameters`, `strict`. Aucun `enum` (préférer les unions de littéraux + tableau de référence, ex. `Category` + `CATEGORIES`).
- **Recherche insensible à la casse ET aux accents** : toujours passer par `normalize()` (`src/lib/search.ts`) — « boeuf » trouve « bœuf », « creme » trouve « crème ».
- **Quantités** : `quantity: null` signifie « à volonté » (sel, poivre). Mise à l'échelle via `scaleQuantity()` avec `roundReadable()` (≥100 → entier, ≥10 → 0,5, <10 → 0,1). Affichage via `formatQuantity()` (virgule française).
- **Durées en minutes** (entiers), affichage via `formatDuration()` (« 1 h 30 »). Dates stockées en **chaînes ISO** (`created_at`, `updated_at`, `last_made_at`).
- **Design « carnet de cuisine »** : fond crème `#fffdf8` / `#f7f1e7`, texte brun `#2b2118`, accent rouille `#a86a2a`. Serif (Georgia) sur les titres, sans-serif sur le corps. Pas de gradients, pas d'ombres lourdes, bordures fines, coins arrondis ~10 px. Toutes les couleurs passent par les **variables CSS de `:root`** dans `styles.css` — pas de couleurs en dur dans les composants. Difficulté : vert (facile) / ambre (moyen) / rouge (difficile).
- **Mobile-first** : tout part de 360 px, media queries qui montent. Cibles tactiles ≥ 44 px (`--cible`). Vérifier à 360 px ET 1440 px. Contraste AA sur le texte courant.
- **Impression** : `@media print` dans `styles.css` — fiche seule, sans navigation ni boutons, lisible en noir sur blanc.
- **Accessibilité** : boutons iconiques avec `aria-label`, champs de formulaire avec `<label htmlFor>`, navigation au clavier fonctionnelle.
- **Sauvegarde** : export/import JSON complet du carnet (composant `Settings`, fonctions `exportJSON`/`importJSON` de `storage.ts`). C'est la seule sauvegarde — les données ne vivent que dans le localStorage de ce navigateur.
- **Wake Lock** (mode cuisine) : `navigator.wakeLock` avec **repli silencieux** si l'API est absente ou refusée ; toujours libérer le lock à la sortie du mode.
- **Vérification avant de livrer** : `tsc --noEmit` passe, `vitest run` passe, `vite build` passe. Zéro erreur, zéro warning.
