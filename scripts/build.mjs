// Production build: minifies main.css and the three scripts (data-nt.js,
// data-ot.js, main.js) and emits a dist/ folder
// ready to serve statically. Run via `npm run build`.
import { build } from "esbuild";
import { mkdirSync, rmSync, readFileSync, writeFileSync, cpSync, existsSync } from "node:fs";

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

// static files copied as-is (robots.txt, sitemap.xml and 404.html are for search
// engines; og-image.png is the preview picture when the link is shared)
for (const file of ["favicon.svg", "apple-touch-icon.png", "og-image.png", "404.html", "robots.txt", "sitemap.xml"]) {
  if (existsSync(`${root}/${file}`)) cpSync(`${root}/${file}`, `${dist}/${file}`);
}

// Cloudflare Pages Functions (functions/) serve the saved-map API and the
// /{uuid} addresses. Every other file is static: list them here so those
// requests never invoke a Function (each invocation counts against the free tier).
const STATIC = ["/", "/index.html", "/main.min.css", ...SCRIPTS.map(n => `/${n}.min.js`),
  "/favicon.svg", "/apple-touch-icon.png", "/og-image.png", "/404.html", "/robots.txt", "/sitemap.xml"];
writeFileSync(`${dist}/_routes.json`, JSON.stringify({ version: 1, include: ["/*"], exclude: STATIC }, null, 2) + "\n", "utf8");

console.log("Built to dist/");
