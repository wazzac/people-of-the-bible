// Saved maps: shared helpers for the Cloudflare Pages Functions in functions/.
// A saved map is one JSON value in Workers KV (binding MAPS), keyed by a UUID.
// Whoever creates a map gets a secret edit key; KV keeps only its SHA-256 hash,
// so a map can be overwritten only by a browser that holds the key.

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const KV_PREFIX = "map:";
const MAX_BODY = 100 * 1024;   // bytes; a full map of both testaments is ~25 KB
const MAX_PINS = 2000;
const MAX_CATS = 60;
const ID_RE = /^[A-Za-z0-9_-]{1,48}$/;

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export const kvKey = id => KV_PREFIX + id;

export function noStore(env) {
  return env && env.MAPS ? null : json({ error: "Saving maps is not set up on this server." }, 503);
}

const toHex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");

export async function hashKey(key) {
  return toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)));
}

export function newEditKey() {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// same-length comparison that doesn't stop at the first difference
export function sameHash(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Reads and checks the request body. Returns { data } or { error }.
// Only the known shape is kept: anything else in the body is dropped.
export async function readMap(request) {
  const text = await request.text();
  if (text.length > MAX_BODY) return { error: "That map is too large to save." };
  let body;
  try { body = JSON.parse(text); } catch { return { error: "The map could not be read." }; }
  if (!body || typeof body !== "object") return { error: "The map could not be read." };

  const testament = body.testament === "ot" ? "ot" : "nt";
  const maps = {};
  for (const t of ["nt", "ot"]) {
    const m = body.maps && body.maps[t];
    if (!m || typeof m !== "object") continue;
    const out = { layout: m.layout === "structured" ? "structured" : "default", pins: {} };
    const pins = m.pins && typeof m.pins === "object" ? Object.entries(m.pins) : [];
    if (pins.length > MAX_PINS) return { error: "That map has too many pinned figures." };
    for (const [id, p] of pins) {
      if (!ID_RE.test(id) || !Array.isArray(p) || p.length !== 2) continue;
      const [x, y] = p.map(Number);
      if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1e6 || Math.abs(y) > 1e6) continue;
      out.pins[id] = [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    }
    if (Array.isArray(m.cats)) {
      out.cats = m.cats.filter(c => typeof c === "string" && ID_RE.test(c)).slice(0, MAX_CATS);
    }
    maps[t] = out;
  }
  if (!Object.keys(maps).length) return { error: "There is nothing to save." };
  return { data: { v: 1, testament, maps } };
}
