import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode, type RefObject } from "react";
import type { UserDefaults } from "../../../core/index.js";
import type { Devices, DevicesView } from "../../devices.js";
import { appTakesClick, SETTINGS_SECTIONS, type GuideSpot } from "../../guidelinks.js";
import type { SettingsPage } from "../../route.js";
import { sectionAtTop } from "../../sectionattop.js";
import { APP_VERSION } from "../../version.js";
import { AccountGlyph } from "../AccountGlyph/AccountGlyph.js";
import { cx } from "../../cx.js";
import { DevicesCard } from "../Devices/DevicesCard.js";
import { FRAME, PICK, SIDE, SIDE_HEAD } from "../Guide/Guide.js";
import { Icon } from "../Icon/Icon.js";
import { Button } from "../ui/Button.js";
import { Card } from "../ui/Card.js";
import { NAV_SUB_LINK, NavList, NavSub, navItemClass } from "../ui/NavList.js";
import { Select } from "../ui/Select.js";
import { Menu, MenuItem } from "../Menu/Menu.js";
import { propertyRows, type Row as PropertyRow } from "../Properties/Properties.js";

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
const noDevices = () => NO_DEVICES;
const unsubscribed = () => () => {};

/** Settings (#338): a side list like the User guide's, with General and, while signed in, Devices. */
export function Settings(props: SettingsProps) {
  const { page, devices } = props;
  // The same view when built ahead of the app (src/app/pages), so the page's static HTML matches.
  const view = devices?.devices.view ?? noDevices;
  const { list } = useSyncExternalStore(devices?.devices.on ?? unsubscribed, view, view);
  const cards = useRef<HTMLDivElement>(null);
  // The list loads the first time it shows, and again after signing out and in (`reset`).
  useEffect(() => devices?.devices.ensure(), [devices, list]);

  const pick = (p: SettingsPage) => p !== page && props.onPage(p);
  const item = (p: SettingsPage, glyph: "sliders" | "devices", label: string, extra?: ReactNode) => {
    const on = p === page;
    return (
      <a
        className={navItemClass(on)}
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
    <div className={cx(FRAME, "max-phone:p-12")}>
      <Card as="aside" className={SIDE}>
        <div className={SIDE_HEAD}>Settings</div>
        <NavList label="Settings pages">
          {item("defaults", "sliders", "General")}
          {page === "defaults" && <Jumps cards={cards} />}
          {devices && item("devices", "devices", "Devices", list && <span className="ml-auto text-12 font-medium text-muted tabular-nums">{String(list.length)}</span>)}
        </NavList>
      </Card>
      <div ref={cards} className="flex-1 min-w-0 max-w-680">
        {devices && (
          <div className={PICK}>
            <Select label="Settings page" value={page} onChange={(e) => pick(e.target.value as SettingsPage)}>
              <option value="defaults">General</option>
              <option value="devices">Devices</option>
            </Select>
          </div>
        )}
        {page === "devices" && devices ? <DevicesCard devices={devices.devices} email={devices.email} /> : <General {...props} />}
        <p className="mt-12 text-center text-12 text-muted tabular-nums">
          {`v${APP_VERSION} · `}
          <GuideLink guide={props.guide} spot={{ page: "index", anchor: "" }} className="inline-flex cursor-pointer items-center gap-4 text-12 font-semibold text-accent-ink no-underline hover:underline">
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
    <NavSub>
      {SECTIONS.map((title) => (
        <a key={title} href="#" data-section={title} data-on={at === title ? "" : undefined} className={NAV_SUB_LINK} onClick={(e) => jump(e, title)}>
          {title}
        </a>
      ))}
    </NavSub>
  );
}

/** The General page: the defaults for new designs, one card per section (#382). */
function General({ defaults, onType, onPick, lastScoop, designs, onCopy, onReset, guide }: SettingsProps) {
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  // The fields show `defaults` when drawn: new defaults (a copy, a reset, a value typed) draw them again.
  const [drawn, setDrawn] = useState({ defaults, formKey: 0 });
  if (drawn.defaults !== defaults) setDrawn({ defaults, formKey: drawn.formKey + 1 });
  const formKey = drawn.defaults === defaults ? drawn.formKey : drawn.formKey + 1;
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
    <Card as="section" className="flex flex-col gap-0 pt-16 px-24 pb-10 scroll-mt-16 max-phone:px-16" data-section={title} aria-label={title}>
      <div className="flex items-center gap-2 min-h-32 pb-6">
        <h3 className="text-15 font-semibold text-ink">{title}</h3>
        <GuideLink
          guide={guide}
          spot={SETTINGS_SECTIONS[title]}
          className="inline-flex items-center justify-center flex-none w-22 h-22 rounded-6 text-faint hover:bg-soft hover:text-accent-ink focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2"
          label={`${title} in the guide`}>
          <Icon name="help" size={14} />
        </GuideLink>
      </div>
      {children}
    </Card>
  );

  return (
    <div className="flex flex-col gap-16">
      <div className="flex items-center justify-between flex-wrap gap-12 pt-4 px-2">
        <div className="flex flex-col gap-2">
          <h2 className="text-20 font-semibold">General</h2>
          <span className="text-13 text-muted2">Defaults for new designs. Sizes in mm.</span>
        </div>
        <div className="flex gap-8">
          <Button size="tall" disabled={!designs.length} onClick={(e) => setMenu(menu ? null : e.currentTarget)}>
            Copy from a design…
          </Button>
          <button type="button" className="inline-flex items-center justify-center gap-8 h-40 px-14 rounded-9 border border-line2 bg-white text-14 font-medium text-warn-ink whitespace-nowrap cursor-pointer touch:min-h-44" onClick={onReset}>
            Reset
          </button>
        </div>
      </div>
      {menu && (
        <Menu anchor={menu} onClose={() => setMenu(null)}>
          {designs.map((d) => (
            <MenuItem
              key={d.id}
              role="menuitem"
              onClick={() => {
                setMenu(null);
                onCopy(d.id);
              }}
            >
              {d.name}
            </MenuItem>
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

const NO_ERRORS = new Map<never, string>();

/** A row's controls, as Properties draws them (glyph buttons `[data-glyph-seg]`, 96px size fields `[data-field]`, pictures `[data-pic]`), spaced for Settings. */
const CONTROLS = cx(
  "flex flex-wrap items-center gap-6",
  "[&_[data-field]]:w-96 [&_[data-field]]:flex-none",
  "[&>[data-glyph-seg]]:my-2 [&_[data-glyph-seg]+[data-field]]:ml-4 [&_[data-glyph-seg]_button]:w-auto [&_[data-glyph-seg]_button]:px-12 [&_[data-glyph-seg]_button]:py-0 [&_[data-pic]]:ml-10",
  // Phones: each label above its controls, which get the card's full width.
  "max-phone:[&_[data-field]]:flex-[1_1_96px] max-phone:[&_[data-field]]:max-w-120 max-phone:[&_[data-glyph-seg]+[data-field]]:ml-0 max-phone:[&_[data-glyph-seg]]:flex-wrap",
);

/** One labelled row (the controls are Properties'); a row that starts with glyph buttons gets the `pk` layout. */
function Row({ label, controls, pk = false }: { label: string; controls: PropertyRow; pk?: boolean }) {
  return (
    <div
      className={cx(
        "grid grid-cols-[180px_1fr] items-start gap-16 min-h-48 text-14 border-t border-soft-alt [div:first-child+&]:border-t-0 max-phone:grid-cols-[minmax(0,1fr)] max-phone:gap-0",
        pk ? "py-4" : "py-6",
      )}
    >
      <span className="leading-40 max-phone:leading-28">{label}</span>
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
