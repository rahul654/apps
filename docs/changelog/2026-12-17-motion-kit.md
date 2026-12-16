# Motion kit: micro-interactions across the apps

Every app gets the same nine small interactions (from the reel saved in `docs/sources/2026-12-17-high-craft-transitions/`). The look (colours, layout, fonts) is unchanged; only motion changes.

- **Master copy:** `docs/motion-kit/` (`motion.css`, `motion.tsx`, README with where each piece is used). Each app has its own copy in `src/lib/motion/`, imported once from its entry, with the `--mo-*` colour variables mapped to the app's tokens. Change the master and every copy together.
- **Toggle squash** (`.mo-switch`): the knob's leading edge moves first, so it stretches while sliding and lands round.
- **Hold to confirm** (`HoldButton`): deletes and other destructive actions act only after a hold (900 ms, 1500 ms for bulk); letting go early drains the fill back; a quick click shows a hint. Works with mouse, touch (no long-press menu) and Enter/Space held. Replaces `window.confirm`.
- **Magnetic button** (`useMagnetic`): portfolio hero buttons lean toward the mouse, the label further. Fine pointers only.
- **Tab pill glide** (`useGlide`): the active-tab pill slides with its front edge first.
- **Skeleton handoff** (`.mo-skel` + `Reveal`): first loads show shimmer blocks; the content appears through the same sweep.
- **Button to progress** (`ProgressButton`): the button collapses into a progress bar while working, then returns.
- **Origin-aware menu** (`useOrigin` + `.mo-pop`): menus grow from the button that opened them.
- **Search expand** (`.mo-search`): secondary search boxes start as an icon and unroll into a field on focus.
- **Velocity tilt** (`RangeBubble`): slider value bubbles swing with drag speed.
- `prefers-reduced-motion: reduce` turns all movement off; state changes (fills, colours) stay.
- Tests that used `window.confirm` now hold the button (pointer down, wait past the hold time, pointer up).

## History

- 2026-12-17: motion kit added and applied to every app.
