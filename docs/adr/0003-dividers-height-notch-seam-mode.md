# Dividers: height, notch and seam mode

Status: accepted, records the code at 0.7.2. Rules: [inventory §3](../business-logic-inventory.md#3-dividers-height-notch-editing) (H1–H4, N1–N4, E1–E3), [X1, X7, X8](../business-logic-inventory.md#cross-cutting-inconsistencies).

## Context

Each **divider** can differ from the rest: a lower height, a finger **notch**, and a say in where the insert is cut into **tiles**. Most dividers follow design-wide settings, so per-divider data must stay small and fall back cleanly.

## Decision

- **Height** resolves as: the divider's override, else the design's custom divider height, else rim − drop; it is silently capped at the rim (H1). Every resolved height must stand above the floor (H2). An override lives on the divider and clearing it removes the key (H3). Picking Custom height starts the box at max(10, round(old ?? 40)) mm; that is a starting value, not a limit (H4).
- **Notch**: on when the divider has a `notch` object; missing fields take the design's default notch (N1). Depth = ratio × that divider's own height (N2). It must be narrower than the divider and stop above the floor, ratio strictly in (0, 1) (N3). A notch cuts only its own divider's pieces (both walls at a wall seam) and any junction touching it, never outer walls or butting dividers (N4).
- **Notch width and lip** (`NotchSize` in `src/core/layout.ts`, `dividerNotch` and the notch checks in `src/core/design.ts`, #300): the width is measured in mm across the notch's mouth at the wall top, before the lips are rounded. The lip is capped to fit the notch it rounds, at 0.9 × the smaller of half the width and the depth (to 0.1 mm), so a lip set for a full-height divider still works on a low one. Rounded lips widen the cut past the width, so N3 checks the whole cut's span (`notchSpan`), not the width, against the wall's length.
- **Notch shape** (`NotchShape` in `src/core/layout.ts`, profiles in `src/core/notch.ts`, #300): seen from the side a notch is a **U** (straight sides into a round bottom), a **cove** (a flat floor, sides leaning out) or a **catenary** (a hanging chain). Its **lip**, where it meets the wall top, is rounded by a radius, capped as above.
- **Seam mode** (code only): `auto` (absent in JSON) leaves the divider to the tile plan, which may make it an **auto seam**; `on` makes it a **wall seam** (**Separate**); `off` keeps it a divider (E1). Setting `on` also sets `on` on every divider its ends meet, recursively, so the seam can cross a whole tile (E2). Setting `off` or `auto` does not undo that. Where a stretch is isolated by flipping its crossings (`isolateStretch` in `src/core/crossings.ts`), the pair joined into one divider takes `on` if either half was `on`, `off` only if both were, else `auto`; a half set `on` turns the wall it now ends at on too, as E2 does for a nested divider.
- Removing a divider selects the merged compartment (E3).

## Consequences

- A height override above the rim is accepted and capped, not reported (X8).
- The inspector's notch error says "Between 1 and 99 %", but the core accepts any ratio strictly between 0 and 1 (N3, X7).
- Seam modes are code and JSON only (`auto`/`on`/`off`, X1); the UI and the glossary speak of wall seams, auto seams, **Separate** and **Join**, the old Split/Joined names are gone. The JSON names stay for file compatibility ([open question 13](../business-logic-inventory.md#open-questions)).
- Open: whether `on` propagation should be undone by `off`/`auto` ([open question 6](../business-logic-inventory.md#open-questions)).
