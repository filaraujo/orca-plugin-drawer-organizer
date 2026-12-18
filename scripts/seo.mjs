// What search engines and link previews read, made at build time (scripts/build-web.mjs): each page's
// <head> tags, its content as plain HTML ahead of the bundle, the sitemap and robots.txt.
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A page's path on the site, as src/app/route.ts writes it. */
export const guidePath = (slug) => (slug === "index" ? "guide" : `guide/${slug}`);

export function headTags({ title, description }, path, siteUrl) {
  const url = esc(new URL(path, siteUrl).href);
  const image = esc(new URL("og.png", siteUrl).href);
  const tags = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    `<link rel="canonical" href="${url}">`,
    `<meta property="og:type" content="${path ? "article" : "website"}">`,
    `<meta property="og:site_name" content="Drawer Organizer">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${image}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="A cutlery tray insert in 3D, split into four tiles">`,
    `<meta name="twitter:card" content="summary_large_image">`,
  ];
  if (!path) {
    const app = {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: "Drawer Organizer",
      url: siteUrl,
      description,
      image: new URL("og.png", siteUrl).href,
      applicationCategory: "DesignApplication",
      operatingSystem: "Any",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    };
    tags.push(`<script type="application/ld+json">${JSON.stringify(app).replace(/</g, "\\u003c")}</script>`);
  }
  return tags.join("\n");
}

const guideNav = (pages, current) =>
  pages.map((p) => `<a class="nl${p.slug === current ? " on" : ""}" href="/${guidePath(p.slug)}">${esc(p.title)}</a>`).join("\n");

/** Home draws nothing without its script, so this is for readers that don't run it. */
export const homeStatic = ({ title, description }, pages) => `<noscript>
<div class="guide"><div class="card guide-main"><article class="prose">
<h1>${esc(title)}</h1>
<p>${esc(description)}</p>
<p>The app needs JavaScript. The user guide doesn't:</p>
<nav class="navlist" aria-label="Guide pages">
${guideNav(pages, null)}
</nav>
</article></div></div>
</noscript>`;

/** The guide page as the app draws it; src/app/main.ts removes it once the app is up. */
export const guideStatic = (page, pages) => `<div id="static" class="guide">
<aside class="card guide-side"><div class="h">User guide</div><nav class="navlist" aria-label="Guide pages">
${guideNav(pages, page.slug)}
</nav></aside>
<div class="card guide-main"><article class="prose">
<h1>${esc(page.title)}</h1>
${page.html.replace(/<a data-go="([^"]*)" data-anchor="([^"]*)">/g, (_, slug, anchor) => `<a href="/${guidePath(slug)}${anchor ? `#${anchor}` : ""}">`)}
</article></div>
</div>`;

export const sitemap = (paths, siteUrl) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((p) => `  <url><loc>${esc(new URL(p, siteUrl).href)}</loc></url>`).join("\n")}
</urlset>
`;

export const robots = (siteUrl) => `User-agent: *
Disallow: /api/
Disallow: /auth/

Sitemap: ${new URL("sitemap.xml", siteUrl).href}
`;
