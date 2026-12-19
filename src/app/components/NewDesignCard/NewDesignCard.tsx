import { useState, type ReactNode } from "react";
import { newDesign, type Design, type UserDefaults } from "../../../core/index.js";
import { MEASURE } from "../../guidelinks.js";
import { estimateTiles, newDesignProblems, type NewDesignField } from "../../newdesign.js";
import { drawerParams, track } from "../../track.js";
import { GuideLink, type GuideNav } from "../GuideLink/GuideLink.js";
import { Icon } from "../Icon/Icon.js";

type Prop = "name" | "w" | "d" | "h" | "bw" | "bd";
export type NewDesignForm = Record<Prop, string>;

const num = (v: string) => {
  if (v.trim() === "") return null;
  const n = Number(v.trim().replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
};

/** The form's problems, and its drawer and bed once they make a design. */
function check(form: NewDesignForm, defaults: UserDefaults) {
  const drawer = { w: num(form.w), d: num(form.d), h: num(form.h) };
  const bed = { w: num(form.bw), d: num(form.bd) };
  const p = newDesignProblems({ drawer, bed, bedMargin: defaults.bedMargin });
  const valid = p.fields.length || p.missing.length ? null : { drawer: drawer as Design["drawer"], bed: bed as Design["bed"] };
  return { p, valid };
}

/**
 * Home's New design card: name, the drawer's inside size, the printer bed, and Create with its tile
 * estimate. The bed follows Settings until it's typed in.
 */
export function NewDesignCard({ defaults, guide, onCreate }: { defaults: UserDefaults; guide: GuideNav; onCreate: (d: Design) => void }) {
  const [typed, setTyped] = useState({ name: "", w: "", d: "", h: "" });
  const [bedTyped, setBedTyped] = useState<{ bw: string; bd: string } | null>(null);
  const form: NewDesignForm = { ...typed, ...(bedTyped ?? { bw: String(defaults.bed.w), bd: String(defaults.bed.d) }) };
  const { p, valid } = check(form, defaults);
  const drawerMsgs = p.messages.filter((m) => !/bed/i.test(m));
  const bedMsg = p.messages.find((m) => /bed/i.test(m));
  const n = valid ? estimateTiles(valid.drawer, valid.bed, defaults) : 0;

  const type = (prop: Prop, raw: string) => {
    if (prop === "bw" || prop === "bd") setBedTyped({ bw: form.bw, bd: form.bd, [prop]: raw });
    else setTyped({ ...typed, [prop]: raw });
  };
  const box = (key: NewDesignField, prefix: string, label: string, prop: Prop) => (
    <DimField className="flex-1" prefix={prefix} label={label} value={form[prop]} err={p.fields.includes(key)} onInput={(raw) => type(prop, raw)} />
  );
  const times = <span className="text-13 text-faint" aria-hidden="true">×</span>;

  function create() {
    if (!valid) return;
    const d = newDesign(form.name.trim() || "New design", valid.drawer, valid.bed, defaults);
    track("design_create", { source: "new", tiles: estimateTiles(valid.drawer, valid.bed, defaults), ...drawerParams(d) });
    onCreate(d);
  }

  return (
    <section className="card flex max-w-400 flex-[1_1_340px] flex-col gap-20 p-22" aria-label="New design">
      <Group label={<span className="gl">Name</span>}>
        <DimField className="name" label="Name" value={form.name} placeholder="New design" numeric={false} onInput={(raw) => type("name", raw)} />
      </Group>
      <Group
        label={
          <div className="gl">
            <span>Drawer, inside</span>
            <GuideLink nav={guide} spot={MEASURE} className="ilink">
              <Icon name="help" size={14} />
              How to measure
            </GuideLink>
          </div>
        }
      >
        <div className="flex items-center gap-6">
          {box("w", "W", "Drawer width", "w")}
          {times}
          {box("d", "D", "Drawer depth", "d")}
          {times}
          {box("h", "H", "Drawer height", "h")}
          <span className="text-12 text-muted">mm</span>
        </div>
        <p className="errt" hidden={!drawerMsgs.length}>
          {drawerMsgs.join(" ")}
        </p>
      </Group>
      <Group label={<span className="gl">Printer bed</span>}>
        <div className="flex items-center gap-6">
          {box("bedW", "W", "Bed width", "bw")}
          {times}
          {box("bedD", "D", "Bed depth", "bd")}
          <span className="text-12 text-muted">mm</span>
        </div>
        <p className="errt" hidden={!bedMsg}>
          {bedMsg ?? ""}
        </p>
      </Group>
      <button
        type="button"
        className="group flex h-48 w-full cursor-pointer items-center justify-between rounded-9 border-0 bg-accent px-18 text-15 font-medium text-white disabled:justify-center"
        disabled={!valid}
        onClick={create}
      >
        <span>Create</span>
        <span className="text-14 font-medium opacity-85 group-disabled:hidden">{valid ? `≈ ${n} tile${n === 1 ? "" : "s"}` : ""}</span>
      </button>
    </section>
  );
}

function Group({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      {label}
      {children}
    </div>
  );
}

/** A text box with its prefix, red when `err`. */
export function DimField({
  prefix,
  label,
  value,
  placeholder = "",
  numeric = true,
  err = false,
  className,
  onInput,
}: {
  prefix?: string;
  label: string;
  value: string;
  placeholder?: string;
  numeric?: boolean;
  err?: boolean;
  className?: string;
  onInput: (raw: string) => void;
}) {
  return (
    <label className={["dim", className, err && "err"].filter(Boolean).join(" ")}>
      {prefix && (
        <span className="pre" aria-hidden="true">
          {prefix}
        </span>
      )}
      <input type="text" value={value} placeholder={placeholder} aria-label={label} inputMode={numeric ? "decimal" : undefined} autoComplete="off" onChange={(e) => onInput(e.currentTarget.value)} />
    </label>
  );
}
