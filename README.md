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

## Déployer sur Cloudflare (Worker + D1 + domaine perso)

En plus de Pages, le workflow `.github/workflows/deploy-cloudflare.yml` déploie
le **Worker** `cloudflare/worker.ts` : il sert le build `dist/` en statique et
expose une API `/api/recipes` adossée à une base **D1** (binding `DB`, table
`backup` — une ligne **par utilisateur** — schéma dans `cloudflare/migrations/0001_schema.sql`).
Le worker répond sur **`https://glouton.cygma.store`** (custom domain déclaré dans `wrangler.toml`).
L'authentification est gérée par **Keycloak**, sans secret côté front : le front
(`src/keycloak.ts`, initialisé dans `src/main.tsx` avec `login-required` en contexte
hébergé ; l'app reste ouverte en local et en `file://`) envoie son access token en
`Authorization: Bearer …` ; le Worker vérifie la signature JWT (JWKS, `cloudflare/jwt.ts`)
et isole la sauvegarde par `sub` (user_id en D1). Repli `x-glouton-code` (secret
`ACCESS_CODE`) → bucket partagé `shared`, pour la synchro depuis `file://`.

Mise en place :

0. **Le domaine `cygma.store` doit être une zone active sur ton compte Cloudflare**
   (Websites → Add a site → `cygma.store`, puis les nameservers Cloudflare chez le
   registrar). C'est Cloudflare qui terminera le SSL (certificat automatique).
1. `npx wrangler d1 create glouton` → copier le `database_id` dans `cloudflare/wrangler.toml`,
   puis `npx wrangler d1 migrations apply glouton --remote --config cloudflare/wrangler.toml`
   (le `--config` est requis hors du dossier `cloudflare/` ; le CI l'utilise aussi, idempotent).
2. (optionnel) `npx wrangler secret put ACCESS_CODE` pour le repli par en-tête `x-glouton-code` (bucket `shared`, ex. synchro depuis `file://`). L'auth principale est le Bearer JWT Keycloak vérifié par le Worker (`[vars]` `KEYCLOAK_ISSUER`/`KEYCLOAK_CLIENT_ID`).
3. Secrets GitHub `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` (Settings → Secrets and
   variables → Actions). Le token doit avoir **Workers Scripts: Edit** et **Workers D1: Edit**
   (le modèle « Edit Cloudflare Workers » convient ; Account ID : visible
   dans le tableau de bord Cloudflare ou via `npx wrangler whoami`).
4. Chaque push sur `main` déploie : `tsc` → `vitest` → `build:pwa` → préflight (secrets +
   id D1 présents, messages d'erreur explicites) → migrations D1 → `wrangler deploy`.

Vérification : `curl https://glouton.cygma.store/api/health` → `{"ok":true,…}`.

**Les données vont dans D1 automatiquement** : quand l'app est servie par le Worker
(elle le reconnaît à son `/api/health`), la synchro s'active toute seule sur
`https://glouton.cygma.store` — chaque modification est écrite en D1 via
`PUT /api/recipes`, et le carnet distant est récupéré à l'ouverture. Sur GitHub
Pages ou en `file://`, l'app reste 100 % locale. Si `ACCESS_CODE` est posé, le code
se règle une fois dans **Réglages → Synchronisation Cloudflare** (persisté en local).

Variante apex (`https://cygma.store` directement) : dans `wrangler.toml`, remplace le
pattern par `cygma.store/*` (possible car la zone est chez Cloudflare ; supprimer d'abord
tout CNAME existant sur l'apex). Une fois le domaine perso confirmé, tu peux poser
`workers_dev = false` pour couper l'URL `*.workers.dev`.

Si le workflow échoue, lis les lignes `✘ [ERROR]` dans l'onglet **Actions** : « secrets
manquants » ou « id D1 placeholder » = refaire les étapes 1–3 ; « Authentication failed »
= token invalide ou sans la permission D1 ; « zone not found » = étape 0 pas faite ;
« 401/403 » côté app = mauvais `ACCESS_CODE`.

Dev local du worker : `npm run dev:cloud` (ou `deno run -A npm:wrangler@4 dev --config cloudflare/wrangler.toml`).
Côté app, la synchro se règle dans **Réglages → Synchronisation Cloudflare** (URL
du worker + code). L'app reste **local-first** : le serveur n'est qu'une
sauvegarde/synchro, tout marche hors-ligne.

## Structure

```
glouton.html             l'app complète en un fichier (double-clic)
index.html               entrée de DÉVELOPPEMENT (ne pas ouvrir directement)
assembler.py             fabrique glouton.html
vite.config.ts           config normale (dev, build, tests)
vite.config.file.ts      config du fichier unique (script iife)
src/
  types.ts               les types du domaine (Recipe, Ingredient, Category…)
  storage.ts             dépôt localStorage + export/import JSON
  data/demo.ts           les 3 recettes chargées au premier lancement
  lib/
    search.ts           normalisation accents/casse, correspondance
    portions.ts          mise à l'échelle + arrondi lisible
    shopping.ts          agrégation de la liste de courses
    format.ts            durées et quantités en français
    draws.ts            « qu'est-ce qu'on mange ce soir ? »
  components/
    RecipeBook.tsx       liste, recherche, filtres, tris
    RecipeDetail.tsx     la fiche détaillée
    RecipeForm.tsx       ajout / modification
    CookingMode.tsx      plein écran, étape par étape
    ListeCourses.tsx     agrégation et cases à cocher
    QuoiCeSoir.tsx       le tirage du soir
    Reglages.tsx         export / import
  styles.css             thème « carnet », mobile-first, styles d'impression
```

## Les données

Stockées sous la clé `glouton.recettes.v2` du `localStorage` (l'ancienne clé
`v1` est migrée automatiquement).

**À savoir :** par défaut le carnet est propre à **cet appareil et à ce navigateur**.
Une recette ajoutée sur le téléphone n'apparaîtra pas sur l'ordinateur, et vider
les données du navigateur efface tout. Deux parades : l'export JSON (Réglages), ou
la **synchronisation Cloudflare** (Réglages → Synchronisation Cloudflare) qui pousse
le carnet vers le Worker après chaque modification et le récupère au démarrage.
L'export JSON (Réglages) reste le moyen de transporter ou de sauvegarder le
carnet **à la main** (fichier).

## Hors périmètre de cette version

Pas de compte, pas de synchronisation, pas de photos, pas de conversion
d'unités, pas de valeurs nutritionnelles, pas de mode hors-ligne (service worker).