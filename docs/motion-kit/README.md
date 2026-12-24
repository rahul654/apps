# Motion kit

Nine small interactions used across the apps (ideas from the reel in `docs/sources/2026-12-17-high-craft-transitions/`). Each app keeps its own copy of `motion.css` and `motion.tsx` in `src/lib/motion/` (apps don't import each other's files); when a copy changes, change this master and the other copies too. No animation library: CSS plus a few React hooks.

| # | Name | Piece | Use for |
| --- | --- | --- | --- |
| 1 | Toggle squash | `.mo-switch` markup | on/off switches |
| 2 | Hold to confirm | `<HoldButton onConfirm holdMs hint>` | deletes and other destructive actions, instead of `window.confirm` (`holdMs` 900, 1500 for bulk) |
| 3 | Magnetic button | `useMagnetic()` + `.mo-magnetic`, label in `[data-mo-label]` | a few hero buttons only (portfolio); mouse only |
| 4 | Tab pill glide | `useGlide(activeKey)` + `.mo-glide` row + `.mo-glide-pill` | tab rows and segmented controls |
| 5 | Skeleton handoff | `.mo-skel` blocks + `<Reveal loading skeleton>` | first load of lists and pages |
| 6 | Button to progress | `<ProgressButton busy progress>` | actions with a wait (upload, export, sync); `progress` null = indeterminate |
| 7 | Origin-aware menu | `useOrigin(popupRef, triggerRef, open)` + `.mo-pop` | dropdown menus and pickers |
| 8 | Search expand | `.mo-search` markup | secondary search boxes |
| 9 | Velocity tilt | `<RangeBubble>` | range sliders |

Rules:
- Colours come from the app: set `--mo-accent`, `--mo-danger`, `--mo-track`, `--mo-pill`, `--mo-skel` from the app's own tokens.
- `prefers-reduced-motion: reduce` turns off movement (fills and colour changes stay). Magnetic and tilt also need a fine pointer.
- Hold to confirm works with mouse, touch (no long-press menu) and Enter/Space held; a quick click shows the hint. Tests: fire `pointerDown`, advance fake timers past `holdMs`, `pointerUp`.
