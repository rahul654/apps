# Hidden apps (no card on the home page)

`scripts/build-site.mjs` has `HIDDEN_APPS` (now `admin`): those apps are built and served as usual but must **not** have a card in the root `index.html`; every other app still must. A card for a hidden app, or a name in `HIDDEN_APPS` that isn't an app, fails the build. The Admin card was removed from `index.html`; open https://rahul654.github.io/apps/admin/ by typing the URL.

Editing `build-site.mjs` changes its hash, so the next build rebuilds every app once (cached builds are keyed on it).

## History

- 2026-12-19: added, admin hidden.
