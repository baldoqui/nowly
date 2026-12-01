import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

import { i18n } from './utils/i18n.js';
import { listOldStorySlugs, listStories } from './utils/articles.js';
import { articlePage, indexPage, storyPage, storyPath } from './utils/site.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = 3000;

type Lang = keyof typeof i18n;
const toLang = (value: string): Lang => (value === 'pt' ? 'pt' : 'en');

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '../views'));

app.use(express.static(path.join(__dirname, '../public')));

app.get('/', (req, res) => {
  const lang = req.headers['accept-language']?.startsWith('pt') ? 'pt' : 'en';
  res.redirect(`/${lang}`);
});

app.get('/:lang', async (req, res) => {
  res.render('pages/index', await indexPage(toLang(req.params.lang)));
});

app.get('/:lang/page/:page', async (req, res) => {
  const page = Number(req.params.page);
  const data = await indexPage(toLang(req.params.lang), Number.isInteger(page) && page > 0 ? page : 1);
  res.render('pages/index', data);
});

for (const name of ['about', 'contact', 'privacy']) {
  app.get(`/:lang/${name}`, (req, res) => {
    const lang = toLang(req.params.lang);
    res.render(`pages/${name}`, { ...i18n[lang], lang, i18n });
  });
}

// A story's latest day, or one day of it (/:lang/historia/:slug/2023-01-08).
async function renderStory(res: express.Response, params: { lang: string; section: string; slug: string; day?: string }) {
  const lang = toLang(params.lang);
  const isStory = params.section === i18n[lang].story_path;
  const stories = isStory ? await listStories(lang) : [];
  const story = stories.find((item) => item.slug === params.slug);

  // A story's old slug (it was renamed) redirects to its current address.
  if (isStory && !story) {
    const old = (await listOldStorySlugs(lang)).find((item) => item.slug === params.slug);
    const renamed = old && stories.find((item) => item.id === old.storyId);
    if (renamed) {
      res.redirect(301, storyPath(lang, renamed, params.day));
      return;
    }
  }

  const page = story ? storyPage(lang, story, (await indexPage(lang)).articles, params.day ?? null) : null;

  if (!page) {
    res.status(404).send('Not found');
    return;
  }

  res.render('pages/story', page);
}

app.get('/:lang/:section/:slug', (req, res) => renderStory(res, req.params));
app.get('/:lang/:section/:slug/:day', (req, res) => renderStory(res, req.params));

app.get('/:lang/:slug', async (req, res) => {
  const lang = toLang(req.params.lang);
  const page = await indexPage(lang);
  const article = page.articles.find((item) => item.slug === req.params.slug);

  if (!article) {
    res.status(404).send('Not found');
    return;
  }

  res.render('pages/article', articlePage(lang, article, page.articles, await listStories(lang)));
});

app.listen(port, () => {
  console.log(`Server is running at http://localhost:${port}`);
});
