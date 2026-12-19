// What search engines and link previews read, made at build time (scripts/build-web.mjs): each page's
// <head> tags, Home's content for readers without the app, the sitemap and robots.txt. The other
// pages' content is src/app/pages, rendered from the app's own components.
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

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

const guideNav = (pages) =>
  pages.map((p) => `<a class="nl" href="/${p.slug === "index" ? "guide" : `guide/${p.slug}`}">${esc(p.title)}</a>`).join("\n");

/** Home draws nothing without its script, so this is for readers that don't run it. */
export const homeStatic = ({ heading, intro }, pages) => `<noscript>
<div class="guide"><div class="card guide-main"><article class="prose">
<h1>${esc(heading)}</h1>
<p>${esc(intro)}</p>
<p>The app needs JavaScript. The user guide doesn't:</p>
<nav class="navlist" aria-label="Guide pages">
${guideNav(pages)}
</nav>
</article></div></div>
</noscript>`;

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
