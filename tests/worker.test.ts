import { describe, it, expect } from "vitest";
import worker, { type Env, type StatementD1 } from "../cloudflare/worker.ts";
import { exporterJSON } from "../src/storage.ts";
import { recetteTest } from "./testutils.ts";

/** D1 en mémoire : une table `sauvegarde` à une ligne, pilotée par le SQL du worker. */
function dbMemoire() {
  let ligne: { json: string; modifie_le: string } | null = null;
  function statement(sql: string, args: unknown[]): StatementD1 {
    return {
      bind(...a: unknown[]) {
        return statement(sql, a);
      },
      async first<T = unknown>(): Promise<T | null> {
        if (sql.startsWith("SELECT json FROM sauvegarde")) {
          return (ligne ? { json: ligne.json } : null) as T;
        }
        return null;
      },
      async run(): Promise<unknown> {
        if (sql.startsWith("CREATE TABLE")) return { success: true };
        if (sql.startsWith("INSERT INTO sauvegarde")) {
          ligne = { json: String(args[0]), modifie_le: String(args[1]) };
          return { success: true };
        }
        throw new Error(`SQL inattendu dans le mock : ${sql}`);
      },
    };
  }
  return {
    prepare(sql: string) {
      return statement(sql, []);
    },
    _ligne: () => ligne,
  };
}

function env(extra: Partial<Env> = {}): Env {
  return {
    DB: dbMemoire(),
    ACCES_CODE: "code-secret",
    ASSETS: {
      fetch: async () =>
        new Response("<html>site</html>", { headers: { "content-type": "text/html" } }),
    },
    ...extra,
  };
}

function requete(path: string, init: RequestInit = {}, e: Env = env()): Promise<Response> {
  return worker.fetch(new Request(`https://glouton.test${path}`, init), e);
}

const CODE = { "x-glouton-code": "code-secret" };

describe("Worker — API", () => {
  it("GET /api/sante est public et répond ok", async () => {
    const res = await requete("/api/sante");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, service: "glouton" });
  });

  it("GET /api/recettes sans code → 401 ; avec mauvais code → 401", async () => {
    expect((await requete("/api/recettes")).status).toBe(401);
    expect((await requete("/api/recettes", { headers: { "x-glouton-code": "faux" } })).status).toBe(401);
  });

  it("GET /api/recettes avec le bon code → enveloppe v2 vide au départ", async () => {
    const res = await requete("/api/recettes", { headers: CODE });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ version: 2, recettes: [] });
  });

  it("PUT valide → 200, puis GET rend les recettes (étapes en Etape[])", async () => {
    const e = env();
    const r = recetteTest("r1");
    const res = await requete(
      "/api/recettes",
      { method: "PUT", headers: { ...CODE, "content-type": "application/json" }, body: exporterJSON([r]) },
      e,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, total: 1 });

    const relu = await requete("/api/recettes", { headers: CODE }, e);
    const data = (await relu.json()) as { version: number; recettes: unknown[] };
    expect(data.version).toBe(2);
    expect(data.recettes).toHaveLength(1);
    const recette = data.recettes[0] as typeof r;
    expect(recette.titre).toBe("r1");
    expect(recette.etapes[0]).toMatchObject({ texte: "chauffer", groupe: null, minuteur: null });
  });

  it("PUT accepte l'ancien format v1 (étapes en texte) et le migre", async () => {
    const e = env();
    const ancienne = {
      titre: "Soupe",
      ingredients: [{ nom: "eau" }],
      etapes: ["chauffer"],
      durees_etapes: [10],
      categorie: "plat",
      difficulte: "facile",
    };
    const res = await requete(
      "/api/recettes",
      { method: "PUT", headers: { ...CODE, "content-type": "application/json" }, body: JSON.stringify([ancienne]) },
      e,
    );
    expect(res.status).toBe(200);
    const relu = (await (await requete("/api/recettes", { headers: CODE }, e)).json()) as {
      recettes: { etapes: { texte: string; minuteur: number | null }[] }[];
    };
    expect(relu.recettes[0].etapes[0]).toMatchObject({ texte: "chauffer", minuteur: 10 });
  });

  it("PUT avec tombstones → GET les rend ; entrées invalides filtrées", async () => {
    const e = env();
    const body = JSON.stringify({
      version: 2,
      recettes: [],
      supprimes: [
        { id: "r1", supprime_le: "2026-11-28T00:00:00.000Z" },
        { id: 42 },
        "x",
        { id: "", supprime_le: "2026-11-28T00:00:00.000Z" },
      ],
    });
    const res = await requete(
      "/api/recettes",
      { method: "PUT", headers: { ...CODE, "content-type": "application/json" }, body },
      e,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, total: 0, supprimes: 1 });
    const relu = (await (await requete("/api/recettes", { headers: CODE }, e)).json()) as {
      supprimes: unknown[];
    };
    expect(relu.supprimes).toEqual([{ id: "r1", supprime_le: "2026-11-28T00:00:00.000Z" }]);
  });

  it("PUT sans code → 401 ; JSON invalide → 400 ; trop volumineux → 413", async () => {
    expect(
      (await requete("/api/recettes", { method: "PUT", body: "{}" })).status,
    ).toBe(401);
    expect(
      (await requete("/api/recettes", {
        method: "PUT",
        headers: { ...CODE, "content-type": "application/json" },
        body: "pas du json",
      })).status,
    ).toBe(400);
    expect(
      (await requete("/api/recettes", {
        method: "PUT",
        headers: { ...CODE, "content-type": "application/json" },
        body: " ".repeat(6_000_000),
      })).status,
    ).toBe(413);
  });

  it("route /api inconnue → 404 ; OPTIONS → 204 (CORS)", async () => {
    expect((await requete("/api/xxx", { headers: CODE })).status).toBe(404);
    const res = await requete("/api/recettes", { method: "OPTIONS" });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
  });

  it("sans ACCES_CODE posé, l'API est ouverte", async () => {
    const e = env({ ACCES_CODE: undefined });
    const res = await requete("/api/recettes", {}, e);
    expect(res.status).toBe(200);
  });
});

describe("Worker — assets", () => {
  it("les chemins hors /api/ sont servis depuis ASSETS", async () => {
    const res = await requete("/");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("<html>");
  });

  it("sans binding ASSETS → 503 explicite", async () => {
    const res = await requete("/", {}, env({ ASSETS: undefined }));
    expect(res.status).toBe(503);
  });
});
