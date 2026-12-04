/**
 * Vérification des access tokens Keycloak (JWT RS256) côté Worker.
 *
 * Principe : le front n'a AUCUN secret. Keycloak signe chaque access token
 * avec sa clé privée ; le Worker vérifie la signature avec la clé PUBLIQUE
 * du realm (JWKS, endpoint public `…/protocol/openid-connect/certs`), puis
 * contrôle les claims (iss, aud, exp, nbf). Un token valide prouve que
 * Keycloak l'a émis pour ce client — impossible à forger sans la clé privée.
 *
 * Module sans dépendance (WebCrypto natif des Workers), testé dans
 * tests/jwt.test.ts avec une paire de clés générée à la volée.
 */

export type JwtOptions = {
  /** Issuer Keycloak, ex. https://auth.konf.sh/realms/cygma (claim `iss`). */
  issuer: string;
  /** clientId Keycloak attendu dans `aud` (ou `azp`). */
  clientId: string;
  /** fetch injectable pour les tests. */
  fetchImpl?: typeof fetch;
  /** Horloge injectable pour les tests (ms). */
  now?: () => number;
};

type Jwk = { kid?: string; kty: string; n: string; e: string; alg?: string; use?: string };

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function base64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Cache JWKS par issuer (les clés Keycloak tournent rarement ; re-fetch si `kid` inconnu). */
const jwksCache = new Map<string, Jwk[]>();

/** Vide le cache JWKS (tests). */
export function clearJwksCache(): void {
  jwksCache.clear();
}

async function fetchJwks(issuer: string, fetchImpl: typeof fetch): Promise<Jwk[]> {
  const cached = jwksCache.get(issuer);
  if (cached) return cached;
  const res = await fetchImpl(`${issuer}/protocol/openid-connect/certs`);
  if (!res.ok) throw new Error(`JWKS illisible (HTTP ${res.status})`);
  const data = (await res.json()) as { keys?: Jwk[] };
  const keys = Array.isArray(data.keys) ? data.keys.filter((k) => k.kty === "RSA") : [];
  jwksCache.set(issuer, keys);
  return keys;
}

/**
 * Vérifie un access token JWT (RS256) et renvoie ses claims, ou null si
 * invalide (signature, issuer, audience, expiration, algorithme non RS256…).
 */
export async function verifyAccessToken(
  token: string,
  opts: JwtOptions,
): Promise<Record<string, unknown> | null> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const header = JSON.parse(decoder.decode(base64urlToBytes(parts[0]))) as {
      alg?: unknown;
      kid?: unknown;
    };
    if (header.alg !== "RS256" || typeof header.kid !== "string") return null;
    const claims = JSON.parse(decoder.decode(base64urlToBytes(parts[1]))) as Record<string, unknown>;

    // Signature d'abord : on ne lit les claims que si le token est authentique.
    let keys = await fetchJwks(opts.issuer, fetchImpl);
    let jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) {
      // Rotation de clé Keycloak : re-fetch une fois avant d'abandonner.
      jwksCache.delete(opts.issuer);
      keys = await fetchJwks(opts.issuer, fetchImpl);
      jwk = keys.find((k) => k.kid === header.kid);
    }
    if (!jwk) return null;
    const key = await crypto.subtle.importKey(
      "jwk",
      jwk as JsonWebKey,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const signatureOk = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      base64urlToBytes(parts[2]),
      encoder.encode(`${parts[0]}.${parts[1]}`),
    );
    if (!signatureOk) return null;

    // Claims ensuite.
    const now = (opts.now ?? Date.now)() / 1000;
    if (claims.iss !== opts.issuer) return null;
    const aud = claims.aud;
    const audOk =
      typeof aud === "string" ? aud === opts.clientId : Array.isArray(aud) && aud.includes(opts.clientId);
    // Keycloak met le client demandeur dans `azp` et souvent `aud: "account"`
    // (pas le clientId) : le token est valide si le client est dans `aud` OU `azp`.
    const azpOk = claims.azp === opts.clientId;
    if (!audOk && !azpOk) return null;
    if (typeof claims.exp !== "number" || claims.exp <= now) return null;
    if (typeof claims.nbf === "number" && claims.nbf > now + 60) return null;
    return claims;
  } catch {
    return null;
  }
}
