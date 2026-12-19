import { Guide, type GuideBack } from "../components/Guide/Guide.js";
import type { GuideDeps } from "../guide.js";

/** A guide page, `/guide/<page>#<section>`. */
export function GuidePage(props: { deps: GuideDeps; slug: string; back: GuideBack | null; path: string }) {
  return (
    <div>
      <Guide {...props} />
    </div>
  );
}
