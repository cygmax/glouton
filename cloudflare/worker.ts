/**
 * Worker Cloudflare de Glouton.
 *
 * Deux rôles :
 *  1. Servir le site (build Vite dans ../dist, binding ASSETS) — remplace
 *     l'hébergement GitHub Pages.
 *  2. Une petite API JSON adossée à D1 (binding DB, table `sauvegarde`) pour
 *     synchroniser le carnet :
 *       GET  /api/sante      → { ok: true } (sonde, publique)
 *       GET  /api/recettes   → la sauvegarde du carnet (enveloppe versionnée)
 *       PUT  /api/recettes   → remplace la sauvegarde (corps validé comme un import)
 *
 * Si le secret ACCES_CODE est posé (wrangler secret put ACCES_CODE), toutes les
 * routes /api/* (sauf /api/sante) exigent l'en-tête `x-glouton-code`.
 *
 * L'app reste « local-first » : le cloud n'est qu'une sauvegarde/synchro
 * optionnelle, jamais une dépendance.
 */
import { importerJSON } from "../src/storage.ts";
import type { Recette } from "../src/types.ts";

/** Statement D1 : `bind()` renvoie un nouveau statement, `first`/`run` l'exécutent. */
export type StatementD1 = {
  bind(...args: unknown[]): StatementD1;
  first<T = unknown>(): Promise<T | null>;
  run(): Promise<unknown>;
};

/** Bindings du Worker (définis dans wrangler.toml). Types minimaux, sans @cloudflare/workers-types. */
export type Env = {
  /** Base D1 (SQLite managé). On ne garde qu'une ligne : la sauvegarde JSON du carnet. */
  DB: { prepare(sql: string): StatementD1 };
  ASSETS?: { fetch(request: Request): Promise<Response> };
  /** Secret optionnel : code d'accès exigé sur /api/* via l'en-tête x-glouton-code. */
  ACCES_CODE?: string;
};

const TAILLE_MAX = 5_000_000; // 5 Mo, comme l'import de fichier
const EN_TETE_CODE = "x-glouton-code";

/** Sécurité : le schéma existe même si les migrations D1 n'ont pas été appliquées. */
async function assurerSchema(env: Env): Promise<void> {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS sauvegarde (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL, modifie_le TEXT NOT NULL)",
  ).run();
}

async function lireSauvegarde(env: Env): Promise<string | null> {
  await assurerSchema(env);
  const ligne = await env.DB.prepare("SELECT json FROM sauvegarde WHERE id = 1").first<{
    json: string;
  }>();
  return ligne?.json ?? null;
}

async function ecrireSauvegarde(env: Env, json: string, modifieLe: string): Promise<void> {
  await assurerSchema(env);
  await env.DB.prepare(
    "INSERT INTO sauvegarde (id, json, modifie_le) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json, modifie_le = excluded.modifie_le",
  )
    .bind(json, modifieLe)
    .run();
}

function cors(): Record<string, string> {
  // Le code d'accès (s'il est posé) protège l'API ; CORS ouvert permet aussi à
  // la version « fichier unique » (file://) de se synchroniser.
  return {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, PUT, OPTIONS",
    "access-control-allow-headers": "content-type, x-glouton-code",
  };
}

function json(data: unknown, statut = 200): Response {
  return new Response(JSON.stringify(data), {
    status: statut,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...cors(),
    },
  });
}

function autorise(request: Request, env: Env): boolean {
  if (!env.ACCES_CODE) return true;
  return request.headers.get(EN_TETE_CODE) === env.ACCES_CODE;
}

async function gererApi(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors() });
  }

  if (url.pathname === "/api/sante") {
    return json({ ok: true, service: "glouton", version: 2 });
  }

  if (!autorise(request, env)) {
    return json({ erreur: "Code d'accès invalide ou manquant." }, 401);
  }

  if (url.pathname === "/api/recettes" && request.method === "GET") {
    const brut = await lireSauvegarde(env);
    if (brut === null) return json({ version: 2, recettes: [] });
    try {
      return json(JSON.parse(brut));
    } catch {
      return json({ erreur: "Sauvegarde illisible côté serveur." }, 500);
    }
  }

  if (url.pathname === "/api/recettes" && request.method === "PUT") {
    const texte = await request.text();
    if (texte.length > TAILLE_MAX) {
      return json({ erreur: "Corps trop volumineux (5 Mo max)." }, 413);
    }
    let recettes: Recette[];
    try {
      recettes = importerJSON(texte); // même validation qu'un import de fichier
    } catch (e) {
      return json({ erreur: e instanceof Error ? e.message : "JSON invalide." }, 400);
    }
    await ecrireSauvegarde(
      env,
      JSON.stringify({ version: 2, modifie_le: new Date().toISOString(), recettes }),
      new Date().toISOString(),
    );
    return json({ ok: true, total: recettes.length });
  }

  return json({ erreur: "Route inconnue." }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return await gererApi(request, env, url);
    // Le reste est servi depuis les assets (build Vite). L'app utilise le
    // routage par hash (#/…), donc aucune route profonde côté serveur.
    if (env.ASSETS) return await env.ASSETS.fetch(request);
    return new Response("Glouton : assets absents — lancer `npm run build:pwa` avant le deploy.", {
      status: 503,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  },
};
