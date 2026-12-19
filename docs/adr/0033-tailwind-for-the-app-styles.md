# Tailwind for the app's styles

Status: accepted, carried out in #463. Amends 0032. Issue: #429. Migration: #460, #461, #462.

## Context

Since #424 each component's rules sit in a CSS file beside it (`components/TopBar/TopBar.css`), imported after its other imports, with the tokens in `tokens.css` and the reset and shared primitives (`.btn`, `.seg`, `.pseg`, `.dim`, `.dlg`, `.mi`, …) in `global.css`: 25 files, about 700 lines. Which rule wins a tie still depends on import order, so a rule that spans components has to sit where that order keeps it. Class names are short and dense (`.d-row`, `.si-n`, `.sw-l`), and a component's look is split between its markup and a file that has to be read beside it.

Most of the UI is written by agents ([ADR 0031](0031-react-for-the-ui.md)), and agents and design-to-code tools write Tailwind more reliably than a hand-rolled class vocabulary, for the same reason they write React.

What makes it cheaper now than when it was first raised:

- The app builds with Vite ([ADR 0032](0032-vite-for-the-app-build.md)), so `@tailwindcss/vite` goes into `appShared` in `vite.config.ts` and Storybook gets it with the React Compiler and the defines. No esbuild plugin is needed.
- The UI is all React: `dom.ts` and `h()` are gone. Only a handful of modules name a class from TypeScript (`editor.ts`, `toasts.ts`, `view.ts`, `plan.ts`, `appmark.ts`, `guide.ts`, `AccountSlot/tip.ts`), each a whole literal the scanner can see.
- There are no screenshot tests: a view's look is checked by eye in its stories.

What it costs:

