import { i18n } from './i18n.js';
import { type Article, listArticles, type Story } from './articles.js';
import { overlap, storyChart, type TurningPoint, words } from './turningPoints.js';

type Lang = keyof typeof i18n;

const LOCALES: Record<Lang, string> = { en: 'en-US', pt: 'pt-BR' };
// Times are shown in São Paulo time for Portuguese readers and in UTC otherwise.
const TIME_ZONES: Record<Lang, string> = { en: 'UTC', pt: 'America/Sao_Paulo' };

export interface DayGroup {
  label: string;
  articles: Article[];
}

// Formatting helpers the templates use, in the page's language.
export function helpers(lang: Lang) {
  const strings = i18n[lang];
  const locale = LOCALES[lang];
  const timeZone = TIME_ZONES[lang];

  const dayLabel = (date: Date) => {
    const label = date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone });
    return label.charAt(0).toUpperCase() + label.slice(1);
  };

  const time = (date: Date) => {
    const label = date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false, timeZone });
    return timeZone === 'UTC' ? `${label} UTC` : label;
  };

  // GDELT names places as "City, State, Country"; only the city is shown, and
  // nothing when the place is a whole country.
  const city = (article: Article) =>
    article.placeName?.includes(',') ? article.placeName.split(',')[0]!.trim() : null;

  return {
    dayLabel,
    time,
    city,
    categoryName: (article: Article) => (article.category ? strings.categories[article.category] ?? article.category : null),
    sourcesCount: (article: Article) => (article.sources && article.sources.length > 0 ? strings.sources_count(article.sources.length) : null),
    paragraphs: (text: string) => text.split(/\n+/).map((p) => p.trim()).filter(Boolean),
    dateTime: (date: Date) => `${dayLabel(date)}, ${time(date)}`,
  };
}

function groupByDay(articles: Article[], label: (date: Date) => string): DayGroup[] {
  const groups: DayGroup[] = [];

  for (const article of articles) {
    const day = label(article.publishedAt);
    const last = groups.at(-1);

    if (last && last.label === day) {
      last.articles.push(article);
    } else {
      groups.push({ label: day, articles: [article] });
    }
  }

  return groups;
}

export const PAGE_SIZE = 16;

export function pagePath(lang: Lang, page: number) {
  return page === 1 ? `/${lang}/` : `/${lang}/page/${page}`;
}

export async function indexPage(lang: Lang, page = 1) {
  const articles = await listArticles(lang);
  const pageHelpers = helpers(lang);
  const totalPages = Math.max(1, Math.ceil(articles.length / PAGE_SIZE));
  const pageArticles = articles.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return {
    ...i18n[lang],
    ...pageHelpers,
    lang,
    i18n,
    articles,
    page,
    totalPages,
    newerPath: page > 1 ? pagePath(lang, page - 1) : null,
    olderPath: page < totalPages ? pagePath(lang, page + 1) : null,
    groups: groupByDay(pageArticles, pageHelpers.dayLabel),
  };
}

const RELATED = 3;

export function storyPath(lang: Lang, story: Pick<Story, 'slug'>) {
  return `/${lang}/${i18n[lang].story_path}/${story.slug}`;
}

// The article's neighbours in its story, its story, and similar articles of
// other stories (the ones it lists and the ones listing it).
export function articlePage(lang: Lang, article: Article, articles: Article[], stories: Story[]) {
  const story = stories.find((item) => item.id === article.storyId) ?? null;
  const inStory = article.storyId
    ? articles
        .filter((item) => item.storyId === article.storyId)
        .sort((a, b) => a.publishedAt.getTime() - b.publishedAt.getTime() || (a.id < b.id ? -1 : 1))
    : [];
  const position = inStory.findIndex((item) => item.id === article.id);
  const byId = new Map(articles.map((item) => [item.id, item]));
  const relatedIds = [
    ...(article.related ?? []),
    ...articles.filter((item) => item.related?.includes(article.id)).map((item) => item.id),
  ];
  const related = [...new Set(relatedIds)]
    .flatMap((id) => (byId.get(id) ? [byId.get(id) as Article] : []))
    .filter((item) => !article.storyId || item.storyId !== article.storyId)
    .slice(0, RELATED);

  return {
    ...i18n[lang],
    ...helpers(lang),
    lang,
    i18n,
    article,
    story,
    storyPath: story ? storyPath(lang, story) : null,
    next: position >= 0 ? inStory[position + 1] ?? null : null,
    previous: position > 0 ? inStory[position - 1] ?? null : null,
    related,
    title: `${article.title} · nowly`,
    description: article.lead,
  };
}

const HOUR = 3600 * 1000;

// Share of a turning point's words an article must contain to count as
// telling it.
const TELLS = 0.6;

// The article that told a turning point, among the story's articles from 6
// hours before it to a day after: the earliest whose title and lead hold most
// of its words (the article is about it); else the earliest whose text does
// (it is mentioned in passing); else the one holding the most; else the first
// published after it. The article written for the event that brought the fact
// is no better a guess: a window's article is about its main development, not
// every fact in it.
function articleFor(turn: TurningPoint, articles: Article[]) {
  const at = turn.at.getTime();
  const wanted = words(`${turn.subject} ${turn.value}`);
  const near = articles
    .filter((item) => item.publishedAt.getTime() >= at - 6 * HOUR && item.publishedAt.getTime() <= at + 24 * HOUR)
    .map((item) => ({
      item,
      headline: overlap(wanted, words(`${item.title} ${item.lead}`)),
      text: overlap(wanted, words([item.title, item.lead, item.body, ...(item.updates ?? []).map((update) => update.text)].join(' '))),
    }));
  const about = near.find((candidate) => candidate.headline >= TELLS) ?? near.find((candidate) => candidate.text >= TELLS);
  if (about) return about.item;
  const most = near.reduce<(typeof near)[number] | null>((best, candidate) => (candidate.text > (best?.text ?? 0) ? candidate : best), null);
  return most?.item ?? articles.find((item) => item.publishedAt.getTime() >= at) ?? articles.at(-1) ?? null;
}

// A story's page: what is known now, its turning points over time, where
// outlets disagree, who is involved and who reported first.
export function storyPage(lang: Lang, story: Story, articles: Article[]) {
  const strings = i18n[lang];
  const inStory = articles
    .filter((item) => item.storyId === story.id)
    .sort((a, b) => a.publishedAt.getTime() - b.publishedAt.getTime());
  const chart = storyChart(story, LOCALES[lang], TIME_ZONES[lang]);

  return {
    ...strings,
    ...helpers(lang),
    lang,
    i18n,
    story,
    articles: inStory,
    chart,
    turnArticles: chart.turns.map((turn) => articleFor(turn, inStory)),
    relationName: (relation: string) => strings.relations[relation] ?? relation,
    title: `${story.title} · nowly`,
    description: story.summary,
  };
}
