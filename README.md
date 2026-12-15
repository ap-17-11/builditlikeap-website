# Build.It.Like.AP

Personal website of Anantha Padmanabhan, built with [Astro](https://astro.build) and hosted on GitHub Pages.

## Editing projects and banknotes

Open [app.pagescms.org](https://app.pagescms.org), sign in with GitHub and choose this repository.

- **Draft** hides a project or a note or coin from the site. This repository is public, so its text and images can still be seen on GitHub.
- **Position** sets the order in the Works grid (lower comes first). Projects without a position appear first.
- Saving commits to `main`, which rebuilds the site.

## Where things are

| What | Where |
| --- | --- |
| Projects | `src/content/projects/` |
| Banknotes and coins | `src/content/currency/` |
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

## Drafts

- The text CV is in `src/pages/about/_cv.astro`. The underscore keeps it off the site; rename it to `cv.astro` to publish it.