- Every rule is rewritten as utilities, one component at a time.
- About 125 lookups find elements by class (`closest(".lv-over")`, `querySelector(".d-row .d-name")` in `YourDesigns`, `Menu`, `plan.ts`, `view.ts` and the stories' `play` steps). A class that disappears breaks them.
- The CSS uses off-scale sizes (13px text in 38 rules, radii of 6, 7, 9 px) and raw colours (`#fff` 52 times, `#F1F3F5` 31 times) that aren't tokens yet.

## Decision

- **Tailwind v4 styles the app**, through `@tailwindcss/vite` in `appShared`. One entry, `src/app/app.css`, imported first by `main.ts` and Storybook's `preview.ts` in place of their imports of `tokens.css` and `global.css`: `@import "tailwindcss"`, then `tokens.css`, the theme and `global.css`.
- **With preflight.** The app takes Tailwind's base styles instead of `global.css`'s reset. The setup PR removes the reset lines preflight covers (`box-sizing`, `button`/`input` font, `[hidden]`) and keeps the app's own base in `@layer base` in `app.css`: `html, body { height:100% }`, `body`'s font, colour and ground, `button`/`input` in `--ink` (preflight gives them `inherit`), and what the views relied on from the browser: underlined links and bulleted lists. Preflight also drops the native arrow that showed doubled under the custom chevron of the inspector's selects, which is kept.
- **The existing CSS goes into `@layer components`** in the setup PR, `global.css` and every component file. Utilities then win over a component's old rules whatever the specificity, and preflight loses to them, so a component can be converted a rule at a time without `!important`. Import order still decides ties inside that layer until the last file goes.
- **Tokens stay in `tokens.css`, as plain custom properties**, and the theme maps them: `@theme inline { --color-ink: var(--ink); --color-accent: var(--accent); … }`. `tokens.css` stays the one place a colour is set.
- **The Worker's pages don't change.** `src/worker/pages.ts` still takes `tokens.css?raw` and keeps its own small `STYLE`: they are server-built strings, with no scanner and no build of their own worth adding for a handful of pages.
- **The theme is the app's scale, not Tailwind's.** `--color-*: initial` drops the default palette, so only the app's colours exist; the raw colours used more than once (`#fff`, `#F1F3F5`, `#EEF0F3`, `#8A929C`, `#6B7380`, …) become tokens in `tokens.css` first. A colour used once may stay an arbitrary value (`bg-[#FFFBF5]`) until a second use makes it a token. Sizes are px, as the designs are: `--spacing: 1px` (`p-14` is 14px, `h-36` is 36px), the text sizes are the app's (`text-13`), and so are the radii (`rounded-7`) and the shadows (`shadow-menu`, `shadow-pop`, …). The app's widths are max-width variants (`max-phone:` under 600px, `max-tablet:` under 760px, `max-laptop:` under 940px) and `touch:` is a phone width or a coarse pointer, where targets grow to 44px. `hover:` is plain `:hover`, as the CSS had it.
- **Lookups don't use styling classes.** Code and stories find an element by role, label or text first, else by a `data-*` attribute. A component's conversion PR moves its lookups before it removes the class they used.
- **Shared primitives become components, not `@apply` classes.** The primitives in `global.css` with a look of their own (`.btn`, `.ib`, `.chip`, `.seg`, `.pseg`, `.dlg`, `.menu`/`.mi`, `.sw`, `.popover`, `.toast`, `.card`, …) become React components (`<Button>`, `<Seg>`, …) with their utilities inside. Its one-line helpers (`.row`, `.col`, `.grow`, `.gap14`, `.muted`, `.h`, `.f`, `.g3`, …) are replaced by utilities where they're used, not by components. `.toasts`, the toasts' container, moves into `Toasts`. No `@apply`, so a style lives in one place: the markup.
- **Class lists are whole literals.** A class built from pieces (`` `text-${tone}` ``) is invisible to the scanner; a condition picks between whole strings. One small helper joins them (`cx`, added by the setup PR); no `clsx` or `tailwind-merge`.
- **Migration order: one component per PR, leaves first, primitives last.** `Icon` has no CSS of its own, so leaves are the components that hold no app component but `Icon` (`Legend`, `WallPicture`, `TilesBar`, `Plan`, …), then the ones that hold them (`Inspector`, `YourDesigns`, `EditorPage`, …). A PR rewrites the component's markup with utilities, deletes its CSS file, updates every other file that imports it (`Settings.tsx` imports `Guide.css`, the scenarios `Inspector.css`, a story `HomeDesigns.css`), moves its lookups and checks every story it shows in. Settings is laid out in Guide's frame, so Guide and Settings convert in one PR. The primitives go last, one per PR, and the PR that converts the last one deletes `global.css`. A primitive's old class stays in `global.css` until then, so a converted component can keep using `.btn` until `<Button>` exists.
- **Carried out in one PR** (#463), in that order, each step checked by a screenshot of every story at 1280 and 390 px against the step before. Two old bugs went with `global.css`: `.sel::after` drew a second chevron over the inspector selects' own, and the `.sw` switch drew its knob over the tiles bar's colour swatch. The shared primitives are in `src/app/components/ui/`; `Guide.css` keeps only the guide's `.prose` rules and `TilesBar.css` one `@keyframes`.

## Considered options

- **Stay with per-component CSS.** It works, and #424 fixed where a rule lives. But the class vocabulary is the repo's own, ties still depend on import order, and agents have to read two files to change one view.
- **Tailwind without preflight** (`@import "tailwindcss/theme"` and `tailwindcss/utilities` only). Nothing changes on adoption, but the app keeps a reset of its own beside a framework that ships one, and every converted component still inherits base rules from `global.css`. Preflight costs one pass over the stories, once.
- **Tokens in `@theme` itself**, written as `--color-ink`. Tailwind would then emit them, but the Worker's pages and every unconverted rule use `--ink`, so the names would change twice or live in two files. `@theme inline` over `tokens.css` keeps one source and no rename.
- **CSS Modules.** Scopes class names and ends ties between files, but keeps a stylesheet per component and the repo's own vocabulary, which is the part agents get wrong.
- **`@apply` for the primitives.** Keeps `.btn` as a class, which suits the TypeScript modules that name classes. But it puts styles back in CSS files, and those modules name hooks and containers (`.lv-over`, `.sel-anchor`, `.toasts`), not primitives.

## Consequences

- The setup PR changes how every view looks a little (preflight) and fixes what matters; later PRs should look the same before and after, checked in their stories.
- While the move runs, a view is styled partly by utilities and partly by its old file, and the old rules lose to utilities.
- `docs/architecture.md`'s CSS paragraph changes with the setup PR (the entry, the layers, the theme over `tokens.css`) and again when `global.css` goes.
- An agent writing new UI uses utilities and the primitive components from the moment the setup PR merges, never a new CSS file.
- The Worker's pages keep a separate, small stylesheet that has to be kept in step with the app's look by hand, as today.
