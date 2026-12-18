// GET /{uuid}: a saved map's own address. Serves the normal page (the app
// reads the id from the address and loads the map), marked noindex so saved
// maps don't show up in search results. An unknown id gets the real 404 page.
// Any other single-segment path falls through to the static files.
import { kvKey, UUID_RE } from "../lib/saved-maps.js";

export async function onRequestGet({ params, request, env, next }) {
  const id = String(params.id || "").toLowerCase();
  if (!UUID_RE.test(id)) return next();

  const exists = env.MAPS ? (await env.MAPS.get(kvKey(id))) !== null : false;
  if (!exists) {
    const nf = await env.ASSETS.fetch(new URL("/404.html", request.url));
    return new Response(nf.body, { status: 404, headers: { "content-type": "text/html; charset=utf-8" } });
  }

  const page = await env.ASSETS.fetch(new URL("/", request.url));
  return new HTMLRewriter()
    .on("head", { element(el) { el.append('<meta name="robots" content="noindex">', { html: true }); } })
    .on('meta[name="robots"]', { element(el) { el.remove(); } })
    .transform(new Response(page.body, {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    }));
}
