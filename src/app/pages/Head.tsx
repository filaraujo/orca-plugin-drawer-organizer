import { Card } from "../components/ui/Card.js";
import { NavList, navItemClass } from "../components/ui/NavList.js";
import type { PageMeta } from "./meta.js";

/**
 * What search engines and link previews read in a page's `<head>`: its title, description and canonical
 * URL, the Open Graph card and, on Home, the app's schema.org entry. `path` is the page's path at the
 * site's root without the slash, "" for Home.
 */
export function PageHead({ meta: { title, description }, path, siteUrl }: { meta: PageMeta; path: string; siteUrl: string }) {
  const url = new URL(path, siteUrl).href;
  const image = new URL("og.png", siteUrl).href;
  const app = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "Drawer Organizer",
    url: siteUrl,
    description,
    image,
    applicationCategory: "DesignApplication",
    operatingSystem: "Any",
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  };
  return (
    <>
      <title>{title}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={url} />
      <meta property="og:type" content={path ? "article" : "website"} />
      <meta property="og:site_name" content="Drawer Organizer" />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={url} />
      <meta property="og:image" content={image} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content="A cutlery tray insert in 3D, split into four tiles" />
      <meta name="twitter:card" content="summary_large_image" />
      {!path && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(app).replace(/</g, "\\u003c") }} />}
    </>
  );
}

/** Home draws nothing without its script, so this is for readers that don't run it: what the site is, and the guide, which needs none. */
export function HomeStatic({ heading, intro, pages }: { heading: string; intro: string; pages: { slug: string; title: string }[] }) {
  return (
    <noscript>
      <div className="flex items-start gap-28 p-28 max-w-1180 mx-auto max-laptop:p-20">
        <Card className="flex-1 min-w-0 px-40 py-30 max-w-820 max-laptop:p-24">
          <article className="prose">
            <h1>{heading}</h1>
            <p>{intro}</p>
            <p>The app needs JavaScript. The user guide doesn&apos;t:</p>
            <NavList label="Guide pages">
              {pages.map((p) => (
                <a key={p.slug} className={navItemClass(false)} href={`/${p.slug === "index" ? "guide" : `guide/${p.slug}`}`}>
                  {p.title}
                </a>
              ))}
            </NavList>
          </article>
        </Card>
      </div>
    </noscript>
  );
}
