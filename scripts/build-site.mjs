// Builds the public changelog pages (GitHub Pages) from the pricing registry.
//
// Reads, with a read-only Apify token (APIFY_TOKEN):
//   - key-value store REGISTRY_STORE_ID: CATALOG (product list) and one record per product (current price facts)
//   - dataset CHANGES_DATASET_ID: one row per page check, with the price facts added and removed
// Writes static HTML to ./site (or the folder given as the first argument).
//
// Only hand-checked ("verified") products get pages, and only the last 12 months of changes are shown.
// The full registry stays behind the paid API.

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const TOKEN = process.env.APIFY_TOKEN;
const STORE = process.env.REGISTRY_STORE_ID ?? 'XdEcOns66tQ5XV04f';
const DATASET = process.env.CHANGES_DATASET_ID ?? 'rnnkAbxZZkmW8NbPI';
const BASE_URL = (process.env.SITE_URL ?? 'https://brightbuild-dev.github.io/saas-pricing-registry').replace(/\/$/, '');
const STORE_URL = 'https://apify.com/ats.ch/saas-pricing-api';
const MCP_URL = 'https://ats-ch-1--saas-pricing-api.apify.actor/mcp';
const OUT = path.resolve(process.argv[2] ?? 'site');
const HISTORY_DAYS = 365;
const MAX_FACTS_SHOWN = 20;

if (!TOKEN) {
    console.error('APIFY_TOKEN is not set');
    process.exit(1);
}

async function apify(urlPath) {
    const url = `https://api.apify.com/v2/${urlPath}`;
    for (let attempt = 1; ; attempt++) {
        const res = await fetch(url, { headers: { Authorization: `Bearer ${TOKEN}` } });
        if (res.ok) return res.json();
        if (attempt >= 3 || res.status < 500) throw new Error(`${res.status} on ${urlPath}`);
        await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
}

// ---- text helpers ---------------------------------------------------------

const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const PRICE_RE = /[$€£]\s?\d|\d\s?(?:USD|EUR|GBP)\b/;

// Archived captures sometimes decode to binary junk; keep only readable snippets.
function readable(fact) {
    if (typeof fact !== 'string' || fact.length < 3) return false;
    let ok = 0;
    for (const ch of fact) if (/[\p{L}\p{N}\p{P}\p{Zs}\p{Sc}\p{Sm}]/u.test(ch)) ok++;
    return ok / [...fact].length > 0.97;
}

const cleanFacts = (facts) => (Array.isArray(facts) ? facts.filter(readable) : []);
const priceFacts = (facts) => cleanFacts(facts).filter((f) => PRICE_RE.test(f));
const day = (iso) => String(iso).slice(0, 10);

const CATEGORY_NAMES = {
    'ai-model-api': 'AI-model APIs',
    hosting: 'Hosting and cloud',
    'dev-tools': 'Developer tools',
};
const categoryName = (c) =>
    CATEGORY_NAMES[c] ??
    String(c)
        .replace(/^(yc|api)-/, '')
        .replace(/-/g, ' ')
        .replace(/^./, (m) => m.toUpperCase());

// ---- data -----------------------------------------------------------------

async function loadChanges(ids) {
    const since = Date.now() - HISTORY_DAYS * 864e5;
    const fields = 'productId,checkedAt,changeType,factsAdded,factsRemoved,source,finalUrl';
    const rows = [];
    for (let offset = 0; ; offset += 1000) {
        const batch = await apify(
            `datasets/${DATASET}/items?clean=1&offset=${offset}&limit=1000&fields=${fields}`,
        );
        rows.push(...batch);
        if (batch.length < 1000) break;
    }
    const byProduct = new Map();
    for (const r of rows) {
        if (!ids.has(r.productId) || r.changeType !== 'price') continue;
        if (Date.parse(r.checkedAt) < since) continue;
        const added = priceFacts(r.factsAdded);
        const removed = priceFacts(r.factsRemoved);
        if (!added.length && !removed.length) continue;
        const list = byProduct.get(r.productId) ?? [];
        list.push({ date: day(r.checkedAt), at: r.checkedAt, added, removed, archive: r.source === 'wayback' });
        byProduct.set(r.productId, list);
    }
    for (const list of byProduct.values()) list.sort((a, b) => b.at.localeCompare(a.at));
    return byProduct;
}

// ---- HTML -----------------------------------------------------------------

const CSS = `
:root{--fg:#1d1d1f;--muted:#5f6368;--line:#e3e3e6;--bg:#fff;--accent:#0b57d0;--add:#0f7b3d;--rem:#b3261e}
@media (prefers-color-scheme:dark){:root{--fg:#ececef;--muted:#a0a3a8;--line:#33343a;--bg:#16171a;--accent:#8ab4f8;--add:#6dd58c;--rem:#f28b82}}
*{box-sizing:border-box}body{margin:0;font:16px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:var(--fg);background:var(--bg)}
main{max-width:860px;margin:0 auto;padding:24px 20px 64px}a{color:var(--accent)}
header.site{border-bottom:1px solid var(--line)}header.site div{max-width:860px;margin:0 auto;padding:12px 20px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
header.site a{text-decoration:none;font-weight:600}h1{font-size:1.7rem;line-height:1.25;margin:.6em 0 .2em}h2{font-size:1.2rem;margin:1.8em 0 .5em}
.muted{color:var(--muted)}.cta{border:1px solid var(--line);border-radius:10px;padding:14px 16px;margin:24px 0}
table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid var(--line);padding:8px 6px;text-align:left;vertical-align:top}
ul.facts{padding-left:1.1em}ul.facts li{margin:2px 0}.add{color:var(--add)}.rem{color:var(--rem)}
code{font-size:.9em;background:color-mix(in srgb,var(--line) 50%,transparent);padding:1px 4px;border-radius:4px;word-break:break-all}
.change{border-top:1px solid var(--line);padding:10px 0}.tag{font-size:.8rem;border:1px solid var(--line);border-radius:999px;padding:0 8px;margin-left:6px}
footer{margin-top:48px;font-size:.9rem;color:var(--muted)}`;

function page({ title, description, canonical, body, jsonLd }) {
    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}"><meta property="og:type" content="website">
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>` : ''}
<style>${CSS}</style></head><body>
<header class="site"><div><a href="${BASE_URL}/">SaaS &amp; AI Pricing Registry</a>
<a href="${BASE_URL}/changes.html" class="muted">Latest price changes</a>
<a href="${STORE_URL}" class="muted">API and MCP server</a></div></header>
<main>${body}
<footer>Prices are snippets read from each vendor's own pricing page, with the time they were read.
Check the source page before you buy. Changes marked "archive" were rebuilt from Wayback Machine captures.
Built from the <a href="${STORE_URL}">SaaS &amp; AI Pricing Registry</a>.</footer></main></body></html>`;
}

