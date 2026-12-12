# Sources for the portfolio app

Saved 2026-12-10, when the portfolio moved into this repo.

| Source | Link | Read at | What it is / used for |
| --- | --- | --- | --- |
| Old portfolio repo | https://github.com/rahul654/portfolio | commit `e00a34956344bab7ba5a835d2a7d6d5aeb8c52dc` (branch `main`) | Create React App (Bootstrap, react-icons, tsparticles, typewriter, tilt, GitHub calendar) published to https://rahul654.github.io/portfolio/ from `gh-pages`. Ported to `portfolio/`: same pages (Home, About, Projects), look and assets. No licence file in the repo; it is the owner's own code. |
| Old root launcher repo | https://github.com/rahul654/rahul654.github.io | commit `83e6dd264e72b9d0a9e9ff133c53b0dc1c2b802c` (branch `master`) | The page at https://rahul654.github.io/ with two cards (My portfolio, Next.js) from the sheet's `projectRouter`. Replaced by a redirect to /apps/portfolio/. |
| Content sheet | Google Sheet `12pRGfIy6SgFxpHr32dtdqgaRUeZh_5h4Y77BZHIOdfY`, `Sheet1!A1` (read with the public Sheets API key in the old `src/App.js`) | 2026-12-10 | One JSON string with all portfolio content. Raw reply saved as [sheet-snapshot-2026-12-10.json](sheet-snapshot-2026-12-10.json); converted to `src/data/content.json` (the bundled fallback and the first saved revision in the admin). No longer read by anything. |
| Next.js demo | https://github.com/rahul654/next-stuff | not copied | Still its own repo at https://rahul654.github.io/next-stuff/; the portfolio's "Next.js" project links to it. |
