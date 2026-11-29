/**
 * Verrou par mot de passe du Worker Glouton (cloudflare/worker.ts).
 *
 * - Mot de passe : hash PBKDF2-SHA-256 stocké en D1 (table `acces`), jamais en
 *   clair. Posé via cloudflare/definir-mot-de-passe.ts.
 * - Session : cookie `glouton_session = <expiration unix>.<HMAC-SHA-256>`, signé
 *   avec le secret SESSION_SECRET (repli : ACCESS_CODE), vérifié à chaque requête.
 *
 * Module sans dépendance : importé aussi par le script de pose du mot de passe
 * et par les tests.
 */

/**
 * PBKDF2-HMAC-SHA-256 : 100 000 itérations. OWASP recommande 600 000, mais chaque
 * itération consomme du temps CPU compté dans la limite du plan Workers (10 ms
 * sur le plan gratuit) : 600 000 levait une exception « CPU time limit » → 500.
 * Le nombre d'itérations est stocké DANS le hash, donc verifyPassword accepte
 * les anciens hash à 600 000 comme les nouveaux à 100 000.
 */
const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const HASH_BYTES = 32;
/** Durée de validité d'une session : 30 jours. */
export const SESSION_DURATION_MS = 30 * 24 * 3600 * 1000;

const encoder = new TextEncoder();

export function toHex(bytes: Uint8Array): string {
  let out = "";
  for (const o of bytes) out += o.toString(16).padStart(2, "0");
  return out;
}

function fromHex(h: string): Uint8Array {
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** Comparaison en temps constant (évite les attaques temporelles sur la signature). */
function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function pbkdf2(password: string, sel: Uint8Array, iterations: number): Promise<Uint8Array> {
  const storageKey = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: sel as BufferSource, iterations },
    storageKey,
    HASH_BYTES * 8,
  );
  return new Uint8Array(bits);
}

/** Hash stockable en D1 : `pbkdf2$<iterations>$<sel hex>$<hash hex>`. */
export async function hashPassword(password: string, sel?: Uint8Array): Promise<string> {
  const s = sel ?? crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await pbkdf2(password, s, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toHex(s)}$${toHex(hash)}`;
}

/** Vérifie un mot de passe contre un hash stocké (comparaison en temps constant). */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > 10_000_000) return false;
  if (parts[2].length !== SALT_BYTES * 2 || parts[3].length !== HASH_BYTES * 2) {
    return false;
  }
  const hash = await pbkdf2(password, fromHex(parts[2]), iterations);
  return constantTimeEqual(toHex(hash), parts[3].toLowerCase());
}

async function hmacSha256(storageKey: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(storageKey),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return toHex(new Uint8Array(sig));
}

/** Signe une session : `<expire_le en secondes unix>.<HMAC hex>`. */
export async function signerSession(storageKey: string, expiresAtSeconds: number): Promise<string> {
  const sig = await hmacSha256(storageKey, `glouton.session.${expiresAtSeconds}`);
  return `${expiresAtSeconds}.${sig}`;
}

/** Vérifie un cookie de session : signature valide ET date d'expiration dans le futur. */
export async function verifySession(
  value: string,
  storageKey: string,
  nowMs: number = Date.now(),
): Promise<boolean> {
  const i = value.indexOf(".");
  if (i <= 0) return false;
  const expiresAt = Number(value.slice(0, i));
  if (!Number.isInteger(expiresAt) || expiresAt <= 0) return false;
  if (expiresAt * 1000 <= nowMs) return false;
  const sig = value.slice(i + 1);
  const expected = await hmacSha256(storageKey, `glouton.session.${expiresAt}`);
  return constantTimeEqual(sig.toLowerCase(), expected);
}
