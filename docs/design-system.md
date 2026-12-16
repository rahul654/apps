# Apps design system ("Nova")

One look for the apps home page (`index.html`), `music/` and `admin/`. Other apps keep their own styles for now;
`portfolio/` keeps the owner's personal portfolio look. Each app copies the tokens below into its own CSS (apps don't
import each other's files); keep the values identical so the apps feel like one product.

## Principles

- Calm surfaces, one confident accent, generous spacing, clear hierarchy (one primary action per area).
- Dark and light are both first-class: `prefers-color-scheme`, same token names.
- Readable at 360 px; touch targets ≥ 40 px; no horizontal page scroll.
- Motion is short and functional (150–200 ms, `ease-out`), off under `prefers-reduced-motion`.

## Tokens

```css
:root {
  /* type */
  --font: 'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  --mono: 'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
  --fs-xs: 12px; --fs-sm: 13.5px; --fs-md: 15px; --fs-lg: 18px; --fs-xl: 22px; --fs-2xl: 28px; --fs-3xl: 36px;
  /* shape */
  --r-sm: 8px; --r-md: 12px; --r-lg: 18px; --r-pill: 999px;
  /* space: 4 px scale */
  --s1: 4px; --s2: 8px; --s3: 12px; --s4: 16px; --s5: 20px; --s6: 24px; --s8: 32px; --s10: 40px;
  /* light colours */
  --bg: #f5f6fb;
  --bg-glow: none;
  --surface: #ffffff;
  --surface-2: #f0f2f8;
  --surface-3: #e7eaf3;
  --border: #e3e6ef;
  --border-strong: #cdd2df;
  --text: #11142a;
  --text-2: #4d546b;
  --text-3: #7a8199;
  --accent: #6d5dfc;
  --accent-hover: #5a4af0;
  --accent-soft: #ecebff;
  --accent-grad: var(--accent);
  --on-accent: #ffffff;
  --success: #15966b; --success-soft: #e3f6ee;
  --warning: #b86e00; --warning-soft: #fff4e0;
  --danger: #d33a4c;  --danger-soft: #fde8eb;
  --shadow-1: 0 1px 2px rgba(17, 20, 42, 0.06), 0 1px 1px rgba(17, 20, 42, 0.04);
  --shadow-2: 0 2px 6px rgba(17, 20, 42, 0.06), 0 12px 32px rgba(17, 20, 42, 0.08);
  --ring: 0 0 0 3px rgba(109, 93, 252, 0.35);
  --topbar-bg: rgba(255, 255, 255, 0.72);
  color-scheme: light;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #0a0c14;
    --bg-glow: none;
    --surface: #12152199;            /* translucent over the glow */
    --surface-solid: #121521;
    --surface-2: #1a1e2e;
    --surface-3: #232840;
    --border: #252a3f;
    --border-strong: #353c58;
    --text: #eef0fa;
    --text-2: #a7adc4;
    --text-3: #747b96;
    --accent: #8b7dff;
    --accent-hover: #a094ff;
    --accent-soft: #24214a;
    --on-accent: #0a0c14;
    --success: #34d399; --success-soft: #0f2e24;
    --warning: #fbbf24; --warning-soft: #33270b;
    --danger: #fb7185;  --danger-soft: #3a1620;
    --shadow-1: 0 1px 2px rgba(0, 0, 0, 0.4);
    --shadow-2: 0 2px 8px rgba(0, 0, 0, 0.35), 0 16px 40px rgba(0, 0, 0, 0.35);
    --ring: 0 0 0 3px rgba(139, 125, 255, 0.45);
    --topbar-bg: rgba(10, 12, 20, 0.72);
    color-scheme: dark;
  }
}
/* light mode: --surface-solid = --surface */
```

Body: `background: var(--bg-glow), var(--bg); background-attachment: fixed; color: var(--text); font: 400 var(--fs-md)/1.55 var(--font);`
Font: self-host Inter with the npm package `@fontsource-variable/inter` (import `@fontsource-variable/inter` in main.tsx);
the plain-HTML home page uses the system stack (no web font request).

## Components

- **Top bar:** sticky, 60 px, `background: var(--topbar-bg); backdrop-filter: saturate(180%) blur(14px)`, bottom border.
  Left: brand = 32 px rounded-square tile in flat `--accent` + white glyph, then the app name (600, `--fs-lg`).
  Right: actions. On ≤ 640 px the nav becomes a horizontally scrollable pill row under the brand.
- **Tabs / segmented control:** pills (`--r-pill`), inactive `--text-2` on transparent, hover `--surface-2`,
  active `--accent-soft` background + `--accent` text (600), count badge in a small pill.
