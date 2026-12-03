import 'dotenv/config';
import pg from 'pg';

// Articles and stories are written by nowly_core into the news_articles and
// stories tables, which are the contract between the two projects. Only
// published articles, and stories with at least one, are read.
export interface Article {
  id: string;
  slug: string;
  locale: string;
  title: string;
  lead: string;
  body: string;
  background: string;
  category: string | null;
  sourceLanguage: string | null;
  placeName: string | null;
  country: string | null;
  // title is missing on sources recorded before headlines were stored.
  sources: { name: string; url: string; title?: string }[] | null;
  publishedAt: Date;
  // Null on articles written before stories existed.
  storyId: string | null;
  // The event whose window produced the article.
  eventId: string | null;
  kind: 'original' | 'followup' | null;
  previousArticleId: string | null;
  // Paragraphs added later, oldest first.
  updates: { at: string; text: string }[] | null;
  // Ids of similar earlier articles of other stories.
  related: string[] | null;
  // A photo of a report of the event whose credit names an outlet that allows
  // reproduction (policy id in license); null when none was found. src is
  // where the site serves its copy from, set when the site is generated.
  image: { url: string; credit: string; caption: string | null; license: string; sourceUrl: string; src?: string } | null;
  // Sum of the domain ratings of the distinct outlets that reported the
  // article's event; outlets without a rating count as zero.
  score: number;
}

export interface LedgerFact {
  id: string;
  subject: string;
  relation: string;
  aspect: string;
  value: string;
  major: string;
  current: boolean;
  time: string;
  firstReportedAt: string;
  firstSources: string[];
  sources: string[];
  contradictedBy: string[];
  evidence: { source: string; quote: string; url: string | null }[];
}

// What nowly_core derives from a story's facts (stories.ledger).
export interface Ledger {
  facts: LedgerFact[];
  changes: { subject: string; relation: string; aspect: string; from: string; to: string; at: string; sources: string[] }[];
  contradictions: { subject: string; relation: string; aspect: string; values: { value: string; sources: string[] }[] }[];
  people: { id: string; name: string; kind: string; facts: number }[];
  coverage: { reports: number; outlets: number; firstOutlets: string[]; firstSeenAt: string | null };
  timeline: { eventId: string; at: string; kind: string; reports: number; outlets: number; facts: string[] }[];
}

export interface Story {
  id: string;
  slug: string;
  locale: string;
  title: string;
  summary: string;
  category: string | null;
  firstSeenAt: Date;
  lastSeenAt: Date;
  ledger: Ledger;
}

// Site language -> article locales shown under it.
const LOCALES: Record<string, string[]> = {
  en: ['en'],
  pt: ['pt-BR', 'pt-PT', 'pt'],
};

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

export async function listArticles(lang: string): Promise<Article[]> {
  const { rows } = await pool.query(
    `
      SELECT
        id, slug, locale, title, lead, body, background, category,
        source_language AS "sourceLanguage",
        place_name AS "placeName",
        country, sources,
        published_at AS "publishedAt",
        story_id AS "storyId",
        event_id AS "eventId",
        kind,
        previous_article_id AS "previousArticleId",
        updates, related,
        COALESCE((
          SELECT SUM(da.score)
          FROM (
            SELECT DISTINCT lower(regexp_replace(r.source, '^www\\.', '')) AS domain
            FROM events e
            JOIN reports r ON r.id = ANY(e.report_ids)
            WHERE e.id = news_articles.event_id
          ) o
          JOIN domain_authority da ON da.domain = o.domain
        ), 0)::float AS score,
        image_url AS "imageUrl",
        image_credit AS "imageCredit",
        image_caption AS "imageCaption",
        image_license AS "imageLicense",
        image_source_url AS "imageSourceUrl"
      FROM news_articles
      WHERE published_at IS NOT NULL
        AND locale = ANY($1)
      ORDER BY published_at DESC, id DESC
    `,
    [LOCALES[lang] ?? []],
  );

  return rows.map(({ imageUrl, imageCredit, imageCaption, imageLicense, imageSourceUrl, ...article }) => ({
    ...article,
    image:
      imageUrl && imageCredit && imageLicense && imageSourceUrl
        ? { url: imageUrl, credit: imageCredit, caption: imageCaption, license: imageLicense, sourceUrl: imageSourceUrl }
        : null,
  }));
}

export async function listStories(lang: string): Promise<Story[]> {
  const { rows } = await pool.query(
    `
      SELECT
        s.id, s.slug, s.locale, s.title, s.summary, s.category, s.ledger,
        s.first_seen_at AS "firstSeenAt",
        s.last_seen_at AS "lastSeenAt"
      FROM stories s
      WHERE s.locale = ANY($1)
        AND EXISTS (SELECT 1 FROM news_articles a WHERE a.story_id = s.id AND a.published_at IS NOT NULL)
      ORDER BY s.last_seen_at DESC, s.id
    `,
    [LOCALES[lang] ?? []],
  );

  return rows;
}

// Slugs stories had before they were renamed, for redirects to the current
// address (story_slugs in nowly_core).
export async function listOldStorySlugs(lang: string): Promise<{ slug: string; storyId: string }[]> {
  const { rows } = await pool.query(
    `
      SELECT o.slug, o.story_id AS "storyId"
      FROM story_slugs o
      JOIN stories s ON s.id = o.story_id
      WHERE s.locale = ANY($1)
      ORDER BY o.slug
    `,
    [LOCALES[lang] ?? []],
  );

  return rows;
}

export async function closeDatabase(): Promise<void> {
  await pool.end();
}
