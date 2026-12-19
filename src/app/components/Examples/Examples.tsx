import { loadDesign, type Design } from "../../../core/index.js";
import { mm } from "../../format.js";
import { TEMPLATES } from "../../templates.js";
import { EXAMPLE_THUMB, summarize, type DesignSummary } from "../../thumb.js";
import { drawerParams, track } from "../../track.js";

/** A drawer's inside size, "380 × 300 × 60". */
export const size = (x: Design["drawer"]) => `${mm(x.w)} × ${mm(x.d)} × ${mm(x.h)}`;

let summaries: DesignSummary[] | undefined;
/** The examples' plans and sizes, worked out once. */
const exampleSummaries = () => (summaries ??= TEMPLATES.map((t) => summarize(loadDesign(t.text), EXAMPLE_THUMB)));

/** Home's "Start from an example": one card per template, its plan, name and size. */
export function Examples({ onCreate }: { onCreate: (d: Design) => void }) {
  const s = exampleSummaries();
  return (
    <section className="flex flex-col gap-14">
      <h2 className="text-20 font-semibold">Start from an example</h2>
      <div className="grid grid-cols-[repeat(5,minmax(0,1fr))] gap-12">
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
      className="flex min-w-0 flex-col items-stretch overflow-hidden rounded-14 border border-line bg-white px-8 pt-8 pb-10 text-left text-ink cursor-pointer hover:bg-soft"
      aria-label={`Start from ${name}`}
      onClick={() => {
        const d = loadDesign(text);
        track("design_create", { source: "example", example: name, ...drawerParams(d) });
        onCreate(d);
      }}
    >
      <span className="mb-8 flex h-112 items-center justify-center rounded-8 border border-line bg-white px-6 [&_svg]:block [&_svg]:h-auto [&_svg]:max-w-full" dangerouslySetInnerHTML={{ __html: summary.thumb }} />
      <span className="overflow-hidden px-4 text-13 font-semibold text-ellipsis whitespace-nowrap">{name}</span>
      <span className="overflow-hidden px-4 pt-2 text-12 text-muted tabular-nums text-ellipsis whitespace-nowrap">{size(summary.drawer)}</span>
    </button>
  );
}
