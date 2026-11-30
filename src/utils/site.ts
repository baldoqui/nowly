import { i18n } from './i18n.js';
import { type Article, type LedgerFact, listArticles, type Story } from './articles.js';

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

// "Subject (what is counted): value"; the aspect says what a number or situation is about.
const factLine = (fact: LedgerFact) => {
  const subject = fact.aspect ? `${fact.subject} (${fact.aspect})` : fact.subject;
  return subject ? `${subject}: ${fact.value}` : fact.value;
};

// A story's page: what is known now, its timeline, what changed, who is
// involved, where outlets disagree and who reported first.
export function storyPage(lang: Lang, story: Story, articles: Article[]) {
  const strings = i18n[lang];
  const facts = new Map(story.ledger.facts.map((fact) => [fact.id, fact]));
  const timeline = story.ledger.timeline
    .map((entry) => ({
      at: new Date(entry.at),
      kind: entry.kind,
      outlets: entry.outlets,
      facts: entry.facts.flatMap((id) => (facts.get(id) ? [facts.get(id) as LedgerFact] : [])),
    }))
    .filter((entry) => entry.facts.length > 0);

  return {
    ...strings,
    ...helpers(lang),
    lang,
    i18n,
    story,
    articles: articles
      .filter((item) => item.storyId === story.id)
      .sort((a, b) => a.publishedAt.getTime() - b.publishedAt.getTime()),
    entries: timeline,
    factLine,
    relationName: (relation: string) => strings.relations[relation] ?? relation,
    current: story.ledger.facts.filter((fact) => fact.current),
    title: `${story.title} · nowly`,
    description: story.summary,
  };
}
