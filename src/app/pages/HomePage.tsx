import { HomeDesigns, type HomeDesignsProps } from "../components/HomeDesigns/HomeDesigns.js";

/** Home's own page, `/`: the intro, the New design card, the examples and "Your designs". */
export function HomePage(props: HomeDesignsProps) {
  return (
    <div className="mx-auto flex max-w-1380 flex-wrap items-start gap-28 p-28">
      <HomeDesigns {...props} />
    </div>
  );
}
