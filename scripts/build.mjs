// Production build: minifies main.css and the three scripts (data-nt.js,
// data-ot.js, main.js), writes the shared-name pages and the sitemap from the
// data, and emits a dist/ folder ready to serve statically. Run via `npm run build`.
import { build, transform } from "esbuild";
import { mkdirSync, rmSync, readFileSync, writeFileSync, cpSync, existsSync } from "node:fs";
import { namePages, SITE } from "./name-pages.mjs";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const dist = `${root}/dist`;

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

// each script is minified on its own (no bundling); index.html loads them in order
const SCRIPTS = ["data-nt", "data-ot", "main"];
for (const name of SCRIPTS) {
  await build({
    entryPoints: [`${root}/${name}.js`],
    outfile: `${dist}/${name}.min.js`,
    minify: true,
    bundle: false,
    target: "es2019",
    logLevel: "info",
  });
}

await build({
  entryPoints: [`${root}/main.css`],
  outfile: `${dist}/main.min.css`,
  minify: true,
  bundle: false,
  logLevel: "info",
});

let html = readFileSync(`${root}/index.html`, "utf8");
html = html.replace('href="main.css"', 'href="main.min.css"');
for (const name of SCRIPTS) {
  const tag = `src="${name}.js"`;
  if (!html.includes(tag)) throw new Error(`index.html has no <script ${tag}>`);
  html = html.replace(tag, `src="${name}.min.js"`);
}
// the footer's version comes from package.json, so the live site always shows
// the version being deployed
const { version } = JSON.parse(readFileSync(`${root}/package.json`, "utf8"));
const VERSION_RE = /(<a id="siteVersion"[^>]*>)v[^<]*(<\/a>)/;
const shown = html.match(VERSION_RE);
if (!shown) throw new Error('index.html has no <a id="siteVersion"> footer link');
if (!shown[0].includes(`>v${version}<`)) console.warn(`index.html footer says ${shown[0].replace(/<[^>]+>/g, "")}; stamping v${version} from package.json`);
html = html.replace(VERSION_RE, `$1v${version}$2`);
writeFileSync(`${dist}/index.html`, html, "utf8");

// shared-name pages (/names/…), generated from the data files
const pages = namePages(root);
mkdirSync(`${dist}/names`);
for (const p of pages) writeFileSync(`${dist}/${p.file}`, p.html, "utf8");
const palette = readFileSync(`${root}/main.css`, "utf8").match(/:root\{[\s\S]*?\n\s*\}/);
if (!palette) throw new Error("main.css has no :root color block for names.css");
const namesCss = await transform(palette[0] + "\n" + readFileSync(`${root}/names.css`, "utf8"), { loader: "css", minify: true });
writeFileSync(`${dist}/names.min.css`, namesCss.code, "utf8");
const known = new Set(pages.map(p => p.path));
for (const [, href] of html.matchAll(/href="(\/names\/[^"]*)"/g))
  if (!known.has(href)) throw new Error(`index.html links to ${href}, which the build does not create`);
// llms.txt gives its links relative to the site root
for (const [, href] of readFileSync(`${root}/llms.txt`, "utf8").matchAll(/\]\((names\/[^)]*)\)/g))
  if (!known.has(`/${href}`)) throw new Error(`llms.txt links to ${href}, which the build does not create`);

// sitemap.xml: the home page and every shared-name page. <lastmod> is the date
// of the latest dated release in CHANGELOG.md.
const release = readFileSync(`${root}/CHANGELOG.md`, "utf8").match(/^## \[\d[^\]]*\] - (\d{4}-\d{2}-\d{2})/m);
if (!release) throw new Error("CHANGELOG.md has no dated release for the sitemap");
writeFileSync(`${dist}/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${["/", ...pages.map(p => p.path)].map(p => `  <url><loc>${SITE}${p}</loc><lastmod>${release[1]}</lastmod></url>`).join("\n")}
</urlset>
`, "utf8");

// static files copied as-is (robots.txt and 404.html are for search
// engines, llms.txt is for AI assistants; og-image.png is the preview picture
// when the link is shared)
for (const file of ["favicon.svg", "apple-touch-icon.png", "og-image.png", "404.html", "robots.txt", "llms.txt"]) {
  if (existsSync(`${root}/${file}`)) cpSync(`${root}/${file}`, `${dist}/${file}`);
}

// Cloudflare Pages Functions (functions/) serve the saved-map API and the
// /{uuid} addresses. Every other file is static: list them here so those
// requests never invoke a Function (each invocation counts against the free tier).
const STATIC = ["/", "/index.html", "/main.min.css", ...SCRIPTS.map(n => `/${n}.min.js`),
  "/favicon.svg", "/apple-touch-icon.png", "/og-image.png", "/404.html", "/robots.txt", "/llms.txt", "/sitemap.xml",
  "/names", "/names/*", "/names.min.css"];
writeFileSync(`${dist}/_routes.json`, JSON.stringify({ version: 1, include: ["/*"], exclude: STATIC }, null, 2) + "\n", "utf8");

console.log(`Built to dist/ (${pages.length} shared-name pages)`);
