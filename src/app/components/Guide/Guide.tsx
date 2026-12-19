import type { KeyboardEvent, MouseEvent } from "react";
import { copyText } from "../../clipboard.js";
import type { GuideDeps } from "../../guide.js";
import { GUIDE, type GuidePage } from "../../guidecontent.js";
import type { GuideSpot } from "../../guidelinks.js";
import { GuideLink, takeGuideClick } from "../GuideLink/GuideLink.js";
import { cx } from "../../cx.js";
import { Icon } from "../Icon/Icon.js";
import { Button, buttonClass } from "../ui/Button.js";
import { Card } from "../ui/Card.js";
import { NAV_SUB_LINK, NavList, NavSub, navItemClass } from "../ui/NavList.js";
import { Select } from "../ui/Select.js";
import "./Guide.css";

/** The design the guide was opened from, with the way back to it. */
export interface GuideBack {
  name: string;
  resume(): void;
}

/** The guide's frame, shared with Settings (laid out like the guide): the row, its side list (a `Card` aside), its head, its main card, and the picker that stands in for the list on narrow windows. */
export const FRAME = "flex items-start gap-28 p-28 max-w-1180 mx-auto max-laptop:p-20";
export const SIDE = "flex-none w-240 p-10 sticky top-28 max-laptop:hidden";
export const SIDE_HEAD = "pt-6 px-10 pb-8 text-12 font-semibold tracking-[.04em] uppercase text-muted";
export const PICK = "hidden items-center gap-10 mb-18 max-laptop:flex";
const MAIN = "flex-1 min-w-0 px-40 py-30 max-w-820 max-laptop:p-24";
const CODE = "[font:12.5px_ui-monospace,Menlo,monospace] bg-soft px-5 py-1 rounded-4 break-all";

const attr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

