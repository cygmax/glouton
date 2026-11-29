import { describe, it, expect } from "vitest";
import worker, { type Env, type D1Statement } from "../cloudflare/worker.ts";
import { exportJSON } from "../src/storage.ts";
import { recipeTest } from "./testutils.ts";

/** D1 en mémoire : une table `backup` à une ligne. */
function inMemoryDb() {
  let ligne: { json: string; updated_at: string } | null = null;
  function statement(sql: string, args: unknown[]): D1Statement {
    return {
      bind(...a: unknown[]) {
        return statement(sql, a);
      },
      async first<T = unknown>(): Promise<T | null> {
        if (sql.startsWith("SELECT json FROM backup")) {
          return (ligne ? { json: ligne.json } : null) as T;
        }
        return null;
      },
      async run(): Promise<unknown> {
        if (sql.startsWith("CREATE TABLE")) return { success: true };
        if (sql.startsWith("INSERT INTO backup")) {
          ligne = { json: String(args[0]), updated_at: String(args[1]) };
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
    _row: () => ligne,
  };
}

function env(extra: Partial<Env> = {}): Env {
  return {
    DB: inMemoryDb(),
    ACCESS_CODE: "code-secret",
    ASSETS: {
      fetch: async () =>
        new Response("<html>site</html>", { headers: { "content-type": "text/html" } }),
    },
    ...extra,
  };
}

function query(path: string, init: RequestInit = {}, e: Env = env()): Promise<Response> {
  return worker.fetch(new Request(`https://glouton.test${path}`, init), e);
}

const CODE = { "x-glouton-code": "code-secret" };

describe("Worker — API", () => {
  it("GET /api/health est public et répond ok (version 5, sans champ locked)", async () => {
    const res = await query("/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, service: "glouton", version: 5 });
  });

  it("GET /api/recipes sans code → 401 ; avec mauvais code → 401", async () => {
    expect((await query("/api/recipes")).status).toBe(401);
    expect((await query("/api/recipes", { headers: { "x-glouton-code": "faux" } })).status).toBe(401);
  });

  it("GET /api/recipes avec le bon code → enveloppe v3 vide au départ", async () => {
    const res = await query("/api/recipes", { headers: CODE });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ version: 3, recipes: [] });
  });

  it("PUT valide → 200, puis GET rend les recettes (étapes en Etape[])", async () => {
    const e = env();
    const r = recipeTest("r1");
    const res = await query(
      "/api/recipes",
      { method: "PUT", headers: { ...CODE, "content-type": "application/json" }, body: exportJSON([r]) },
      e,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, total: 1 });

    const reread = await query("/api/recipes", { headers: CODE }, e);
    const data = (await reread.json()) as { version: number; recipes: unknown[] };
    expect(data.version).toBe(3);
    expect(data.recipes).toHaveLength(1);
    const recipe = data.recipes[0] as typeof r;
    expect(recipe.title).toBe("r1");
    expect(recipe.steps[0]).toMatchObject({ text: "chauffer", group: null, timer: null });
  });

  it("PUT accepte l'ancien format v1 français (champs + enum + étapes en texte) et le migre", async () => {
    const e = env();
    // Clés françaises historiques, volontairement en dur (test de rétrocompatibilité).
    const old = {
      titre: "Soupe",
      ingredients: [{ nom: "eau" }],
      etapes: ["chauffer"],
      durees_etapes: [10],
      categorie: "plat",
      difficulte: "facile",
    };
    const res = await query(
      "/api/recipes",
      { method: "PUT", headers: { ...CODE, "content-type": "application/json" }, body: JSON.stringify([old]) },
      e,
    );
    expect(res.status).toBe(200);
    const reread = (await (await query("/api/recipes", { headers: CODE }, e)).json()) as {
      recipes: { category: string; difficulty: string; steps: { text: string; timer: number | null }[] }[];
    };
    expect(reread.recipes[0].category).toBe("main");
    expect(reread.recipes[0].difficulty).toBe("easy");
    expect(reread.recipes[0].steps[0]).toMatchObject({ text: "chauffer", timer: 10 });
  });

  it("PUT accepte l'ancienne enveloppe française (recettes/supprimes/modifie_le) et la normalise en v3", async () => {
    const e = env();
    const body = JSON.stringify({
      version: 2,
      modifie_le: "2026-11-28T00:00:00.000Z",
      recettes: [{ titre: "Soupe", ingredients: [{ nom: "eau" }], etapes: ["chauffer"], categorie: "plat", difficulte: "facile" }],
      supprimes: [{ id: "r1", supprime_le: "2026-11-28T00:00:00.000Z" }],
    });
    const res = await query(
      "/api/recipes",
      { method: "PUT", headers: { ...CODE, "content-type": "application/json" }, body },
      e,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, total: 1, deleted: 1 });
    const reread = (await (await query("/api/recipes", { headers: CODE }, e)).json()) as {
      version: number;
      updated_at: string;
      recipes: { title: string }[];
      deleted: { id: string; deleted_at: string }[];
    };
    expect(reread.version).toBe(3);
    expect(reread.updated_at).toBeTruthy();
    expect(reread.recipes[0].title).toBe("Soupe");
    expect(reread.deleted).toEqual([{ id: "r1", deleted_at: "2026-11-28T00:00:00.000Z" }]);
  });

  it("PUT avec tombstones (deleted) → GET les rend ; entrées invalides filtrées", async () => {
    const e = env();
    const body = JSON.stringify({
      version: 3,
      recipes: [],
      deleted: [
        { id: "r1", deleted_at: "2026-11-28T00:00:00.000Z" },
        { id: 42 },
        "x",
        { id: "", deleted_at: "2026-11-28T00:00:00.000Z" },
      ],
    });
    const res = await query(
      "/api/recipes",
      { method: "PUT", headers: { ...CODE, "content-type": "application/json" }, body },
      e,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, total: 0, deleted: 1 });
    const reread = (await (await query("/api/recipes", { headers: CODE }, e)).json()) as {
      deleted: unknown[];
    };
    expect(reread.deleted).toEqual([{ id: "r1", deleted_at: "2026-11-28T00:00:00.000Z" }]);
  });

  it("PUT : une recette dont l'id est dans deleted est retirée du stockage (jamais ressuscitée au GET)", async () => {
    const e = env();
    const body = JSON.stringify({
      version: 3,
      recipes: [recipeTest("r1")],
      deleted: [{ id: "r1", deleted_at: "2026-11-29T00:00:00.000Z" }],
    });
    const res = await query(
      "/api/recipes",
      { method: "PUT", headers: { ...CODE, "content-type": "application/json" }, body },
      e,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, total: 0, deleted: 1 });
    const reread = (await (await query("/api/recipes", { headers: CODE }, e)).json()) as {
      recipes: unknown[];
      deleted: unknown[];
    };
    expect(reread.recipes).toEqual([]);
    expect(reread.deleted).toEqual([{ id: "r1", deleted_at: "2026-11-29T00:00:00.000Z" }]);
  });

  it("PUT sans code → 401 ; JSON invalide → 400 ; trop volumineux → 413", async () => {
    expect(
      (await query("/api/recipes", { method: "PUT", body: "{}" })).status,
    ).toBe(401);
    expect(
      (await query("/api/recipes", {
        method: "PUT",
        headers: { ...CODE, "content-type": "application/json" },
        body: "pas du json",
      })).status,
    ).toBe(400);
    expect(
      (await query("/api/recipes", {
        method: "PUT",
        headers: { ...CODE, "content-type": "application/json" },
        body: " ".repeat(6_000_000),
      })).status,
    ).toBe(413);
  });

  it("route /api inconnue → 404 ; OPTIONS → 204 (CORS)", async () => {
    expect((await query("/api/xxx", { headers: CODE })).status).toBe(404);
    const res = await query("/api/recipes", { method: "OPTIONS" });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
  });

  it("sans ACCESS_CODE posé, l'API est ouverte", async () => {
    const e = env({ ACCESS_CODE: undefined });
    const res = await query("/api/recipes", {}, e);
    expect(res.status).toBe(200);
  });

  it("une exception interne → 500 JSON avec le message (lisible côté client)", async () => {
    const e = env({
      DB: {
        prepare: () => {
          throw new Error("D1 en carafe");
        },
      },
    });
    const res = await query("/api/recipes", { headers: CODE }, e);
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ error: expect.stringContaining("D1 en carafe") });
  });
});

describe("Worker — assets", () => {
  it("les chemins hors /api/ sont servis depuis ASSETS", async () => {
    const res = await query("/");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("<html>");
  });

  it("sans binding ASSETS → 503 explicite", async () => {
    const res = await query("/", {}, env({ ASSETS: undefined }));
    expect(res.status).toBe(503);
  });
});

