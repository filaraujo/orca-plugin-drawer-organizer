import { useState, type ReactNode } from "react";
import { newDesign, type Design, type UserDefaults } from "../../../core/index.js";
import { MEASURE } from "../../guidelinks.js";
import { estimateTiles, newDesignProblems, type NewDesignField } from "../../newdesign.js";
import { drawerParams, track } from "../../track.js";
import { Card } from "../Card/Card.js";
import { DimField } from "../Controls/Controls.js";
import { ErrorText } from "../ErrorText/ErrorText.js";
import { GuideTextLink, type GuideNav } from "../GuideLink/GuideLink.js";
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
    <Card className="flex max-w-[400px] flex-[1_1_340px] flex-col gap-5 p-5.5" aria-label="New design">
      <Group label={<span className="text-12 font-semibold text-muted">Name</span>}>
        <DimField large label="Name" value={form.name} placeholder="New design" numeric={false} onInput={(raw) => type("name", raw)} />
      </Group>
      <Group
        label={
          <div className="flex items-center justify-between gap-2 text-12 font-semibold text-muted">
            <span>Drawer, inside</span>
            <GuideTextLink nav={guide} spot={MEASURE}>
              <Icon name="help" size={14} />
              How to measure
            </GuideTextLink>
          </div>
        }
      >
        <div className="flex items-center gap-1.5">
          {box("w", "W", "Drawer width", "w")}
          {times}
          {box("d", "D", "Drawer depth", "d")}
          {times}
          {box("h", "H", "Drawer height", "h")}
          <span className="text-12 text-muted">mm</span>
        </div>
        <ErrorText hidden={!drawerMsgs.length}>{drawerMsgs.join(" ")}</ErrorText>
      </Group>
      <Group label={<span className="text-12 font-semibold text-muted">Printer bed</span>}>
        <div className="flex items-center gap-1.5">
          {box("bedW", "W", "Bed width", "bw")}
          {times}
          {box("bedD", "D", "Bed depth", "bd")}
          <span className="text-12 text-muted">mm</span>
        </div>
        <ErrorText hidden={!bedMsg}>{bedMsg ?? ""}</ErrorText>
      </Group>
      <button
        type="button"
        className="flex h-12 w-full items-center justify-between rounded-9 bg-accent px-4.5 text-15 font-medium text-white enabled:cursor-pointer disabled:cursor-not-allowed disabled:justify-center disabled:opacity-45"
        disabled={!valid}
        onClick={create}
      >
        <span>Create</span>
        {valid && <span className="text-14 opacity-85">{`≈ ${n} tile${n === 1 ? "" : "s"}`}</span>}
      </button>
    </Card>
  );
}

function Group({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      {label}
      {children}
    </div>
  );
}
