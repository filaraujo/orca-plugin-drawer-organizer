import type { Design, UserDefaults } from "../../../core/index.js";
import type { AccountState } from "../../accountstate.js";
import type { SavedDesign } from "../../home.js";
import type { HomeStore } from "../../homestore.js";
import meta from "../../pagemeta.json";
import { Examples } from "../Examples/Examples.js";
import { GuideLink, type GuideNav } from "../GuideLink/GuideLink.js";
import { NewDesignCard } from "../NewDesignCard/NewDesignCard.js";
import type { ProjectActions } from "../Projects/Projects.js";
import { YourDesigns, type DesignActions, type RowSummary, type StripView } from "../YourDesigns/YourDesigns.js";
import "./HomeDesigns.css";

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
  store: HomeStore;
  account?: AccountState;
  guide: GuideNav;
  create(d: Design): void;
  actions: DesignActions;
  projectActions: ProjectActions;
}

/** What goes in Home's `.home-grid`: the intro, the New design card, the examples and "Your designs". */
export function HomeDesigns(p: HomeDesignsProps) {
  return (
    <>
      {p.intro && !p.designs.length && (
        <section className="intro">
          <h1>{meta.home.heading}</h1>
          <p>
            {`${meta.home.intro} `}
            <GuideLink nav={p.guide} spot={{ page: "first-insert", anchor: "" }}>
              See how it works
            </GuideLink>
          </p>
        </section>
      )}
      <NewDesignCard defaults={p.defaults} guide={p.guide} onCreate={p.create} />
      <div className="home-right">
        <Examples onCreate={p.create} />
        <YourDesigns
          host={p.host}
          designs={p.designs}
          summaries={p.summaries}
          marks={p.marks}
          strip={p.strip}
          signedIn={p.signedIn}
          store={p.store}
          account={p.account}
          actions={p.actions}
          projectActions={p.projectActions}
        />
      </div>
    </>
  );
}
