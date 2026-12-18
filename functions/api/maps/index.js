// POST /api/maps: save a new map. Returns its id and the secret edit key,
// which only the creating browser keeps (in localStorage).
import { json, kvKey, noStore, readMap, newEditKey, hashKey } from "../../../lib/saved-maps.js";

export async function onRequestPost({ request, env }) {
  const off = noStore(env); if (off) return off;
  const { data, error } = await readMap(request);
  if (error) return json({ error }, 400);

  const id = crypto.randomUUID();
  const editKey = newEditKey();
  const now = new Date().toISOString();
  await env.MAPS.put(kvKey(id), JSON.stringify({ data, keyHash: await hashKey(editKey), created: now, updated: now }));
  return json({ id, editKey, created: now, updated: now }, 201);
}
