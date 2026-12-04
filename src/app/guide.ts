// Home's Guide tab: the page list (a picker in a small window), the page, and
// previous/next. Links between pages are in-app routes; a link to another site is
// text that copies its address, so nothing in the guide leaves the app.
import { h, icon } from "./dom.js";
import { GUIDE } from "./guidecontent.js";
import type { GuideSpot } from "./guidelinks.js";

export interface GuideDeps {
  /** Show a guide page, scrolled to a section (`""`: the top). */
  go(spot: GuideSpot): void;
  /** The URL of a guide page, for links' href. */
  href(spot: GuideSpot): string;
  toast(text: string, kind?: "ok" | "err"): void;
  /** Home's Designs tab. */
  designs(): void;
  /** The design the guide was opened from, to go back to. */
  back(): { name: string; resume(): void } | null;
}

/** A plain left click, which the app handles itself; a modified one is the browser's. */
export const plainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/** The page with this slug, if the guide has it. */
export const guidePage = (slug: string) => GUIDE.find((p) => p.slug === slug);

/** An in-app link to a guide page or section. */
export function guideLink(deps: GuideDeps, spot: GuideSpot, cls: string, ...children: (Node | string)[]) {
  const a = h("a", { class: cls, href: deps.href(spot) }, ...children);
  a.addEventListener("click", (e) => {
    if (!plainClick(e) && deps.href(spot) !== "#") return;
    e.preventDefault();
    deps.go(spot);
  });
  return a;
}

/** Put text on the clipboard; false when the page may not. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older webviews: copy from a selected, off-screen text box.
    const box = h("textarea", { value: text, readOnly: true, style: "position:fixed;left:-9999px;top:0" });
    document.body.append(box);
    box.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    box.remove();
    return ok;
  }
}

/** The Guide tab's content for one page, with `anchor`'s section marked in the list. */
export function guideView(deps: GuideDeps, slug: string, anchor: string): HTMLElement {
  const page = guidePage(slug);
  const link = (spot: GuideSpot, cls: string, ...children: (Node | string)[]) => guideLink(deps, spot, cls, ...children);

  const nav = h(
    "nav",
    { class: "navlist", "aria-label": "Guide pages" },
    GUIDE.map((p, j) => {
      const on = p === page;
      const item = link({ page: p.slug, anchor: "" }, `nl${on ? " on" : ""}`, h("span", { class: "n" }, j ? String(j) : "·"), p.title);
      if (on) item.setAttribute("aria-current", "page");
      if (!on || !p.heads.length) return item;
      const sub = p.heads.map(([id, t]) => {
        const a = link({ page: p.slug, anchor: id }, id === anchor ? "on" : "", t);
        a.dataset.section = id;
        return a;
      });
      return [item, h("div", { class: "sub" }, sub)];
    }),
  );

  const picker = h(
    "select",
    { "aria-label": "Guide page", onChange: (e: Event) => deps.go({ page: (e.target as HTMLSelectElement).value, anchor: "" }) },
    !page && h("option", { value: "", selected: true, disabled: true }, "Pick a page"),
    GUIDE.map((p, j) => h("option", { value: p.slug, selected: p === page }, j ? `${j}. ${p.title}` : p.title)),
  );
  const back = deps.back();
  const backBtn = () =>
    back && h("button", { type: "button", class: "btn guide-back", title: `Back to ${back.name}`, onClick: () => back.resume() }, icon("back", 16), h("span", {}, `Back to ${back.name}`));
  const side = h("aside", { class: "card guide-side" }, backBtn(), h("div", { class: "h" }, "User guide"), nav);
  const pick = h("div", { class: "guide-pick" }, backBtn(), h("div", { class: "sel" }, picker));

  if (!page) {
    return h(
      "div",
      { class: "guide" },
      side,
      h(
        "div",
        { class: "card guide-main" },
        pick,
        h(
          "div",
          { class: "guide-none" },
          h("h1", {}, "There's no guide page here"),
          h("p", {}, h("code", {}, location.pathname + location.hash)),
          h(
            "div",
            { class: "acts" },
            link({ page: "index", anchor: "" }, "btn pri", "Go to the overview"),
            h("button", { type: "button", class: "btn", onClick: () => deps.designs() }, "Back to designs"),
          ),
        ),
      ),
    );
  }
  const i = GUIDE.indexOf(page);

  const body = h("div");
  body.innerHTML = page.html;
  for (const a of body.querySelectorAll<HTMLAnchorElement>("a[data-go]")) {
    const spot = { page: a.dataset.go!, anchor: a.dataset.anchor ?? "" };
    a.replaceWith(link(spot, "", ...a.childNodes));
  }
  const copy = async (el: HTMLElement) => {
    const url = el.dataset.copy!;
    if (await copyText(url)) deps.toast(`Copied ${new URL(url).host}, paste it in your web browser.`);
    else deps.toast(`Couldn't copy: type ${url} in your web browser.`);
  };
  body.addEventListener("click", (e) => {
    const ext = (e.target as Element).closest<HTMLElement>(".ext");
    if (ext) void copy(ext);
  });
  body.addEventListener("keydown", (e) => {
    const ext = (e.target as Element).closest<HTMLElement>(".ext");
    if (ext && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      void copy(ext);
    }
  });

  const pager = (p: (typeof GUIDE)[number] | undefined, dir: "prev" | "next") =>
    p
      ? link({ page: p.slug, anchor: "" }, `pg ${dir}`, h("span", { class: "k" }, dir === "prev" ? "← Previous" : "Next →"), h("span", { class: "t" }, p.title))
      : h("span", { class: "pg blank", "aria-hidden": "true" });

  return h(
    "div",
    { class: "guide" },
    side,
    h(
      "div",
      { class: "card guide-main" },
      pick,
      h(
        "article",
        { class: "prose" },
        h("div", { class: "lead" }, i ? `Part ${i} of ${GUIDE.length - 1}` : "User guide"),
        h("h1", {}, page.title),
        body,
      ),
      h("nav", { class: "pager", "aria-label": "Previous and next page" }, pager(GUIDE[i - 1], "prev"), pager(GUIDE[i + 1], "next")),
    ),
  );
}

/** Mark the section at the top of the window in the side list (the last one scrolled to). */
export function markSection(root: HTMLElement) {
  const heads = [...root.querySelectorAll<HTMLElement>(".prose h2[data-section]")];
  if (!heads.length) return;
  let at = "";
  for (const el of heads) if (el.getBoundingClientRect().top <= 80) at = el.dataset.section!;
  // At the bottom, the last section is the one being read, even if it's short.
  if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) at = heads[heads.length - 1].dataset.section!;
  for (const a of root.querySelectorAll<HTMLAnchorElement>(".navlist .sub a")) a.classList.toggle("on", a.dataset.section === at);
}

/** Scroll the window to a section of the shown page, or to the top. */
export function scrollToSection(root: HTMLElement, anchor: string) {
  const el = anchor ? root.querySelector(`.prose [data-section="${CSS.escape(anchor)}"]`) : null;
  if (el) el.scrollIntoView({ block: "start" });
  else window.scrollTo(0, 0);
}