/** The page's HTML with an address on each link to another guide spot, so it opens in a new tab like any link. */
const withHrefs = (html: string, href: (spot: GuideSpot) => string) =>
  html.replace(/<a data-go="([^"]*)" data-anchor="([^"]*)">/g, (_, page: string, anchor: string) => `<a href="${attr(href({ page, anchor }))}" data-go="${page}" data-anchor="${anchor}">`);

/**
 * The Guide tab: the side list of pages (a picker on narrow windows), the page, and the pager.
 * `back` names the design the guide was opened from; `path` is the address shown for a page that doesn't exist.
 */
export function Guide({ deps, slug, back, path }: { deps: GuideDeps; slug: string; back: GuideBack | null; path: string }) {
  const page = GUIDE.find((p) => p.slug === slug);

  /** The way back to the design, in the side list or beside the picker (`where` places it). */
  const backBtn = (where: string) =>
    back && (
      <button type="button" className={cx("items-center gap-8 h-36 max-w-full px-14 rounded-8 border-0 bg-soft text-14 font-medium text-muted2 whitespace-nowrap cursor-pointer hover:bg-line-soft touch:min-h-44", where)} title={`Back to ${back.name}`} onClick={() => back.resume()}>
        <Icon name="back" size={16} />
        <span className="overflow-hidden text-ellipsis">{`Back to ${back.name}`}</span>
      </button>
    );

  const side = (
    <Card as="aside" className={SIDE}>
      {backBtn("flex w-full justify-start mb-8")}
      <div className={SIDE_HEAD}>User guide</div>
      <NavList label="Guide pages">
        {GUIDE.map((p, j) => (
          <GuidePageItem key={p.slug} deps={deps} page={p} n={j} on={p === page} />
        ))}
      </NavList>
    </Card>
  );

  const pick = (
    <div className={PICK}>
      {backBtn("inline-flex justify-center flex-[0_1_auto] min-w-0")}
      <Select label="Guide page" value={page ? page.slug : ""} onChange={(e) => deps.go({ page: e.target.value, anchor: "" })}>
        {!page && (
          <option value="" disabled>
            Pick a page
          </option>
        )}
        {GUIDE.map((p, j) => (
          <option key={p.slug} value={p.slug}>
            {j ? `${j}. ${p.title}` : p.title}
          </option>
        ))}
      </Select>
    </div>
  );

  if (!page) {
    return (
      <div className={FRAME}>
        {side}
        <Card className={MAIN}>
          {pick}
          <div>
            <h1 className="m-0 mb-8 text-24 leading-[1.25] font-bold">There's no guide page here</h1>
            <p className="m-0 mb-20 text-muted">
              <code className={CODE}>{path}</code>
            </p>
            <div className="flex flex-wrap gap-8">
              <GuideLink nav={deps} spot={{ page: "index", anchor: "" }} className={buttonClass({ variant: "pri", className: "no-underline" })}>
                Go to the overview
              </GuideLink>
              <Button onClick={() => deps.designs()}>Back to designs</Button>
            </div>
          </div>
        </Card>
      </div>
    );
  }
  const i = GUIDE.indexOf(page);

  /** A link inside the page's HTML to another guide spot. */
  const goIn = (e: MouseEvent) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>("a[data-go]");
    if (!a) return;
    takeGuideClick(e, deps, { page: a.dataset.go!, anchor: a.dataset.anchor ?? "" });
  };
  /** An address outside the app: copied, since the app can't open it. */
  const copy = async (el: HTMLElement) => {
    const url = el.dataset.copy!;
    if (await copyText(url)) deps.toast(`Copied ${new URL(url).host}, paste it in your web browser.`);
    else deps.toast(`Couldn't copy: type ${url} in your web browser.`);
  };
  const click = (e: MouseEvent) => {
    goIn(e);
    const ext = (e.target as Element).closest<HTMLElement>(".ext");
    if (ext) void copy(ext);
  };
  const key = (e: KeyboardEvent) => {
    const ext = (e.target as Element).closest<HTMLElement>(".ext");
    if (ext && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      void copy(ext);
    }
  };

  return (
    <div className={FRAME}>
      {side}
      <Card className={MAIN}>
        {pick}
        <article className="prose">
          <div className="lead">{i ? `Part ${i} of ${GUIDE.length - 1}` : "User guide"}</div>
          <h1>{page.title}</h1>
          <div onClick={click} onAuxClick={goIn} onKeyDown={key} dangerouslySetInnerHTML={{ __html: withHrefs(page.html, deps.href) }} />
        </article>
        <nav className="flex gap-12 mt-36 pt-18 border-t border-line" aria-label="Previous and next page">
          <Pager deps={deps} page={GUIDE[i - 1]} dir="prev" />
          <Pager deps={deps} page={GUIDE[i + 1]} dir="next" />
        </nav>
      </Card>
    </div>
  );
}

/** A page in the side list, with its sections under it while it's open. */
function GuidePageItem({ deps, page, n, on }: { deps: GuideDeps; page: GuidePage; n: number; on: boolean }) {
  const item = (
    <GuideLink nav={deps} spot={{ page: page.slug, anchor: "" }} className={navItemClass(on)} current={on}>
      <span className={cx("w-18 flex-none text-12 tabular-nums", on ? "text-accent-ink" : "text-faint")}>{n ? String(n) : "·"}</span>
      {page.title}
    </GuideLink>
  );
  if (!on || !page.heads.length) return item;
  return (
    <>
      {item}
      <NavSub>
        {page.heads.map(([id, t]) => (
          // The `data-on` mark is `markSection`'s: it follows the section at the top as the page scrolls.
          <GuideLink key={id} nav={deps} spot={{ page: page.slug, anchor: id }} section={id} className={NAV_SUB_LINK}>
            {t}
          </GuideLink>
        ))}
      </NavSub>
    </>
  );
}

const PG = "flex-1 min-w-0 flex flex-col gap-2 px-14 py-12 border border-line rounded-10 bg-white no-underline";

function Pager({ deps, page, dir }: { deps: GuideDeps; page: GuidePage | undefined; dir: "prev" | "next" }) {
  if (!page) return <span className={cx(PG, "invisible")} aria-hidden="true" />;
  return (
    <GuideLink nav={deps} spot={{ page: page.slug, anchor: "" }} className={cx(PG, "hover:border-accent", dir === "next" && "text-right items-end")} pager={dir}>
      <span className="text-12 text-muted">{dir === "prev" ? "← Previous" : "Next →"}</span>
      <span className="text-14 font-semibold text-accent-ink">{page.title}</span>
    </GuideLink>
  );
}
