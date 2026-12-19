import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode, type RefObject } from "react";
import type { UserDefaults } from "../../../core/index.js";
import type { Devices, DevicesView } from "../../devices.js";
import type { Child } from "../../dom.js";
import { appTakesClick, SETTINGS_SECTIONS, type GuideSpot } from "../../guidelinks.js";
import { properties } from "../../properties.js";
import type { SettingsPage } from "../../route.js";
import { sectionAtTop } from "../../sectionattop.js";
import { APP_VERSION } from "../../version.js";
import { AccountGlyph } from "../AccountGlyph/AccountGlyph.js";
import { DevicesCard } from "../Devices/DevicesCard.js";
import { Icon } from "../Icon/Icon.js";
import { Menu } from "../Menu/Menu.js";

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
        className={`nl${on ? " on" : ""}`}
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
    <div className="guide set">
      <aside className="card guide-side">
        <div className="h">Settings</div>
        <nav className="navlist" aria-label="Settings pages">
          {item("defaults", "sliders", "General")}
          {page === "defaults" && <Jumps cards={cards} />}
          {devices && item("devices", "devices", "Devices", list && <span className="ct">{String(list.length)}</span>)}
        </nav>
      </aside>
      <div ref={cards} className="settings">
        {devices && (
          <div className="guide-pick">
            <div className="sel">
              <select aria-label="Settings page" value={page} onChange={(e) => pick(e.target.value as SettingsPage)}>
                <option value="defaults">General</option>
                <option value="devices">Devices</option>
              </select>
            </div>
          </div>
        )}
        {page === "devices" && devices ? <DevicesCard devices={devices.devices} email={devices.email} /> : <General {...props} />}
        <p className="muted ver">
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
      const top = sectionAtTop([...el.querySelectorAll<HTMLElement>(".gc[data-section]")], true);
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
function General({ defaults, onType, onPick, lastScoop, designs, onCopy, onReset, guide }: SettingsProps) {
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  // The fields stay h()-built, shared with the Inspector, until its own PR of #397 moves them.
  // Built ahead of the app (src/app/pages) there's no DOM to make them in: the rows come out empty, and the app fills them.
  const p = useMemo(() => {
    if (typeof document === "undefined") return null;
    const c = properties({ values: defaults, type: onType, pick: onPick, live: false, prefixAll: false, lastScoop });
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
  }, [defaults, onType, onPick, lastScoop]);
  const section = (title: string, children: ReactNode) => (
    <section className="card gc" data-section={title} aria-label={title}>
      <div className="sec-h">
        <h3 className="st">{title}</h3>
        <GuideLink guide={guide} spot={SETTINGS_SECTIONS[title]} className="gq" label={`${title} in the guide`}>
          <Icon name="help" size={14} />
        </GuideLink>
      </div>
      {children}
    </section>
  );

  return (
    <div className="gen">
      <div className="ph">
        <div className="t">
          <h2 className="h2">General</h2>
          <span className="s13">Defaults for new designs. Sizes in mm.</span>
        </div>
        <div className="acts">
          <button type="button" className="btn" disabled={!designs.length} onClick={(e) => setMenu(menu ? null : e.currentTarget)}>
            Copy from a design…
          </button>
          <button type="button" className="btn reset" onClick={onReset}>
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
          <Row label="Size" controls={p?.bedSize ?? []} />
          <Row label="Margin" controls={p?.bedMargin ?? []} />
        </>,
      )}
      {section(
        "Fit and clearance",
        <>
          <Row label="Clearance, each side" controls={p?.clearance ?? []} />
          <Row label="Seam gap" controls={p?.gap ?? []} />
        </>,
      )}
      {section(
        "Walls",
        <>
          <Row label="Thickness" controls={p?.thickness ?? []} />
          <Row label="Seam walls" controls={p?.seamWall ?? []} />
          <Row label="Corner radius" controls={p?.corner ?? []} />
        </>,
      )}
      {section(
        "Dividers",
        <>
          <Row label="Height" controls={p?.dividerHeight ?? []} />
          <Row label="Finger notch" controls={p?.notchShape ?? []} />
          <Row label="Notch size" controls={p?.notchSize ?? []} />
          <Row label="Junctions" controls={p?.junctions ?? []} />
        </>,
      )}
      {section(
        "Finish",
        <>
          <Row label="Floor fillet" controls={p?.floor ?? []} />
          <Row label="Top edge" controls={p?.topEdge ?? []} />
        </>,
      )}
    </div>
  );
}

/** One labelled row; a row of picture buttons (`.pseg`) gets the `pk` layout. */
function Row({ label, controls }: { label: string; controls: Child[] }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => box.current?.replaceChildren(...nodes(controls)), [controls]);
  const pk = controls.some((c) => c instanceof HTMLElement && c.classList.contains("pseg"));
  return (
    <div className={pk ? "r pk" : "r"}>
      <span>{label}</span>
      <div ref={box} className="c" />
    </div>
  );
}

/** h()'s children, flattened to what `replaceChildren` takes. */
function nodes(children: Child[]): (Node | string)[] {
  return children.flatMap((c) => (Array.isArray(c) ? nodes(c) : c === null || c === undefined || c === false ? [] : [c instanceof Node ? c : String(c)]));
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
