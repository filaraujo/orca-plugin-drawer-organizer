import { useId } from "react";
import type { Design, UserDefaults } from "../../../core/index.js";
import type { AccountState } from "../../accountstate.js";
import type { SavedDesign } from "../../home.js";
import meta from "../../pagemeta.json";
import { Examples } from "../Examples/Examples.js";
import { GuideLink, type GuideNav } from "../GuideLink/GuideLink.js";
import { NewDesignCard } from "../NewDesignCard/NewDesignCard.js";
import { YourDesigns, type DesignActions, type RowSummary, type StripView } from "../YourDesigns/YourDesigns.js";

/** What Home's Designs tab shows: the saved designs, what's known of each, and the account's marks. */
export interface HomeDesignsProps {
  host: boolean;
  /** Introduce the app while there are no designs. */
  intro: boolean;
  defaults: UserDefaults;
  designs: readonly SavedDesign[];
  summaries: ReadonlyMap<string, RowSummary>;
  marks: Readonly<Record<string, string>>;
  strip: StripView | null;
  signedIn: boolean;
  account?: AccountState;
  guide: GuideNav;
  create(d: Design): void;
  actions: DesignActions;
}

/** What goes in Home's grid: the intro, the New design card, the examples and "Your designs". */
export function HomeDesigns(p: HomeDesignsProps) {
  const heading = useId();
  return (
    <>
      {p.intro && !p.designs.length && (
        <section className="flex-[1_0_100%]" aria-labelledby={heading}>
          <h1 id={heading} className="mb-2 text-28 leading-[1.2] font-bold">
            {meta.home.heading}
          </h1>
          <p className="max-w-[720px] text-16 leading-normal text-muted2">
            {`${meta.home.intro} `}
            <GuideLink nav={p.guide} spot={{ page: "first-insert", anchor: "" }} className="font-semibold text-accent-ink underline">
              See how it works
            </GuideLink>
          </p>
        </section>
      )}
      <NewDesignCard defaults={p.defaults} guide={p.guide} onCreate={p.create} />
      <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-8">
        <Examples onCreate={p.create} />
        <YourDesigns
          host={p.host}
          designs={p.designs}
          summaries={p.summaries}
          marks={p.marks}
          strip={p.strip}
          signedIn={p.signedIn}
          account={p.account}
          actions={p.actions}
        />
      </div>
    </>
  );
}
