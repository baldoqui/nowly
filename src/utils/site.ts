import { i18n } from './i18n.js';
import { type Article, listArticles, type Story } from './articles.js';
import { dayKey, dayPage, storyDays } from './storyDays.js';

type Lang = keyof typeof i18n;

const LOCALES: Record<Lang, string> = { en: 'en-US', pt: 'pt-BR' };
// Times are shown in São Paulo time for Portuguese readers and in UTC otherwise.
export const TIME_ZONES: Record<Lang, string> = { en: 'UTC', pt: 'America/Sao_Paulo' };

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

// Article paragraphs link outlets to their reports as Markdown, "[Terra](https://...)";
// the text is escaped first, so the links are the only HTML that comes out.
export function linkedText(text: string): string {
  return escapeHtml(text).replace(
    /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
    '<a href="$2" rel="noopener" target="_blank">$1</a>',
  );
}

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
    linkedText,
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

export const TOP_COUNT = 8;
const TOP_WINDOW_MS = 48 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
// How fast a score fades with age: score / (hours + 2) ^ DECAY.
const DECAY = 1;

// A story that keeps producing articles weighs more than an isolated one:
// 1 article x1, 2 x1.25, 4 x1.5, 8 x1.75.
export function storyBoost(storyArticles: number): number {
  return 1 + 0.25 * Math.log2(Math.max(1, storyArticles));
}

export function decayedScore(score: number, ageHours: number): number {
  return score / (ageHours + 2) ** DECAY;
}

// The most important recent news: the highest scores faded by age, among the
// last 48 hours (relative to the newest article), one per story.
export function topArticles(articles: Article[]): Article[] {
  const newest = articles[0]?.publishedAt.getTime();
  if (newest === undefined) return [];
  const seen = new Set<string>();
  const storySizes = new Map<string, number>();
  for (const article of articles) {
    if (article.storyId) storySizes.set(article.storyId, (storySizes.get(article.storyId) ?? 0) + 1);
  }
  const ranked = articles
    .filter((article) => newest - article.publishedAt.getTime() <= TOP_WINDOW_MS && article.score > 0)
    .map((article) => ({
      article,
      rank:
        decayedScore(article.score, (newest - article.publishedAt.getTime()) / HOUR_MS) *
        storyBoost(article.storyId ? storySizes.get(article.storyId) ?? 1 : 1),
    }))
    .sort((a, b) => b.rank - a.rank || b.article.publishedAt.getTime() - a.article.publishedAt.getTime());

  return ranked
    .filter(({ article }) => {
      const key = article.storyId ?? article.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, TOP_COUNT)
    .map(({ article }) => article);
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
    top: page === 1 ? topArticles(articles) : [],
    page,
    totalPages,
    newerPath: page > 1 ? pagePath(lang, page - 1) : null,
    olderPath: page < totalPages ? pagePath(lang, page + 1) : null,
    groups: groupByDay(pageArticles, pageHelpers.dayLabel),
  };
}

const RELATED = 3;

// A story's page, or one day of it (YYYY-MM-DD in the page's time zone).
export function storyPath(lang: Lang, story: Pick<Story, 'slug'>, day?: string) {
  return `/${lang}/${i18n[lang].story_path}/${story.slug}${day ? `/${day}` : ''}`;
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
    storyPath: story ? storyPath(lang, story, dayKey(article.publishedAt, TIME_ZONES[lang])) : null,
    storySize: inStory.length,
    next: position >= 0 ? inStory[position + 1] ?? null : null,
    previous: position > 0 ? inStory[position - 1] ?? null : null,
    related,
    title: `${article.title} · nowly`,
    description: article.lead,
  };
}

// One day of a story (the latest when day is null): its articles in full,
// links to the previous and next days with news, and reports per day as bars
// linking to each day. Null when the story has nothing on that day.
export function storyPage(lang: Lang, story: Story, articles: Article[], day: string | null = null) {
  const days = storyDays(story, articles, TIME_ZONES[lang]);
  const page = dayPage(days, day, LOCALES[lang]);
  if (!page) return null;
  const pageHelpers = helpers(lang);

  return {
    ...i18n[lang],
    ...pageHelpers,
    lang,
    i18n,
    story,
    ...page,
    dayPath: (key: string) => storyPath(lang, story, key),
    // Whether an update was appended on the day its article came out.
    onDay: (at: string, publishedAt: Date) => dayKey(new Date(at), TIME_ZONES[lang]) === dayKey(publishedAt, TIME_ZONES[lang]),
    title: `${story.title} · ${pageHelpers.dayLabel(page.day.date)} · nowly`,
    description: page.day.articles[0]?.lead ?? story.summary,
  };
}
