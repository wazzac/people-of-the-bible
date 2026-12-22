// GET /api/maps/{id}: read a saved map (anyone with the link).
// PUT /api/maps/{id}: save over it; needs the map's edit key in X-Edit-Key.
// DELETE /api/maps/{id}: delete it for good; needs the edit key too.
import { json, kvKey, noStore, readMap, hashKey, sameHash, UUID_RE } from "../../../lib/saved-maps.js";

async function load(env, id) {
  if (!UUID_RE.test(id)) return null;
  const raw = await env.MAPS.get(kvKey(id));
  return raw ? JSON.parse(raw) : null;
}

export async function onRequestGet({ params, env }) {
  const off = noStore(env); if (off) return off;
  const rec = await load(env, params.id);
  if (!rec) return json({ error: "This saved map was not found." }, 404);
  return json({ id: params.id, data: rec.data, created: rec.created, updated: rec.updated });
}

export async function onRequestPut({ params, request, env }) {
  const off = noStore(env); if (off) return off;
  const rec = await load(env, params.id);
  if (!rec) return json({ error: "This saved map was not found." }, 404);

  const key = request.headers.get("x-edit-key") || "";
  if (!key || !sameHash(await hashKey(key), rec.keyHash)) {
    return json({ error: "Only the browser that created this map can save over it. Use Save as copy instead." }, 403);
  }
  const { data, error } = await readMap(request);
  if (error) return json({ error }, 400);

  const now = new Date().toISOString();
  await env.MAPS.put(kvKey(params.id), JSON.stringify({ ...rec, data, updated: now }));
  return json({ id: params.id, created: rec.created, updated: now });
}

export async function onRequestDelete({ params, request, env }) {
  const off = noStore(env); if (off) return off;
  const rec = await load(env, params.id);
  if (!rec) return json({ error: "This saved map was not found." }, 404);

  const key = request.headers.get("x-edit-key") || "";
  if (!key || !sameHash(await hashKey(key), rec.keyHash)) {
    return json({ error: "Only the browser that created this map can delete it." }, 403);
  }
  await env.MAPS.delete(kvKey(params.id));
  return json({ id: params.id, deleted: true });
}
