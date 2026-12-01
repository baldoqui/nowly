import type { Article, Story } from './articles.js';

// A story told one day per page: the day's articles in full, the updates
// appended that day to older ones, and, on a day with reports but nothing new,
// the article those reports repeated. Days are calendar days in the page's
// time zone.

export interface StoryDay {
  key: string;
  date: Date;
  reports: number;
  articles: Article[];
  updates: { article: Article; at: Date; text: string }[];
}

export interface DayPage {
  day: StoryDay;
  index: number;
  total: number;
  previous: StoryDay | null;
  next: StoryDay | null;
  // The latest earlier article, shown when the day brought nothing new.
  repeated: Article | null;
  bars: { day: StoryDay | null; key: string; height: number; label: string | null }[];
}

const DAY = 24 * 3600 * 1000;

// YYYY-MM-DD of a moment in a time zone.
export function dayKey(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).format(date);
}

export function storyDays(story: Story, articles: Article[], timeZone: string): StoryDay[] {
  const days = new Map<string, StoryDay>();
  const dayOf = (date: Date) => {
    const key = dayKey(date, timeZone);
    let day = days.get(key);
    if (!day) {
      day = { key, date, reports: 0, articles: [], updates: [] };
      days.set(key, day);
    }
    return day;
  };

  for (const entry of story.ledger.timeline) dayOf(new Date(entry.at)).reports += entry.reports;
  const inStory = articles
    .filter((item) => item.storyId === story.id)
    .sort((a, b) => a.publishedAt.getTime() - b.publishedAt.getTime() || (a.id < b.id ? -1 : 1));
  for (const article of inStory) {
    const published = dayKey(article.publishedAt, timeZone);
    dayOf(article.publishedAt).articles.push(article);
    for (const update of article.updates ?? []) {
      const at = new Date(update.at);
      // Updates of the day's own articles are shown inside them.
      if (dayKey(at, timeZone) !== published) dayOf(at).updates.push({ article, at, text: update.text });
    }
  }

  // Days before the first article have nothing to show yet.
  const sorted = [...days.values()].sort((a, b) => a.key.localeCompare(b.key));
  const start = sorted.findIndex((day) => day.articles.length > 0);
  return start === -1 ? [] : sorted.slice(start);
}

// The page of one day (the latest when key is null), or null for a day the
// story has nothing on.
export function dayPage(days: StoryDay[], key: string | null, locale: string): DayPage | null {
  const index = key === null ? days.length - 1 : days.findIndex((day) => day.key === key);
  const day = days[index];
  if (!day) return null;

  const repeated =
    day.articles.length === 0 && day.updates.length === 0
      ? (days
          .slice(0, index)
          .flatMap((earlier) => earlier.articles)
          .at(-1) ?? null)
      : null;

  // One bar per calendar day from the first to the last, empty days included
  // so the gaps show. Labels are thinned so they fit side by side on a phone.
  const byKey = new Map(days.map((item) => [item.key, item]));
  const first = days[0] as StoryDay;
  const last = days.at(-1) as StoryDay;
  const span = Math.round((Date.parse(last.key) - Date.parse(first.key)) / DAY) + 1;
  const every = Math.max(1, Math.ceil(span / 7));
  const most = Math.max(1, ...days.map((item) => item.reports));
  const label = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const bars = Array.from({ length: span }, (_, i) => {
    const date = new Date(Date.parse(first.key) + i * DAY);
    const barKey = date.toISOString().slice(0, 10);
    const barDay = byKey.get(barKey) ?? null;
    return {
      day: barDay,
      key: barKey,
      height: barDay ? Math.max(4, (barDay.reports / most) * 100) : 0,
      label: i % every === 0 || barKey === day.key ? label.format(date) : null,
    };
  });

  return {
    day,
    index,
    total: days.length,
    previous: days[index - 1] ?? null,
    next: days[index + 1] ?? null,
    repeated,
    bars,
  };
}
