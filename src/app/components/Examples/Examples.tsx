import { loadDesign, type Design } from "../../../core/index.js";
import { mm } from "../../format.js";
import { TEMPLATES } from "../../templates.js";
import { EXAMPLE_THUMB, summarize, type DesignSummary } from "../../thumb.js";
import { drawerParams, track } from "../../track.js";
import "./Examples.css";

/** A drawer's inside size, "380 × 300 × 60". */
export const size = (x: Design["drawer"]) => `${mm(x.w)} × ${mm(x.d)} × ${mm(x.h)}`;

let summaries: DesignSummary[] | undefined;
/** The examples' plans and sizes, worked out once. */
const exampleSummaries = () => (summaries ??= TEMPLATES.map((t) => summarize(loadDesign(t.text), EXAMPLE_THUMB)));

/** Home's "Start from an example": one card per template, its plan, name and size. */
export function Examples({ onCreate }: { onCreate: (d: Design) => void }) {
  const s = exampleSummaries();
  return (
    <section className="col gap14">
      <h2 className="h2">Start from an example</h2>
      <div className="examples">
        {TEMPLATES.map((t, i) => (
          <ExampleCard key={t.name} name={t.name} text={t.text} summary={s[i]} onCreate={onCreate} />
        ))}
      </div>
    </section>
  );
}

export function ExampleCard({ name, text, summary, onCreate }: { name: string; text: string; summary: DesignSummary; onCreate: (d: Design) => void }) {
  return (
    <button
      type="button"
      className="ex-card"
      aria-label={`Start from ${name}`}
      onClick={() => {
        const d = loadDesign(text);
        track("design_create", { source: "example", example: name, ...drawerParams(d) });
        onCreate(d);
      }}
    >
      <span className="ex-plan" dangerouslySetInnerHTML={{ __html: summary.thumb }} />
      <span className="ex-name">{name}</span>
      <span className="ex-size">{size(summary.drawer)}</span>
    </button>
  );
}
