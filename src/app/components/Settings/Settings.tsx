import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from "react";
import type { UserDefaults } from "../../../core/index.js";
import { cx } from "../../cx.js";
import type { Devices, DevicesView } from "../../devices.js";
import { createStore, useStore } from "../../store.js";
import { appTakesClick, SETTINGS_SECTIONS, type GuideSpot } from "../../guidelinks.js";
import type { SettingsPage } from "../../route.js";
import { sectionAtTop } from "../../sectionattop.js";
import { APP_VERSION } from "../../version.js";
import { AccountGlyph } from "../AccountGlyph/AccountGlyph.js";
import { DevicesCard } from "../Devices/DevicesCard.js";
import { Icon } from "../Icon/Icon.js";
import { Menu } from "../Menu/Menu.js";
import { propertyRows, type Row as PropertyRow } from "../Properties/Properties.js";
import { PAGES_FRAME, PagePicker, SideList } from "../SidePages/SidePages.js";

/** Where the guide links go: Home's guide view, at `href` when opened in a new tab. */
export interface GuideNav {
  go(spot: GuideSpot): void;
  href(spot: GuideSpot): string;
}

export interface SettingsProps {
  page: SettingsPage;
  /** Picks a page of the side list (Home pushes it to the address bar). */
  onPage(page: SettingsPage): void;
  href(page: SettingsPage): string;
  guide: GuideNav;
  defaults: UserDefaults;
  /** Bumped to draw the form again from `defaults` (Home's `settingsKey`); a typed size doesn't, so it stays under the caret. */
  formKey: number;
  /** A typed size, saved without a redraw unless it `flips` a control; a picked one redraws. */
  onType(change: (x: UserDefaults) => void, flips: boolean): void;
  onPick(change: (x: UserDefaults) => void): void;
  /** The scoop size the Finish row brings back when it's turned on again (Home keeps it). */
  lastScoop: { mm: number };
  /** The designs "Copy from a design…" lists. */
  designs: readonly { id: string; name: string }[];
  onCopy(id: string): void;
  onReset(): void;
  /** Signed in: the account's devices, for the Devices page. */
  devices: { devices: Devices; email: string } | null;
}

const SECTIONS = Object.keys(SETTINGS_SECTIONS);
const NO_DEVICES: DevicesView = { list: null, failed: false, busy: new Set() };
/** Signed out: no devices, and nothing that changes them. */
const NONE = createStore<DevicesView>(NO_DEVICES);

/** Settings (#338): a side list like the User guide's, with General and, while signed in, Devices. */
export function Settings(props: SettingsProps) {
  const { page, devices } = props;
  // The same view when built ahead of the app (src/app/pages), so the page's static HTML matches.
  const list = useStore(devices?.devices.store ?? NONE, (s) => s.list);
  const cards = useRef<HTMLDivElement>(null);
  // The list loads the first time it shows, and again after signing out and in (`reset`).
  useEffect(() => devices?.devices.ensure(), [devices, list]);

  const pick = (p: SettingsPage) => p !== page && props.onPage(p);
  const item = (p: SettingsPage, glyph: "sliders" | "devices", label: string, extra?: ReactNode) => {
    const on = p === page;
    return (
      <a
        className={cx("nl", on && "on")}
        href={props.href(p)}
        aria-current={on ? "page" : undefined}
        onClick={(e) => {
          if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          pick(p);
        }}
      >
        <AccountGlyph name={glyph} />
        {label}
        {extra}
      </a>
    );
  };

  return (
    <div className={cx(PAGES_FRAME, "max-[599.98px]:p-3")}>
      <SideList title="Settings" label="Settings pages">
        {item("defaults", "sliders", "General")}
        {page === "defaults" && <Jumps cards={cards} />}
        {devices && item("devices", "devices", "Devices", list && <span className="ct">{String(list.length)}</span>)}
      </SideList>
      <div ref={cards} className="max-w-170 min-w-0 flex-1">
        {devices && (
          <PagePicker label="Settings page" value={page} onPick={(p) => pick(p as SettingsPage)}>
            <option value="defaults">General</option>
            <option value="devices">Devices</option>
          </PagePicker>
        )}
        {page === "devices" && devices ? <DevicesCard devices={devices.devices} email={devices.email} /> : <General {...props} />}
        <p className="muted mt-3 text-center tabular-nums">
          {`v${APP_VERSION} · `}
          <GuideLink guide={props.guide} spot={{ page: "index", anchor: "" }} className="ilink">
            User guide
          </GuideLink>
        </p>
      </div>
    </div>
  );
}

