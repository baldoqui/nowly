import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import type { Article } from './articles.js';
import type { ImageStore } from './r2.js';

const MAX_BYTES = 4 * 1024 * 1024;
const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
};

// Downloads once into a cache that survives site rebuilds. The photo is kept
// as published, without any change, and hosted by the site itself instead of
// linking to the outlet that happened to publish it.
async function download(url: string, cacheDir: string): Promise<string | null> {
  const name = createHash('sha1').update(url).digest('hex');
  for (const extension of Object.values(EXTENSIONS)) {
    try {
      await fs.access(path.join(cacheDir, `${name}.${extension}`));
      return `${name}.${extension}`;
    } catch {
      // Not cached with this extension.
    }
  }

  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(20_000),
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'image/*' },
    });
    const extension = EXTENSIONS[(response.headers.get('content-type') ?? '').split(';')[0]!.trim()];
    if (!response.ok || !extension) return null;

    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_BYTES) return null;

    await fs.mkdir(cacheDir, { recursive: true });
    await fs.writeFile(path.join(cacheDir, `${name}.${extension}`), bytes);
    return `${name}.${extension}`;
  } catch {
    return null;
  }
}

const CONTENT_TYPES = Object.fromEntries(Object.entries(EXTENSIONS).map(([type, extension]) => [extension, type]));

// Gives each article's image the address the site serves it from: the image
// store when there is one, else docs/img. An article whose photo cannot be
// downloaded is shown without it.
export async function hostImages(
  articles: Article[],
  cacheDir: string,
  outputDir: string,
  store: ImageStore | null = null,
): Promise<number> {
  let hosted = 0;
  if (!store) await fs.mkdir(outputDir, { recursive: true });

  for (const article of articles) {
    if (!article.image) continue;
    const file = await download(article.image.url, cacheDir);
    if (!file) {
      article.image = null;
      continue;
    }
    if (store) {
      if (!(await store.has(file))) {
        const type = CONTENT_TYPES[file.split('.').pop() ?? ''] ?? 'application/octet-stream';
        await store.put(file, await fs.readFile(path.join(cacheDir, file)), type);
      }
      article.image.src = store.url(file);
    } else {
      await fs.copyFile(path.join(cacheDir, file), path.join(outputDir, file));
      article.image.src = `/img/${file}`;
    }
    hosted++;
  }
  return hosted;
}
