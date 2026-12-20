import type { KeyboardEvent, MouseEvent } from "react";
import { copyText } from "../../clipboard.js";
import { cx } from "../../cx.js";
import type { GuideDeps } from "../../guide.js";
import { GUIDE, type GuidePage } from "../../guidecontent.js";
import { Button, buttonLook } from "../Button/Button.js";
import { Card } from "../Card/Card.js";
import { GuideLink, guideLink, takeGuideClick } from "../GuideLink/GuideLink.js";
import { Icon } from "../Icon/Icon.js";
import { PAGES_FRAME, PagePicker, SideItem, SideList, SideSection, SideSections } from "../SidePages/SidePages.js";
import { GUIDE_CARD, PROSE, TITLE } from "./prose.js";

/** The design the guide was opened from, with the way back to it. */
export interface GuideBack {
  name: string;
  resume(): void;
}

/**
 * The Guide tab: the side list of pages (a picker on narrow windows), the page, and the pager.
 * `back` names the design the guide was opened from; `path` is the address shown for a page that doesn't exist.
 */
export function Guide({ deps, slug, back, path }: { deps: GuideDeps; slug: string; back: GuideBack | null; path: string }) {
  const page = GUIDE.find((p) => p.slug === slug);

  const side = (
    <SideList title="User guide" label="Guide pages" above={back && <BackButton back={back} className="mb-2 flex w-full justify-start" />}>
      {GUIDE.map((p, j) => (
        <GuidePageItem key={p.slug} deps={deps} page={p} n={j} on={p === page} />
      ))}
    </SideList>
  );

  const pick = (
    <PagePicker label="Guide page" value={page ? page.slug : ""} onPick={(slug) => deps.go({ page: slug, anchor: "" })} before={back && <BackButton back={back} className="inline-flex min-w-0 justify-center" />}>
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
    </PagePicker>
  );

  if (!page) {
    return (
      <div className={PAGES_FRAME}>
        {side}
        <Card as="div" className={GUIDE_CARD}>
          {pick}
          <h1 className={cx(TITLE, "mb-2")}>There's no guide page here</h1>
          <p className="mb-5 text-muted">
            <code className="rounded-4 bg-soft px-1.25 py-px font-mono text-[12.5px] leading-[normal] break-all">{path}</code>
          </p>
          <div className="flex flex-wrap gap-2">
            <GuideLink nav={deps} spot={{ page: "index", anchor: "" }} className={buttonLook({ tone: "primary" })}>
              Go to the overview
            </GuideLink>
            <Button onClick={() => deps.designs()}>
              Back to designs
            </Button>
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
    const ext = (e.target as Element).closest<HTMLElement>("[data-copy]");
    if (ext) void copy(ext);
  };
  const key = (e: KeyboardEvent) => {
    const ext = (e.target as Element).closest<HTMLElement>("[data-copy]");
    if (ext && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      void copy(ext);
    }
  };

  return (
    <div className={PAGES_FRAME}>
      {side}
      <Card as="div" className={GUIDE_CARD}>
        {pick}
        <article className={PROSE}>
          <div className="mb-1.5 text-12 font-semibold tracking-[.04em] text-muted uppercase">{i ? `Part ${i} of ${GUIDE.length - 1}` : "User guide"}</div>
          <h1 className={cx(TITLE, "mb-1.5")}>{page.title}</h1>
          {/* Catches clicks and keys from the links and copy buttons in the page's HTML, which are focusable themselves. */}
          {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
          <div onClick={click} onAuxClick={goIn} onKeyDown={key} dangerouslySetInnerHTML={{ __html: page.html }} />
        </article>
        <nav className="mt-9 flex gap-3 border-t border-line pt-4.5" aria-label="Previous and next page">
          <Pager deps={deps} page={GUIDE[i - 1]} dir="prev" />
          <Pager deps={deps} page={GUIDE[i + 1]} dir="next" />
        </nav>
      </Card>
    </div>
  );
}

function BackButton({ back, className }: { back: GuideBack; className: string }) {
  return (
    <button type="button" className={cx("h-9 max-w-full cursor-pointer items-center gap-2 rounded-8 bg-soft px-3.5 text-14 font-medium text-muted2 whitespace-nowrap hover:bg-soft2 touch:min-h-11", className)} title={`Back to ${back.name}`} onClick={() => back.resume()}>
      <Icon name="back" size={16} />
      <span className="truncate">{`Back to ${back.name}`}</span>
    </button>
  );
}

/** A page in the side list, with its sections under it while it's open. */
function GuidePageItem({ deps, page, n, on }: { deps: GuideDeps; page: GuidePage; n: number; on: boolean }) {
  const item = (
    <SideItem on={on} num={n ? String(n) : "·"} {...guideLink(deps, { page: page.slug, anchor: "" })}>
      {page.title}
    </SideItem>
  );
  if (!on || !page.heads.length) return item;
  return (
    <>
      {item}
      <SideSections>
        {page.heads.map(([id, t]) => (
          // The `data-on` mark is `markSection`'s: it follows the section at the top as the page scrolls.
          <SideSection key={id} section={id} {...guideLink(deps, { page: page.slug, anchor: id })}>
            {t}
          </SideSection>
        ))}
      </SideSections>
    </>
  );
}

/** A box of the pager; a missing page keeps its half empty. */
const PAGER = "flex min-w-0 flex-1 flex-col gap-0.5 rounded-10 border border-line px-3.5 py-3";

function Pager({ deps, page, dir }: { deps: GuideDeps; page: GuidePage | undefined; dir: "prev" | "next" }) {
  if (!page) return <span className={cx(PAGER, "invisible")} aria-hidden="true" />;
  return (
    <GuideLink nav={deps} spot={{ page: page.slug, anchor: "" }} className={cx(PAGER, "bg-white hover:border-accent", dir === "next" && "items-end text-right")}>
      <span className="text-12 text-muted">{dir === "prev" ? "← Previous" : "Next →"}</span>
      <span className="text-14 font-semibold text-accent-ink">{page.title}</span>
    </GuideLink>
  );
}