- **Buttons:** height 40 px (32 px `.sm`), radius `--r-md`, 600 weight.
  primary = `--accent` bg / `--on-accent` text, hover `--accent-hover`, subtle `--shadow-1`;
  secondary = `--surface-solid`/`--surface` + 1 px `--border`, hover `--surface-2`;
  ghost = transparent, hover `--surface-2`; danger = `--danger` text, hover `--danger-soft`.
  Icon buttons: 40×40 round (`--r-pill`), aria-label required.
- **Inputs:** 40 px, radius `--r-md`, `--surface-solid` bg, 1 px `--border`; focus = `--accent` border + `--ring`.
  Labels 13.5 px 600 `--text-2` above the field; help/error text 12 px below (error in `--danger`).
- **Cards:** `--surface` bg, 1 px `--border`, radius `--r-lg`, `--shadow-1`; interactive cards lift on hover
  (`translateY(-2px)`, `--shadow-2`, border `--border-strong`).
- **Lists/tables:** rows 56–64 px, 1 px dividers `--border`; on ≤ 760 px become stacked cards.
- **Badges/chips:** pill, `--fs-xs` 600, `--surface-2` bg; accent chip `--accent-soft`/`--accent`.
- **Banners/toasts:** radius `--r-md`, soft colour bg + matching text + 1 px border of the colour at 30%.
- **Dialogs:** `--surface-solid`, radius `--r-lg`, `--shadow-2`, max-width 560 px (full-screen sheet on ≤ 640 px),
  backdrop `rgba(5, 6, 12, 0.55)` + blur(4px).
- **Empty / loading:** skeleton blocks `--surface-2` with a soft shimmer; empty states centred with an icon tile.
- **"Load more":** full-width secondary button under a list: "Load more (30 of 96)"; shows a spinner while loading.
- **Focus:** every interactive element shows `--ring` on `:focus-visible`.
- **Icons:** inline SVG, 1.75 px stroke, 20 px (no icon font, no emoji as UI icons; emoji allowed only as app logos
  on the home page cards).

## Layout

- Page container max 1200 px, side padding 16 px (24 px ≥ 768 px). Section titles `--fs-xl` 700 with a muted
  `--fs-sm` subtitle.
- Music: two columns ≥ 1024 px (list + sticky player 380 px), one column below with the player as a compact
  bottom bar (mini player: thumbnail, title, play/pause, next; tap to expand) so the list stays visible.
- Admin: top bar + content max 1100 px; editor sections are cards with a title row; a sticky save bar at the bottom
  on mobile when there are unsaved changes.
- Home (`index.html`): hero (gradient brand tile, "Apps" `--fs-3xl` 800, one-line subtitle), then a responsive grid
  of app cards (1 col < 600 px, 2 cols < 960 px, 3 cols above): 48 px icon tile (soft accent bg + emoji), name 600,
  2-line description (clamped), small badge row (e.g. "Public", "Needs password"), whole card is the link.

## Motion

Nine small interactions, shared by every app through the motion kit (`docs/motion-kit/`: README, `motion.css`, `motion.tsx`; each app keeps a copy in `src/lib/motion/`): toggle squash for switches, hold to confirm for deletes, magnetic buttons (portfolio hero only), tab pill glide, skeleton handoff on first loads, button to progress for waits, origin-aware menus, search expand, velocity tilt on slider bubbles. No animation library. `prefers-reduced-motion: reduce` removes movement; magnetic and tilt need a fine pointer.

## Things we don't do

These read as generated design ("AI slop"; list from the reel in `docs/sources/2026-12-17-ai-slop-signs/`). Don't add them to any app, the portfolio or the home page:

- arrows on buttons and links (→ ↗); a link or button says what it does
- little dots between words ("Jan 2026 · Mumbai"); use a comma or a line break
- eyebrow labels above headings, numbered sections ("01 · About"), small uppercase mono kickers
- cream or beige page backgrounds; light mode is white / neutral grey
- one italic or coloured word in a headline; Instrument Serif and similar display serifs
- sparkle icons, pulsing "live" dots, pills or badges above the headline
- blurry glows or gradient blobs behind content, purple-to-pink gradients, grid or dithered backdrops
- everything in a card, three icon cards in a row, coloured left borders on callouts (colour edges that encode state, e.g. diff added/removed, are fine)
- big stat strips with unsourced numbers, the words "quiet" and "real" as filler, two-word punchline sentences ("Let's talk."), sections fading in on scroll
