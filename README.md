# edouard-fu.github.io

The `main` branch contains the recipe for building the GitHub page: the page templates and a build script.
The `gh-pages` branch is generated automatically from `main` (every night) and contains the page that is actually hosted on edouard-fu.github.io.

## Structure

```
.github/workflows/deploy.yml   Nightly build + deploy to gh-pages
scripts/build.js               Fetches PubMed / Google Scholar stats and renders them into the HTML templates
scripts/generate-thumbnails.mjs  Makes a thumbnail (first page + drop shadow) for every PDF in docs/files/papers/
docs/                          The website (published as-is after rendering)
├── index.html
├── pages/                     biography, network, publications, talks, team
├── assets/                    css/, js/, webfonts/ (theme files)
├── images/
│   ├── site/                  photos and backgrounds used on the pages
│   ├── team/                  team member photos
│   ├── papers/                thumbnails for the featured papers
│   └── unused/                images not currently on the site
├── files/
│   ├── papers/                PDFs of the featured papers
│   └── slides/                slides of talks
└── archive/                   saved copies of award announcement pages
```

## File naming

| What | Pattern | Example |
|---|---|---|
| Paper PDF + thumbnail (same name) | `JournalYearFirstAuthor` | `files/papers/KidneyInt2022Xu.pdf`, `images/papers/KidneyInt2022Xu.jpg` |
| Same journal, year and first author | add `-a`, `-b` | `JASN2023Fu-a.pdf`, `JASN2023Fu-b.pdf` |
| Talk slides | `YYYY-MM-DD_Venue_Topic` (or `YYYY_` if the date is unknown) | `2025-03-07_SDU_IntroTargetTrialEmulation.pdf` |
| Other images | lowercase, words separated by hyphens | `images/site/in-rome.jpg`, `images/team/carolien-maas.jfif` |

No spaces in file names, and use lowercase `.jpg` / `.pdf` extensions (the live site is case-sensitive).

## Adding content

- **Talk slides:** put the PDF in `docs/files/slides/` and link it from `docs/pages/talks.html` as `../files/slides/<name>.pdf`.
- **Research highlight:** put the PDF in `docs/files/papers/` and add a tile in `docs/index.html` (copy an existing `<article>` and change the PDF path, thumbnail path, heading and title). The thumbnail `docs/images/papers/<same name>.jpg` is generated automatically from the first page of the PDF by the workflow, so you don't need to make one. To preview it locally, run `npm ci` once and then `npm run thumbnails`.
- **Team member:** put the photo in `docs/images/team/`.