const cta = (what) => `<div class="cta"><strong>Need ${esc(what)} in your agent or app?</strong>
The registry covers 5,100+ SaaS tools, AI-model APIs and MCP servers as an MCP server and REST API.
Search is free; a pricing lookup costs $0.01. <a href="${STORE_URL}">Get started on Apify</a>.
<br><span class="muted">MCP endpoint: <code>${MCP_URL}</code></span></div>`;

function factList(facts, cls, sign) {
    if (!facts.length) return '';
    const shown = facts.slice(0, 8);
    const more = facts.length - shown.length;
    return `<ul class="facts">${shown.map((f) => `<li class="${cls}">${sign} ${esc(f)}</li>`).join('')}${
        more > 0 ? `<li class="muted">and ${more} more</li>` : ''
    }</ul>`;
}

const changeBlock = (c, product) => `<div class="change"><strong>${c.date}</strong>${
    product ? ` · <a href="${BASE_URL}/p/${product.id}.html">${esc(product.name)}</a>` : ''
}${c.archive ? '<span class="tag">archive</span>' : ''}
${factList(c.added, 'add', '+')}${factList(c.removed, 'rem', '−')}</div>`;

function productPage(p, record, changes, builtAt) {
    const facts = cleanFacts(record?.priceFacts).slice(0, MAX_FACTS_SHOWN);
    const last = changes[0]?.date;
    const title = `${p.name} pricing and price changes (checked daily)`;
    const description = `Current ${p.name} pricing from ${p.domain ?? 'the vendor'}'s pricing page, checked ${day(
        p.checkedAt ?? builtAt,
    )}, and ${changes.length ? `${changes.length} recorded price changes, the latest on ${last}` : 'no recorded price changes in the last 12 months'}.`;
    const body = `<p class="muted">${esc(categoryName(p.category))}</p>
<h1>${esc(p.name)} pricing changes</h1>
<p>Last checked <strong>${day(p.checkedAt ?? builtAt)}</strong> from <a href="${esc(p.pricingUrl)}" rel="nofollow">${esc(
        p.pricingUrl,
    )}</a>. ${last ? `Last price change seen on <strong>${last}</strong>.` : 'No price change seen in the last 12 months.'}</p>
<h2>Price change history (last 12 months)</h2>
${changes.length ? changes.map((c) => changeBlock(c)).join('') : '<p class="muted">No changes recorded.</p>'}
<h2>Current prices on the page</h2>
${
    facts.length
        ? `<ul class="facts">${facts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>${
              (record?.priceFacts?.length ?? 0) > facts.length
                  ? `<p class="muted">Showing ${facts.length} of ${record.priceFacts.length} price snippets. The API returns all of them.</p>`
                  : ''
          }`
        : `<p class="muted">${p.noPublicPrices ? 'This page shows no public prices (for example "contact sales").' : 'No price snippets on record yet.'}</p>`
}
${cta(`${p.name} prices`)}`;
    const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Dataset',
        name: `${p.name} pricing history`,
        description,
        url: `${BASE_URL}/p/${p.id}.html`,
        dateModified: p.checkedAt ?? builtAt,
        isBasedOn: p.pricingUrl,
        creator: { '@type': 'Organization', name: 'SaaS & AI Pricing Registry', url: STORE_URL },
    };
    return page({ title, description, canonical: `${BASE_URL}/p/${p.id}.html`, body, jsonLd });
}

