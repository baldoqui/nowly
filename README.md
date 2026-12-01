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
- Story pages, one day per page (`src/utils/storyDays.ts`): `/pt/historia/<slug>/<YYYY-MM-DD>`
  (`/en/story/...`) shows that day's articles in full, the updates appended that day to older
  ones and, on a day whose reports brought nothing new, the article they repeated. Days are in
  the page's time zone (São Paulo for Portuguese, UTC for English) and start at the story's first
  article. Previous and next day skip days without reports; at the bottom, a bar per day of
  reports links to each day. `/pt/historia/<slug>` shows the latest day. An article links to its
  own day. All day pages are in the sitemap. No JavaScript.
- A story's title is its name, which nowly_core may change as the story develops; the slug follows
  it. Old slugs (`story_slugs`) redirect to the current address: a 301 from the server, and in
  the static build a page with a canonical link and a refresh (kept out of the sitemap).

Set `DATABASE_URL` in `.env` (see `.env.example`).

## Commands

```bash
npm run dev            # local server on http://localhost:3000, reading Postgres live
DATABASE_URL=postgresql://nowly:<password>@localhost:5432/nowly_test npm run dev   # against a test database
npm run build:static   # render every page from Postgres into docs/
npm run publish:site   # build:static on main, commit docs/ and push (deploys)
```

`nowly_core`'s `scripts/daily.sh` writes new articles and then runs `scripts/publish.sh`.
