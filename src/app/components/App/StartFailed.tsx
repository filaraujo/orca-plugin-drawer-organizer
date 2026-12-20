import { Button } from "../Button/Button.js";

/**
 * What the page shows when the app couldn't start (#481): the geometry engine (the WASM) didn't
 * load, so the page built ahead of the app is gone, as its controls would do nothing.
 */
export function StartFailed({ reason }: { reason: string }) {
  return (
    <main id="start-failed" role="alert" className="mx-auto mt-[20vh] max-w-[420px] px-6 text-center">
      <h1 className="mb-2 text-[18px] font-semibold text-ink">Drawer Organizer couldn't start</h1>
      <p className="mb-5 text-[13px] text-muted">Its geometry engine didn't load ({reason}).</p>
      <Button tone="primary" onClick={() => location.reload()}>
        Reload the page
      </Button>
    </main>
  );
}
