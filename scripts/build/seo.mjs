// The sitemap and robots.txt, made at build time (scripts/build/web.mjs). Each page's <head> and
// content are src/app/pages, rendered from the app's own components.
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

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
