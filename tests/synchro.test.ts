import { describe, it, expect, vi, afterEach } from "vitest";
import {
  CLE_CLOUD,
  CLE_SUPPRESSIONS,
  ajouterSuppression,
  detecterOrigineWorker,
  ecrireConfigCloud,
  ecrireSuppressions,
  fusionnerSuppressions,
  lireConfigCloud,
  lireSuppressions,
  pousserVersCloud,
  pruneSuppressions,
  tirerDepuisCloud,
  type ConfigCloud,
} from "../src/lib/synchro.ts";
import { recetteTest } from "./testutils.ts";

function mockLocalStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  } as Storage;
}

const cfg: ConfigCloud = { url: "https://glouton.test/", code: "code-secret", actif: true };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("config cloud (localStorage)", () => {
  it("rien de stocké → null ; aller-retour ; JSON corrompu → null", () => {
    vi.stubGlobal("localStorage", mockLocalStorage());
    expect(lireConfigCloud()).toBeNull();
    ecrireConfigCloud(cfg);
    expect(lireConfigCloud()).toEqual({ url: "https://glouton.test/", code: "code-secret", actif: true });
    localStorage.setItem(CLE_CLOUD, "{cassé");
    expect(lireConfigCloud()).toBeNull();
  });
});

describe("pousserVersCloud", () => {
  it("PUT /api/recettes avec le code en en-tête, carnet + tombstones en enveloppe ; URL sans slash final", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, total: 1 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const total = await pousserVersCloud(cfg, [recetteTest("r1")], [
      { id: "r9", supprime_le: "2026-11-28T00:00:00.000Z" },
    ]);
    expect(total).toBe(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://glouton.test/api/recettes"); // slash final nettoyé
    expect(init.method).toBe("PUT");
    const headers = init.headers as Record<string, string>;
    expect(headers["x-glouton-code"]).toBe("code-secret");
    const body = JSON.parse(String(init.body));
    expect(body.version).toBe(2);
    expect(body.recettes).toHaveLength(1);
    expect(body.supprimes).toEqual([{ id: "r9", supprime_le: "2026-11-28T00:00:00.000Z" }]);
  });

  it("erreur HTTP → throw avec le message du serveur", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ erreur: "Code d'accès invalide ou manquant." }), { status: 401 }),
      ),
    );
    await expect(pousserVersCloud(cfg, [])).rejects.toThrow("Code d'accès invalide");
  });

  it("sans code configuré, l'en-tête n'est pas envoyé", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, total: 0 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await pousserVersCloud({ ...cfg, code: "" }, []);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>)["x-glouton-code"]).toBeUndefined();
  });
});

describe("tirerDepuisCloud", () => {
  it("GET /api/recettes, valide la réponse comme un import et rend recettes + tombstones", async () => {
    const r = recetteTest("r1");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            version: 2,
            modifie_le: "2026-11-28T10:00:00.000Z",
            recettes: [r],
            supprimes: [{ id: "r8", supprime_le: "2026-11-27T00:00:00.000Z" }, { id: 42 }],
          }),
          { status: 200 },
        ),
      ),
    );
    const distante = await tirerDepuisCloud(cfg);
    expect(distante.recettes).toHaveLength(1);
    expect(distante.recettes[0].id).toBe("r1");
    expect(distante.recettes[0].etapes[0].texte).toBe("chauffer");
    expect(distante.supprimes).toEqual([{ id: "r8", supprime_le: "2026-11-27T00:00:00.000Z" }]);
    expect(distante.modifie_le).toBe("2026-11-28T10:00:00.000Z");
  });

  it("réponse illisible → erreur explicite", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("pas du json", { status: 200 })));
    await expect(tirerDepuisCloud(cfg)).rejects.toThrow("illisible");
  });

  it("erreur HTTP → throw avec le statut", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 500, statusText: "Server Error" })));
    await expect(tirerDepuisCloud(cfg)).rejects.toThrow("500");
  });
});

describe("tombstones de suppression (localStorage)", () => {
  it("lire/ecrire + ajout + fusion + prune", () => {
    vi.stubGlobal("localStorage", mockLocalStorage());
    expect(lireSuppressions()).toEqual([]);
    const t1 = ajouterSuppression([], "r1", new Date("2026-11-01T00:00:00.000Z"));
    expect(t1).toEqual([{ id: "r1", supprime_le: "2026-11-01T00:00:00.000Z" }]);
    ecrireSuppressions(t1);
    expect(lireSuppressions()).toEqual(t1);

    // fusion : par id, la date la plus récente gagne
    const fusionnee = fusionnerSuppressions(t1, [
      { id: "r1", supprime_le: "2026-11-20T00:00:00.000Z" },
      { id: "r2", supprime_le: "2026-11-15T00:00:00.000Z" },
    ]);
    expect(fusionnee).toEqual([
      { id: "r2", supprime_le: "2026-11-15T00:00:00.000Z" },
      { id: "r1", supprime_le: "2026-11-20T00:00:00.000Z" },
    ]);

    // prune : tombstone vieille de plus de 90 jours supprimée
    const maintenant = Date.parse("2026-11-28T12:00:00.000Z");
    const pruned = pruneSuppressions(
      [
        { id: "vieux", supprime_le: "2026-01-01T00:00:00.000Z" },
        { id: "recent", supprime_le: "2026-11-20T00:00:00.000Z" },
      ],
      maintenant,
    );
    expect(pruned).toEqual([{ id: "recent", supprime_le: "2026-11-20T00:00:00.000Z" }]);

    // JSON corrompu → liste vide
    localStorage.setItem(CLE_SUPPRESSIONS, "{cassé");
    expect(lireSuppressions()).toEqual([]);
  });
});

describe("detecterOrigineWorker", () => {
  it("renvoie une config active quand /api/sante répond Glouton sur l'origine courante", async () => {
    vi.stubGlobal("location", { origin: "https://glouton.cygma.store", protocol: "https:" });
    const fetchMock = vi.fn(
      async (_url: string | URL | Request) =>
        new Response(JSON.stringify({ ok: true, service: "glouton", version: 2 }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const detectee = await detecterOrigineWorker();
    expect(detectee).toEqual({ url: "https://glouton.cygma.store", code: "", actif: true });
    expect(fetchMock.mock.calls[0][0]).toBe("https://glouton.cygma.store/api/sante");
  });

  it("renvoie null sur file:// sans appeler fetch (fichier unique reste local)", async () => {
    vi.stubGlobal("location", { origin: "null", protocol: "file:" });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await detecterOrigineWorker()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("renvoie null si l'origine ne répond pas Glouton (ex. GitHub Pages)", async () => {
    vi.stubGlobal("location", { origin: "https://cygma.github.io", protocol: "https:" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("404", { status: 404 })));
    expect(await detecterOrigineWorker()).toBeNull();
  });

  it("renvoie null si le réseau échoue", async () => {
    vi.stubGlobal("location", { origin: "https://x.test", protocol: "https:" });
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("réseau coupé");
    }));
    expect(await detecterOrigineWorker()).toBeNull();
  });
});