/** General's sub-list: one entry per card, marking the card at the top as the page scrolls (#382). */
function Jumps({ cards }: { cards: RefObject<HTMLDivElement | null> }) {
  const [at, setAt] = useState(SECTIONS[0]);
  useEffect(() => {
    const mark = () => {
      const el = cards.current;
      if (!el?.getClientRects().length) return; // Home is hidden behind the editor
      const top = sectionAtTop([...el.querySelectorAll<HTMLElement>("section[data-section]")], true);
      if (top) setAt(top);
    };
    window.addEventListener("scroll", mark, { passive: true });
    return () => window.removeEventListener("scroll", mark);
  }, [cards]);
  const jump = (e: MouseEvent, title: string) => {
    e.preventDefault();
    cards.current?.querySelector(`[data-section="${title}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <div className="sub">
      {SECTIONS.map((title) => (
        <a key={title} href="#" data-section={title} className={at === title ? "on" : undefined} onClick={(e) => jump(e, title)}>
          {title}
        </a>
      ))}
    </div>
  );
}

/** The General page: the defaults for new designs, one card per section (#382). */
function General({ defaults, formKey, onType, onPick, lastScoop, designs, onCopy, onReset, guide }: SettingsProps) {
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const p = useMemo(() => {
    const c = propertyRows({ values: defaults, type: onType, pick: onPick, live: false, prefixAll: false, lastScoop, errs: NO_ERRORS, formKey });
    return {
      bedSize: c.bedSize(),
      bedMargin: c.bedMargin(),
      clearance: c.clearance(),
      gap: c.gap(),
      thickness: c.thickness(),
      seamWall: c.seamWall(),
      corner: c.corner(),
      dividerHeight: c.dividerHeight(),
      notchShape: c.notchShape(),
      notchSize: c.notchSize(),
      junctions: c.junctions(),
      floor: c.floor(),
      topEdge: c.topEdge(),
    };
  }, [defaults, onType, onPick, lastScoop, formKey]);
  const section = (title: string, children: ReactNode) => (
    <section className="card flex scroll-mt-4 flex-col px-6 pt-4 pb-2.5 max-[599.98px]:px-4" data-section={title} aria-label={title}>
      <div className="flex min-h-8 items-center gap-0.5 pb-1.5">
        <h3 className="text-15 font-semibold">{title}</h3>
        <GuideLink guide={guide} spot={SETTINGS_SECTIONS[title]} className={HELP} label={`${title} in the guide`}>
          <Icon name="help" size={14} />
        </GuideLink>
      </div>
      <div>{children}</div>
    </section>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 px-0.5 pt-1">
        <div className="flex flex-col gap-0.5">
          <h2 className="h2">General</h2>
          <span className="s13">Defaults for new designs. Sizes in mm.</span>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn h-10 rounded-9" disabled={!designs.length} onClick={(e) => setMenu(menu ? null : e.currentTarget)}>
            Copy from a design…
          </button>
          <button type="button" className="btn h-10 rounded-9 text-warn-ink" onClick={onReset}>
            Reset
          </button>
        </div>
      </div>
      {menu && (
        <Menu anchor={menu} onClose={() => setMenu(null)}>
          {designs.map((d) => (
            <button
              key={d.id}
              type="button"
              className="mi"
              role="menuitem"
              onClick={() => {
                setMenu(null);
                onCopy(d.id);
              }}
            >
              {d.name}
            </button>
          ))}
        </Menu>
      )}
      {section(
        "Printer bed",
        <>
          <Row label="Size" controls={p.bedSize} />
          <Row label="Margin" controls={p.bedMargin} />
        </>,
      )}
      {section(
        "Fit and clearance",
        <>
          <Row label="Clearance, each side" controls={p.clearance} />
          <Row label="Seam gap" controls={p.gap} />
        </>,
      )}
      {section(
        "Walls",
        <>
          <Row label="Thickness" controls={p.thickness} />
          <Row label="Seam walls" controls={p.seamWall} pk />
          <Row label="Corner radius" controls={p.corner} />
        </>,
      )}
      {section(
        "Dividers",
        <>
          <Row label="Height" controls={p.dividerHeight} pk />
          <Row label="Finger notch" controls={p.notchShape} pk />
          <Row label="Notch size" controls={p.notchSize} />
          <Row label="Junctions" controls={p.junctions} pk />
        </>,
      )}
      {section(
        "Finish",
        <>
          <Row label="Floor fillet" controls={p.floor} pk />
          <Row label="Top edge" controls={p.topEdge} pk />
        </>,
      )}
    </div>
  );
}

/** The link to a section's part of the guide, beside its title. */
const HELP =
  "inline-flex size-5.5 flex-none items-center justify-center rounded-6 text-faint hover:bg-soft hover:text-accent-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent";

const NO_ERRORS = new Map<never, string>();

/**
 * A row's controls. `propertyRows` draws them for the Design tab too, so their looks here are descendant
 * variants: 96 px fields (on phones they share the width), and picture buttons as wide as their words.
 */
const CONTROLS = cx(
  "flex flex-wrap items-center gap-1.5",
  "[&>.dim]:w-24 [&>.dim]:flex-none max-[599.98px]:[&>.dim]:max-w-30 max-[599.98px]:[&>.dim]:flex-[1_1_96px]",
  "[&>.pseg]:my-0.5 max-[599.98px]:[&>.pseg]:flex-wrap [&>.pseg_button]:w-auto [&>.pseg_button]:px-3 [&>.pseg+.dim]:ml-1 max-[599.98px]:[&>.pseg+.dim]:ml-0",
  "[&>.pic]:ml-2.5",
);

/** One labelled row; a row that starts with picture buttons (`.pseg`) gets the `pk` layout. */
function Row({ label, controls, pk = false }: { label: string; controls: PropertyRow; pk?: boolean }) {
  return (
    <div className={cx("grid min-h-12 grid-cols-[180px_1fr] items-start gap-4 border-t border-hair2 text-14 first:border-t-0 max-[599.98px]:grid-cols-1 max-[599.98px]:gap-0", pk ? "py-1" : "py-1.5")}>
      <span className="leading-10 max-[599.98px]:leading-7">{label}</span>
      <div className={CONTROLS}>{controls.node}</div>
    </div>
  );
}

/** A guide link, as `GuideLink` in `components/GuideLink`: opens the guide in the app, or in a new tab as a plain link would. */
function GuideLink({ guide, spot, className, label, children }: { guide: GuideNav; spot: GuideSpot; className: string; label?: string; children: ReactNode }) {
  const href = guide.href(spot);
  const take = (e: MouseEvent) => {
    if (e.button > 1 || !appTakesClick(e.nativeEvent, href)) return;
    e.preventDefault();
    guide.go(spot);
  };
  return (
    <a className={className} href={href} aria-label={label} title={label} onClick={take} onAuxClick={take}>
      {children}
    </a>
  );
}
