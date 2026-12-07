# Dividers: height, notch and seam mode

Status: accepted, records the code at 0.7.2. Rules: [inventory §3](../business-logic-inventory.md#3-dividers-height-notch-editing) (H1–H4, N1–N4, E1–E3), [X1, X7, X8](../business-logic-inventory.md#cross-cutting-inconsistencies).

## Context

Each **divider** can differ from the rest: a lower height, a finger **notch**, and a say in where the insert is cut into **tiles**. Most dividers follow design-wide settings, so per-divider data must stay small and fall back cleanly.

## Decision

- **Height** resolves as: the divider's override, else the design's custom divider height, else rim − drop; it is silently capped at the rim (H1). Every resolved height must stand above the floor (H2). An override lives on the divider and clearing it removes the key (H3). Picking Custom height starts the box at max(10, round(old ?? 40)) mm; that is a starting value, not a limit (H4).
- **Notch**: on when the divider has a `notch` object; missing fields take the design's default notch (N1). Depth = ratio × that divider's own height (N2). It must be narrower than the divider and stop above the floor, ratio strictly in (0, 1) (N3). A notch cuts only its own divider's pieces (both walls at a tile seam) and any junction touching it, never outer walls or butting dividers (N4).
- **Seam mode**: `auto` (absent in JSON), `on`, `off`, shown in the UI as **Auto**, **Split**, **Joined** (E1). Setting Split also sets Split on every divider its ends meet, recursively, so the seam can cross a whole tile (E2). Setting Joined or Auto does not undo that.
- Removing a divider selects the merged compartment (E3).

## Consequences

- A height override above the rim is accepted and capped, not reported (X8).
- The inspector's notch error says "Between 1 and 99 %", but the core accepts any ratio strictly between 0 and 1 (N3, X7).
- Seam modes have two vocabularies, `on`/`off` in JSON and code, Split/Joined in the UI (X1). The JSON names stay for file compatibility ([open question 13](../business-logic-inventory.md#open-questions)).
- Open: whether Split propagation should be undone by Joined/Auto ([open question 6](../business-logic-inventory.md#open-questions)).
