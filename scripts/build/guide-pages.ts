import { readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { Marked } from "marked";
import { href as routeHref } from "../../src/app/route.ts";

export const GUIDE_FILES = ["README.md", "install.md", "first-insert.md", "settings.md", "printing.md", "how-it-works.md", "faq.md"];

export const pageSlug = (file: string) => (file === "README.md" ? "index" : file.replace(/\.md$/, ""));

export const headingId = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");

const esc = (s: unknown) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const unesc = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const COPY_ICON =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>';
const MIME: Record<string, string> = { ".png": "image/png", ".svg": "image/svg+xml" };

/** A rendered guide page: its slug, title, its `##` sections as [id, text], and its HTML. */
export interface GuidePage {
  slug: string;
  title: string;
  heads: [string, string][];
  html: string;
}

/** `imageUrl` links the pictures there instead of inlining them. */
export function guidePages(dir: string, imageUrl?: (src: string) => string): GuidePage[] {
  return GUIDE_FILES.map((file) => guidePage(file, readFileSync(join(dir, file), "utf8"), (src) => readFileSync(join(dir, src)), imageUrl));
}

export function guidePage(file: string, md: string, read: (src: string) => Uint8Array | string, imageUrl?: (src: string) => string): GuidePage {
  const slug = pageSlug(file);
  let title = "";
  const heads: [string, string][] = [];
  const fail = (what: string): never => {
    throw new Error(`docs/guide/${file}: ${what}`);
  };
  const figure = (href: string, alt: string) => {
    const mime = MIME[extname(href)];
    if (!mime || /^[a-z]+:|^\//i.test(href)) fail(`picture ${href} is not a .png or .svg in the guide's folder`);
    const src = imageUrl ? imageUrl(href) : `data:${mime};base64,${Buffer.from(read(href)).toString("base64")}`;
    const cls = mime === MIME[".svg"] ? ' class="svg"' : "";
    return `<figure><img src="${src}" alt="${esc(alt)}"${cls} loading="lazy"><figcaption>${esc(alt)}</figcaption></figure>`;
  };
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const inner = this.parser.parseInline(tokens);
        const text = unesc(inner.replace(/<[^>]*>/g, ""));
        if (depth === 1) {
          title = text;
          return "";
        }
        const id = headingId(text);
        if (depth === 2) heads.push([id, text]);
        return `<h${depth} data-section="${esc(id)}">${inner}</h${depth}>\n`;
      },
      link({ href, tokens }) {
        const inner = this.parser.parseInline(tokens);
        if (/^https?:\/\//.test(href)) {
          const shown = inner === esc(href) ? esc(href.replace(/^https?:\/\//, "").replace(/\/$/, "")) : inner;
          return `<span class="ext" role="button" tabindex="0" data-copy="${esc(href)}" title="Outside the app: copy the address">${shown}${COPY_ICON}</span>`;
        }
        const m = /^([\w-]+\.md)?(?:#([\w-]+))?$/.exec(href);
        if (!m || (m[1] && !GUIDE_FILES.includes(m[1]))) return fail(`link ${href} is not a guide page or one of its sections`);
        const spot = { page: m[1] ? pageSlug(m[1]) : slug, anchor: m[2] ?? "" };
        // The site's address, as the app's router writes it at the site's root; a click still goes through the router.
        const to = routeHref("/", { view: "guide", ...spot });
        return `<a href="${esc(to)}" data-go="${spot.page}" data-anchor="${spot.anchor}">${inner}</a>`;
      },
      image({ href, text }) {
        return figure(href, text);
      },
      paragraph({ tokens }) {
        if (tokens.length === 1 && tokens[0].type === "image") return figure(tokens[0].href, tokens[0].text) + "\n";
        return `<p>${this.parser.parseInline(tokens)}</p>\n`;
      },
      html({ text }) {
        return fail(`raw HTML is not allowed: ${text.trim().slice(0, 40)}`);
      },
    },
  });
  const html = marked.parse(md, { async: false });
  if (!title) fail("no # title");
  return { slug, title: slug === "index" ? "Overview" : title, heads, html };
}
