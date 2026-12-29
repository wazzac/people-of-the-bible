// Shared-name pages: one plain HTML page per name in META.clashNames (e.g.
// /names/mary), plus the /names/ index, so search engines and readers without
// the map can tell apart the people who share a name.
//
// Everything on these pages is read from data-nt.js and data-ot.js. Nothing is
// written here that states a fact about a person: change the data, not this file.
import { readFileSync } from "node:fs";
import vm from "node:vm";

export const SITE = "https://bible-people.wazzac.dev";
const TESTAMENTS = [["nt", "New Testament"], ["ot", "Old Testament"]];

const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// the data files, plus the reference-to-bible.com helper, which lives in main.js
function load(root) {
  const read = f => readFileSync(`${root}/${f}`, "utf8");
  const helper = read("main.js").match(/const BOOK_CODES = \{[\s\S]*?\nfunction bibleUrl\(ref\)\{[\s\S]*?\n\}/);
  if (!helper) throw new Error("name-pages: BOOK_CODES … bibleUrl() not found in main.js");
  return vm.runInNewContext(`${read("data-nt.js")}\n${read("data-ot.js")}\n${helper[0]}
    ;({ nt:{ CAT:NT_CAT, PEOPLE:NT_PEOPLE, LINKS:NT_LINKS, META:NT_META },
        ot:{ CAT:OT_CAT, PEOPLE:OT_PEOPLE, LINKS:OT_LINKS, META:OT_META }, UNSURE_RE, bibleUrl })`);
}

function clip(text, max) {
  if (text.length <= max) return text;
  return text.slice(0, max - 1).replace(/\s+\S*$/, "").replace(/[\s,;:—–-]+$/, "") + "…";
}

function page({ path, title, description, crumbs, body }) {
  const url = SITE + path;
  const breadcrumb = {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: crumbs.map(([name, p], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE + p })),
  };
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="robots" content="index, follow, max-image-preview:large" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
<link rel="canonical" href="${url}" />
<link rel="describedby" href="/llms.txt" />
<meta name="theme-color" content="#0F131C" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="People of the Bible" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:url" content="${url}" />
<meta property="og:image" content="${SITE}/og-image.png" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta name="twitter:card" content="summary_large_image" />
<script type="application/ld+json">${JSON.stringify(breadcrumb).replace(/</g, "\\u003c")}</script>
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700&family=EB+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/names.min.css">
</head>
<body>
<nav class="crumbs" aria-label="Breadcrumb">${crumbs.map(([name, p], i) =>
    i === crumbs.length - 1 ? `<span aria-current="page">${esc(name)}</span>` : `<a href="${p}">${esc(name)}</a>`).join(" › ")}</nav>
<main>
${body}
</main>
<footer>
  <p>Drawn from the NIV text. An asterisk (*) marks an estimated date, and anything from tradition or outside the Bible is labelled where it appears. <a href="https://github.com/wazzac/people-of-the-bible#how-anything-beyond-the-text-is-marked">How this is marked</a>.</p>
  <p>Scripture quotations taken from The Holy Bible, New International Version® NIV®. Copyright © 1973, 1978, 1984, 2011 by Biblica, Inc.™ Used by permission. All rights reserved worldwide.</p>
  <p>Sources: <a href="https://www.bible.com">Bible.com</a> · <a href="https://bibleproject.com">BibleProject.com</a> · built by <a href="https://wazzac.dev">Warren Coetzee</a> as an <a href="https://github.com/wazzac/people-of-the-bible">open-source project</a></p>
</footer>
</body>
</html>
`;
}

// returns [{ path: "/names/mary", file: "names/mary.html", html }], the index first
export function namePages(root) {
  const data = load(root);
  const names = [...new Set(TESTAMENTS.flatMap(([t]) => data[t].META.clashNames))].sort((a, b) => a.localeCompare(b, "en"));
  const mapUrl = (t, key, value) => `/?testament=${t}&amp;${key}=${encodeURIComponent(value)}`;

  const groups = names.map(name => {
    const sections = TESTAMENTS.map(([t, label]) => {
      const { PEOPLE, META } = data[t];
      // people tagged with the name, then any entry that carries it untagged
      // (the only one in its testament, e.g. Joseph in the Old Testament)
      const tagged = PEOPLE.filter(p => p.clash === name);
      const others = PEOPLE.filter(p => p.clash !== name && p.name.split(/[\s,(]+/)[0] === name);
      return { t, label, people: [...tagged, ...others], tagged: tagged.length, sub: tagged.length ? META.clashSub?.[name] || "" : "" };
    }).filter(s => s.people.length);
    return { name, path: `/names/${slug(name)}`, sections, sub: sections.map(s => s.sub).filter(Boolean).join(" ") };
  });
  const paths = new Set(groups.map(g => g.path));
  if (paths.size !== groups.length) throw new Error("name-pages: two names share an address");

  const entry = (t, p) => {
    const { CAT, PEOPLE, LINKS } = data[t];
    const nameOf = id => PEOPLE.find(x => x.id === id).short;
    // read in the direction the data gives: source, tie, target
    const family = LINKS.filter(l => l.kind === "fam" && (l.source === p.id || l.target === p.id)).map(l =>
      `<li>${esc(nameOf(l.source))} <i>${esc(l.type)}</i> ${esc(nameOf(l.target))}` +
      (l.note ? ` <span class="note">— ${esc(l.note)}</span>` : "") +
      (data.UNSURE_RE.test(l.note || "") ? ` <span class="unsure">uncertain</span>` : "") + `</li>`);
    const refs = (p.refs || []).map(r => {
      const url = data.bibleUrl(r);
      return url ? `<a href="${url}">${esc(r)}</a>` : `<span>${esc(r)}</span>`;
    });
    return `<article id="${t}-${p.id}" style="--c:${CAT[p.cat].color}">
  <h3>${esc(p.name)}</h3>
  <p class="meta"><span class="cat">${esc(CAT[p.cat].label)}</span>${p.dates ? ` · ${esc(p.dates)}` : ""}</p>${p.aliases ? `
  <p class="alias">${esc(p.aliases)}</p>` : ""}
  <p>${esc(p.desc)}</p>${p.notconfused ? `
  <p class="warn"><b>Not to be confused with</b> ${esc(p.notconfused)}</p>` : ""}${family.length ? `
  <h4>Family</h4>
  <ul class="family">${family.join("")}</ul>` : ""}${refs.length ? `
  <h4>Where to read</h4>
  <p class="refs">${refs.join(" ")}</p>` : ""}
  <p><a class="onmap" href="${mapUrl(t, "person", p.id)}">See ${esc(p.short)} on the map</a></p>
</article>`;
  };

  const pages = groups.map((g, i) => {
    const prev = groups[(i + groups.length - 1) % groups.length], next = groups[(i + 1) % groups.length];
    const both = g.sections.length > 1;
    const body = `<h1>${esc(g.name)} in the Bible: who’s who</h1>
<p class="lead">${esc(g.sub)}</p>
<p>The map has ${g.sections.map(s => `${s.people.length} in the ${s.label}`).join(" and ")} under this name.${both ? " Someone who appears in both testaments may have an entry in each." : ""}</p>
<h2>At a glance</h2>
<ul class="glance">
${g.sections.flatMap(s => s.people.map(p => `<li><a href="#${s.t}-${p.id}">${esc(p.name)}</a>${both ? ` <span class="note">(${s.label})</span>` : ""}`+
    `: ${esc(p.clash === g.name ? p.clashtag : clip(p.desc, 130))}</li>`)).join("\n")}
</ul>
${g.sections.map(s => `<h2>${esc(g.name)} in the ${s.label}</h2>
${s.people.map(p => entry(s.t, p)).join("\n")}${s.tagged > 1 ? `
<p><a class="onmap" href="${mapUrl(s.t, "name", g.name)}">Compare them on the ${s.label} map</a></p>` : ""}`).join("\n")}
<nav class="prevnext" aria-label="More shared names"><a href="${prev.path}">‹ ${esc(prev.name)}</a><a href="/names/">All shared names</a><a href="${next.path}">${esc(next.name)} ›</a></nav>`;
    return {
      path: g.path, file: `${g.path.slice(1)}.html`,
      html: page({
        path: g.path, title: `${g.name} in the Bible: who’s who | People of the Bible`,
        description: clip(`Who is who among the people called ${g.name} in the Bible? ${g.sub}`, 158),
        crumbs: [["People of the Bible", "/"], ["Shared names", "/names/"], [g.name, g.path]], body,
      }),
    };
  });

  const index = {
    path: "/names/", file: "names/index.html",
    html: page({
      path: "/names/", title: "Shared names in the Bible: who’s who | People of the Bible",
      description: `Which Mary, which James, which Zechariah? ${groups.length} names shared by more than one person in the Bible, with each person told apart from the NIV text.`,
      crumbs: [["People of the Bible", "/"], ["Shared names", "/names/"]],
      body: `<h1>Shared names in the Bible: who’s who</h1>
<p class="lead">${groups.length} names on the map belong to more than one person. Choose a name to see everyone who carries it, side by side.</p>
<ul class="index">
${groups.map(g => `<li><a href="${g.path}">${esc(g.name)}</a> <span>${esc(g.sub)}</span></li>`).join("\n")}
</ul>
<p><a class="onmap" href="/">Open the interactive map</a></p>`,
    }),
  };
  return [index, ...pages];
}
