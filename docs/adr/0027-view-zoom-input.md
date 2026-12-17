# View zoom and pointer input across WebKit and Chromium

Status: accepted, records the code at 0.37.0.

## Context

The 3D view (`src/app/view.ts`) runs in OrcaSlicer's view, which on macOS is WebKit, and in browsers such as Chromium. The two send a trackpad pinch differently, and the view sits beside the plan, whose clicks it must not trigger.

## Decision

- **Orbit captures the pointer.** Once an orbit moves, the view captures the pointer, so the click that ends the drag lands on the view, not on the plan.
- **WebKit pinch.** WebKit sends a pinch as gesture events whose `scale` is relative to the pinch's start, so the view keeps the zoom at `gesturestart` and scales from it. `gesturechange` and `gestureend` are listened for on the window: a redraw replaces the element the pinch began on, and its events no longer reach the host.
- **Chromium pinch.** Chromium sends a pinch as a wheel event with `ctrlKey`, a few px per frame; the view handles it, which also stops the page zooming. While WebKit's gesture events drive a pinch, a `ctrlKey` wheel event is ignored, so the pinch isn't applied twice.
- **Rates** (`src/app/zoom.ts`). A wheel zooms by e^(0.002 × px) (`RATE`); a Chromium pinch by e^(0.01 × px) (`PINCH_RATE`), Chromium's own page-zoom rate, so the view keeps pace with the fingers. Zoom stays between 0.5 and 8.
- **Snap to fit** (`snapZoom`). A zoom heading towards fit (1) lands exactly on it within 4 %; leaving fit is never held back, so a trackpad's small steps (a percent or two) get away from it.

## Consequences

- Both pinch paths stay: dropping either breaks the pinch in Orca on macOS or in Chromium.
