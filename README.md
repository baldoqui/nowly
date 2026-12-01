# nowly

Static site for [www.now-ly.com](https://www.now-ly.com), served by GitHub Pages from `docs/` on `main`.

## Data

Articles and stories come from the `news_articles` and `stories` tables in the Postgres database
written by [nowly_core](https://github.com/baldoqui/nowly_core). Those tables are the contract
between the two projects: nowly_core owns their schema (migrations) and content, and this site
only reads published articles and the stories that have one (`src/utils/articles.ts` lists the
columns it uses).

- At the end of an article: the follow-up ("what happened next"), the article before it in the
  same story, a link to the story page, and up to three similar articles of other stories.
- Updates nowly_core appends to an article (`updates`) are shown after its text with their time.
- Story pages (`/pt/historia/<slug>`, `/en/story/<slug>`): what is known now, the timeline,
  where outlets disagree, who is involved and who reported first. They are in the sitemap.
- The timeline (`src/utils/turningPoints.ts`, `public/story.js`) charts reports over time as bars
  and up to 30 turning points as dots: facts nowly_core marked as significant developments, with
  paraphrases of one development counted once. The whole chart is the target: pointing at it
  marks the nearest turning point and a click or tap selects it; on phones dragging a finger
  moves through them and the list shows one at a time with Previous and Next. Each turning point
  links to the story's article that told it (`articleFor` in `src/utils/site.ts`, matched by
  wording, since nowly_core does not record which facts an article was written from). Without
  JavaScript the dots link to the list.

Set `DATABASE_URL` in `.env` (see `.env.example`).

## Commands

```bash
npm run dev            # local server on http://localhost:3000, reading Postgres live
DATABASE_URL=postgresql://nowly:<password>@localhost:5432/nowly_test npm run dev   # against a test database
npm run build:static   # render every page from Postgres into docs/
npm run publish:site   # build:static on main, commit docs/ and push (deploys)
```

`nowly_core`'s `scripts/daily.sh` writes new articles and then runs `scripts/publish.sh`.
