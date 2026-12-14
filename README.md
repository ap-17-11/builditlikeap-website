# Build.It.Like.AP

Personal website of Anantha Padmanabhan, built with [Astro](https://astro.build) and hosted on GitHub Pages.

## Editing projects

Open [app.pagescms.org](https://app.pagescms.org), sign in with GitHub and choose this repository.

- **Draft** hides a project from the site. This repository is public, so its text and images can still be seen on GitHub.
- **Position** sets the order in the Works grid (lower comes first). Projects without a position appear first.
- Saving commits to `main`, which rebuilds the site.

## Where things are

| What | Where |
| --- | --- |
| Projects | `src/content/projects/` |
| Images | `src/assets/uploads/` |
| Career timeline | `src/config/timeline.json` |
| Site title and fixed images | `src/config/site.json` |
| Pages | `src/pages/` |
| Animations | `src/components/` |

## Running it locally

```sh
npm install
npm run dev
```

## Still to do

- Images are still loaded from Framer's server. Run `node scripts/localize-images.mjs` and commit the result before closing the Framer site.
- The banknotes and coins page. Its card on Hobbies still links to the old site (`banknotesLink` in `site.json`), so move that page before switching the domain.
