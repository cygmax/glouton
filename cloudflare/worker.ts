/**
 * Worker Cloudflare de Glouton.
 *
 * Deux rôles :
 *  1. Servir le site (build Vite dans ../dist, binding ASSETS) — remplace
 *     l'hébergement GitHub Pages.
 *  2. Une petite API JSON en KV (binding RECETTES) pour synchroniser le carnet :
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

/** Bindings du Worker (définis dans wrangler.toml). Types minimaux, sans @cloudflare/workers-types. */
export type Env = {
  RECETTES: {
    get(key: string): Promise<string | null>;
    put(key: string, value: string): Promise<void>;
  };
  ASSETS?: { fetch(request: Request): Promise<Response> };
  /** Secret optionnel : code d'accès exigé sur /api/* via l'en-tête x-glouton-code. */
  ACCES_CODE?: string;
};

const CLE_KV = "recettes";
const TAILLE_MAX = 5_000_000; // 5 Mo, comme l'import de fichier
const EN_TETE_CODE = "x-glouton-code";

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
    const brut = await env.RECETTES.get(CLE_KV);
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
    await env.RECETTES.put(
      CLE_KV,
      JSON.stringify({ version: 2, modifie_le: new Date().toISOString(), recettes }),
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
