import type { LedgerFact, Story } from './articles.js';

// A story's timeline as a chart: report volume per time bucket as bars, and one
// clickable dot per turning point (a fact nowly_core marked as a significant
// development). Only turning points are interactive, and the list next to the
// chart shows exactly those, so no click leads to an empty view.

export interface TurningPoint {
  id: string;
  index: number;
  at: Date;
  label: string;
  kind: string;
  subject: string;
  value: string;
  outlets: number;
  x: number;
  y: number;
  r: number;
}

export interface StoryChart {
  width: number;
  height: number;
  base: number;
  bars: { x: number; y: number; width: number; height: number; title: string }[];
  ticks: { x: number; label: string }[];
  turns: TurningPoint[];
}

const WIDTH = 600;
const HEIGHT = 102;
const BASE = 100;
const BAR_TOP = 46;
const DOT_Y = 36;
const DOT_STEP = 9;
const MAX_STACK = 3;
const MAX_TURNS = 30;
const MAX_BARS = 96;
const BUCKET_HOURS = [1, 2, 3, 6, 12, 24];
const HOUR = 3600 * 1000;
const KINDS = new Set(['position', 'legal', 'decision', 'agreement', 'escalation', 'outcome']);
// Share of the shorter value's words found in the other above which two facts
// of the same kind tell the same development.
const SAME_WORDS = 0.5;
const STOPWORDS = new Set([
  'que', 'com', 'por', 'para', 'pelo', 'pela', 'dos', 'das', 'nos', 'nas', 'uma', 'foi', 'foram', 'sao', 'ser', 'sido', 'ate', 'apos',
  'the', 'and', 'for', 'with', 'was', 'were', 'has', 'had', 'have', 'been', 'from', 'that', 'its', 'after',
]);

export function words(text: string) {
  const normalized = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/(\d)[.,](\d)/g, '$1$2');
  return new Set(normalized.split(/[^\p{L}\p{N}]+/u).filter((word) => (word.length >= 3 || /\d/.test(word)) && !STOPWORDS.has(word)));
}

export function overlap(a: Set<string>, b: Set<string>) {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared++;
  return shared / Math.min(a.size, b.size);
}

interface Candidate {
  fact: LedgerFact;
  words: Set<string>;
}

// Outlets paraphrase one development into several facts and repeat it hours
// later. Facts of the same kind tell the same turning point when they have the
// same subject and either came out at the same moment (one report split into
// several facts) or one value's words are mostly in the other's; facts about
// different subjects only when the values have the same words (one decision
// about several people).
function sameTurn(a: Candidate, b: Candidate) {
  if (a.fact.major !== b.fact.major) return false;
  const shared = overlap(a.words, b.words);
  if (a.fact.subject !== b.fact.subject) return shared === 1 && a.words.size === b.words.size;
  return a.fact.firstReportedAt === b.fact.firstReportedAt || shared >= SAME_WORDS;
}

// The most cited facts found the turning points and the others join the first
// founder they repeat. Comparing with founders only, not with every member,
// keeps short values ("invaded the Congress") from chaining distinct
// developments together. A turning point is dated by its founder: the most
// cited version is the least likely to come from a page updated after GDELT
// listed it.
function pickTurns(facts: LedgerFact[]) {
  const candidates: Candidate[] = facts
    .filter((fact) => KINDS.has(fact.major))
    .map((fact) => ({ fact, words: words(fact.value) }))
    .sort((a, b) => b.fact.sources.length - a.fact.sources.length || a.fact.firstReportedAt.localeCompare(b.fact.firstReportedAt) || (a.fact.id < b.fact.id ? -1 : 1));
  const turns: { founder: Candidate; subjects: Set<string> }[] = [];
  for (const candidate of candidates) {
    const turn = turns.find((t) => sameTurn(t.founder, candidate));
    if (turn) turn.subjects.add(candidate.fact.subject);
    else turns.push({ founder: candidate, subjects: new Set([candidate.fact.subject]) });
  }
  return turns
    .slice(0, MAX_TURNS)
    .map(({ founder, subjects }) => ({
      fact: founder.fact,
      subject: [...subjects].join(', '),
      outlets: founder.fact.sources.length,
      at: new Date(founder.fact.firstReportedAt),
    }))
    .sort((a, b) => a.at.getTime() - b.at.getTime() || (a.fact.id < b.fact.id ? -1 : 1));
}

export function storyChart(story: Story, locale: string, timeZone: string): StoryChart {
  const picked = pickTurns(story.ledger.facts);
  const times = [
    story.firstSeenAt.getTime(),
    story.lastSeenAt.getTime(),
    ...story.ledger.timeline.map((entry) => new Date(entry.at).getTime()),
    ...picked.map((turn) => turn.at.getTime()),
  ];
  const start = Math.floor(Math.min(...times) / HOUR) * HOUR;
  const hours = Math.max(1, Math.ceil((Math.max(...times) + 1 - start) / HOUR));
  const bucketHours = BUCKET_HOURS.find((size) => hours / size <= MAX_BARS) ?? 24;
  const buckets = Math.ceil(hours / bucketHours);
  const span = buckets * bucketHours * HOUR;
  const xOf = (time: number) => ((time - start) / span) * WIDTH;
  const bucketOf = (time: number) => Math.min(buckets - 1, Math.floor((time - start) / (bucketHours * HOUR)));

  const reports = new Array<number>(buckets).fill(0);
  for (const entry of story.ledger.timeline) reports[bucketOf(new Date(entry.at).getTime())]! += entry.reports;
  const most = Math.max(1, ...reports);
  const barWidth = WIDTH / buckets;
  const time = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone });
  const bars = reports.map((count, i) => {
    const height = count === 0 ? 0 : Math.max(1.5, (count / most) * (BASE - BAR_TOP));
    return {
      x: i * barWidth + Math.min(0.6, barWidth * 0.1),
      y: BASE - height,
      width: Math.max(0.5, barWidth - Math.min(1.2, barWidth * 0.2)),
      height,
      title: `${time.format(new Date(start + i * bucketHours * HOUR))} · ${count}`,
    };
  });

  // A label at each local midnight, skipping those too close to the previous
  // one to fit side by side on a phone.
  const hourOf = new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone });
  const day = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone });
  const ticks: StoryChart['ticks'] = [];
  for (let t = start; t < start + span; t += HOUR) {
    if (Number(hourOf.format(new Date(t))) !== 0) continue;
    const x = xOf(t);
    if (x > WIDTH - 60 || (ticks.length > 0 && x - ticks.at(-1)!.x < 110)) continue;
    ticks.push({ x, label: day.format(new Date(t)) });
  }

  // Dots of one bucket stack upward so they stay apart.
  const stack = new Map<number, number>();
  const turns = picked.map(({ fact, subject, outlets, at }, index) => {
    const bucket = bucketOf(at.getTime());
    const level = Math.min(MAX_STACK, stack.get(bucket) ?? 0);
    stack.set(bucket, level + 1);
    return {
      id: fact.id,
      index,
      at,
      label: time.format(at),
      kind: fact.major,
      subject,
      value: fact.value,
      outlets,
      x: Math.min(WIDTH - 6, Math.max(6, xOf(at.getTime()))),
      y: DOT_Y - level * DOT_STEP,
      r: 2.5 + Math.min(3.5, Math.sqrt(outlets) * 0.6),
    };
  });

  return { width: WIDTH, height: HEIGHT, base: BASE, bars, ticks, turns };
}