// ---- main -----------------------------------------------------------------

const catalog = await (await fetch(`https://api.apify.com/v2/key-value-stores/${STORE}/records/CATALOG`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
})).json();
const builtAt = new Date().toISOString();
const products = catalog.products
    .filter((p) => p.tier === 'verified' && p.status === 'active')
    .sort((a, b) => a.name.localeCompare(b.name));
const ids = new Set(products.map((p) => p.id));
const changes = await loadChanges(ids);
const byId = new Map(products.map((p) => [p.id, p]));

await mkdir(path.join(OUT, 'p'), { recursive: true });

for (const p of products) {
    const record = await fetch(`https://api.apify.com/v2/key-value-stores/${STORE}/records/${encodeURIComponent(p.id)}`, {
        headers: { Authorization: `Bearer ${TOKEN}` },
    }).then((r) => (r.ok ? r.json() : null));
    await writeFile(path.join(OUT, 'p', `${p.id}.html`), productPage(p, record, changes.get(p.id) ?? [], builtAt));
}

const all = [...changes.entries()]
    .flatMap(([id, list]) => list.map((c) => ({ ...c, product: byId.get(id) })))
    .sort((a, b) => b.at.localeCompare(a.at));
const recent = all.slice(0, 60);

const groups = new Map();
for (const p of products) {
    const g = categoryName(p.category);
    groups.set(g, [...(groups.get(g) ?? []), p]);
}

const indexBody = `<h1>SaaS and AI API pricing changes</h1>
<p>Daily-checked pricing pages for ${products.length} SaaS tools and AI-model APIs, with every price change recorded.
Updated ${day(builtAt)}. The full registry behind these pages covers 5,100+ products.</p>
${cta('current prices')}
<h2>Latest price changes</h2>
${recent.slice(0, 10).map((c) => changeBlock(c, c.product)).join('')}
<p><a href="${BASE_URL}/changes.html">All recent changes</a></p>
${[...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(
        ([g, list]) => `<h2>${esc(g)}</h2><table><tbody>${list
            .map((p) => {
                const last = changes.get(p.id)?.[0]?.date;
                return `<tr><td><a href="${BASE_URL}/p/${p.id}.html">${esc(p.name)}</a></td><td class="muted">${
                    last ? `last change ${last}` : 'no change in 12 months'
                }</td></tr>`;
            })
            .join('')}</tbody></table>`,
    )
    .join('')}`;

await writeFile(
    path.join(OUT, 'index.html'),
    page({
        title: 'SaaS and AI API pricing changes, checked daily',
        description: `Current pricing and price-change history for ${products.length} SaaS tools and AI-model APIs (OpenAI, Anthropic, Vercel, Stripe and more), read daily from their pricing pages.`,
        canonical: `${BASE_URL}/`,
        body: indexBody,
    }),
);

await writeFile(
    path.join(OUT, 'changes.html'),
    page({
        title: 'Latest SaaS and AI API price changes',
        description: 'The most recent price changes on the pricing pages of SaaS tools and AI-model APIs, newest first.',
        canonical: `${BASE_URL}/changes.html`,
        body: `<h1>Latest price changes</h1><p>Newest first, across ${products.length} daily-checked products. Updated ${day(
            builtAt,
        )}.</p>${cta('price-change alerts')}${recent.map((c) => changeBlock(c, c.product)).join('')}`,
    }),
);

const urls = ['/', '/changes.html', ...products.map((p) => `/p/${p.id}.html`)];
await writeFile(
    path.join(OUT, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
        .map((u) => `<url><loc>${BASE_URL}${u}</loc><lastmod>${day(builtAt)}</lastmod></url>`)
        .join('\n')}\n</urlset>\n`,
);
await writeFile(
    path.join(OUT, 'llms.txt'),
    `# SaaS & AI Pricing Registry\n\n> Current pricing and price-change history for 5,100+ SaaS tools, AI-model APIs and MCP servers, read from vendor pricing pages. MCP server: ${MCP_URL} (Authorization: Bearer <Apify token>). Docs and pricing: ${STORE_URL}\n\n## Daily-checked products\n\n${products
        .map((p) => `- [${p.name} pricing changes](${BASE_URL}/p/${p.id}.html)`)
        .join('\n')}\n`,
);
await writeFile(path.join(OUT, '.nojekyll'), '');

console.log(`Built ${products.length} product pages and ${all.length} change entries into ${OUT}`);
