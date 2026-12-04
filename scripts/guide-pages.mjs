// The in-app user guide (#79): docs/guide/*.md as HTML pages, made at build time
// (scripts/build-web.mjs) so the app ships no Markdown parser. Pictures are inlined
// as data URLs, links between pages become in-app routes, and links to other sites
// become text that copies its address: no link in the guide leaves the app.
import { readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { Marked } from "marked";

/** Page files in reading order; README is the overview. */
export const GUIDE_FILES = ["README.md", "install.md", "first-insert.md", "settings.md", "printing.md", "how-it-works.md", "faq.md"];

/** The page slug of a guide file: `index` for README. */
export const pageSlug = (file) => (file === "README.md" ? "index" : file.replace(/\.md$/, ""));

/** GitHub's heading anchor: lower case, punctuation dropped, spaces to dashes. */
export const headingId = (text) =>
  text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const unesc = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const COPY_ICON =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>';
const MIME = { ".png": "image/png", ".svg": "image/svg+xml" };

/**
 * The guide's pages from its folder: `{ slug, title, heads: [id, text][], html }`.
 * Throws on a link or picture it can't keep inside the app.
 */
export function guidePages(dir) {
  return GUIDE_FILES.map((file) => guidePage(file, readFileSync(join(dir, file), "utf8"), (src) => readFileSync(join(dir, src))));
}

/** One page from its Markdown; `read` gives a picture's bytes by its relative path. */
export function guidePage(file, md, read) {
  const slug = pageSlug(file);
  let title = "";
  const heads = [];
  const fail = (what) => {
    throw new Error(`docs/guide/${file}: ${what}`);
  };
  const figure = (href, alt) => {
    const mime = MIME[extname(href)];
    if (!mime || /^[a-z]+:|^\//i.test(href)) fail(`picture ${href} is not a .png or .svg in the guide's folder`);
    const src = `data:${mime};base64,${Buffer.from(read(href)).toString("base64")}`;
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
          // An autolink shows its address without the scheme or a trailing slash.
          const shown = inner === esc(href) ? esc(href.replace(/^https?:\/\//, "").replace(/\/$/, "")) : inner;
          return `<span class="ext" role="button" tabindex="0" data-copy="${esc(href)}" title="Outside the app: copy the address">${shown}${COPY_ICON}</span>`;
        }
        const m = /^([\w-]+\.md)?(?:#([\w-]+))?$/.exec(href);
        if (!m || (m[1] && !GUIDE_FILES.includes(m[1]))) fail(`link ${href} is not a guide page or one of its sections`);
        const page = m[1] ? pageSlug(m[1]) : slug;
        return `<a data-go="${page}" data-anchor="${m[2] ?? ""}">${inner}</a>`;
      },
      image({ href, text }) {
        return figure(href, text);
      },
      paragraph({ tokens }) {
        // A picture on its own is a figure, which can't sit in a <p>.
        if (tokens.length === 1 && tokens[0].type === "image") return figure(tokens[0].href, tokens[0].text) + "\n";
        return `<p>${this.parser.parseInline(tokens)}</p>\n`;
      },
      html({ text }) {
        fail(`raw HTML is not allowed: ${text.trim().slice(0, 40)}`);
      },
    },
  });
  const html = marked.parse(md, { async: false });
  if (!title) fail("no # title");
  return { slug, title: slug === "index" ? "Overview" : title, heads, html };
}
