import { HomeDesigns, type HomeDesignsProps } from "../components/HomeDesigns/HomeDesigns.js";

/** Home's own page, `/`: the intro, the New design card, the examples and "Your designs". */
export function HomePage(props: HomeDesignsProps) {
  return (
    <div className="home-grid">
      <HomeDesigns {...props} />
    </div>
  );
}
