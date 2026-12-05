#!/usr/bin/env -S deno run -A
// Refreshes data/strudel-docs.json, the data behind the Strudel completion
// source (lua/user/strudel_cmp.lua).
//
// strudel.cc's own editor autocomplete reads a doc.json that the Strudel
// repo generates from its JSDoc comments. That file isn't published, but the
// @strudel/codemirror npm package bundles it, so this pulls it from there
// instead of cloning and building the Strudel repo.
//
// Usage: scripts/strudel-docs.ts

import { UntarStream } from 'jsr:@std/tar@0.1/untar-stream';

export type RawParam = {
  name: string;
  type?: { names?: string[] };
  description?: string;
  optional?: boolean;
  variable?: boolean;
  defaultvalue?: unknown;
};

export type RawDoc = {
  name?: string;
  longname?: string;
  kind?: string;
  description?: string;
  params?: RawParam[];
  examples?: string[];
  synonyms?: string[];
  tags?: { originalTitle?: string }[];
};

// labels: the name first, then the synonyms that complete to these docs.
export type Entry = { labels: string[]; signature: string; doc: string };

const PACKAGE = '@strudel/codemirror';
const BUNDLE_PATH = 'package/dist/index.mjs';
const OUT = new URL('../data/strudel-docs.json', import.meta.url);

// --- Pulling the docs out of the bundle -----------------------------------

// The bundler inlines doc.json as JSON.parse(`[...]`).
const MARKER = 'JSON.parse(`';

export function extractDocs(bundle: string): RawDoc[] {
  for (
    let at = bundle.indexOf(MARKER);
    at !== -1;
    at = bundle.indexOf(MARKER, at + 1)
  ) {
    const text = readTemplateLiteral(bundle, at + MARKER.length);
    if (text === undefined) continue;
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      continue;
    }
    if (Array.isArray(value) && value.some((d) => d?.longname)) {
      return value;
    }
  }
  throw new Error(
    `no docs array in ${PACKAGE}'s bundle: its format may have changed`,
  );
}

const ESCAPES: Record<string, string> = {
  n: '\n',
  t: '\t',
  r: '\r',
  b: '\b',
  f: '\f',
  v: '\v',
  '0': '\0',
  '\n': '', // line continuation
};

// Returns the cooked text of a template literal whose body starts at
// `start`, or undefined for one this can't read: one with ${} or \u/\x
// escapes (a bundler doesn't emit those for JSON), or one that never ends.
function readTemplateLiteral(src: string, start: number): string | undefined {
  let out = '';
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (c === '`') return out;
    if (c === '$' && src[i + 1] === '{') return undefined;
    if (c !== '\\') {
      out += c;
      continue;
    }
    const e = src[++i];
    if (e === 'u' || e === 'x') return undefined;
    out += ESCAPES[e] ?? e;
  }
  return undefined;
}

// --- Descriptions: JSDoc's HTML to markdown --------------------------------

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

// One pass, so `&amp;lt;` becomes `&lt;` and not `<`.
function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? whole;
    const hex = name[1].toLowerCase() === 'x';
    return String.fromCodePoint(
      parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10),
    );
  });
}

function tidy(md: string): string {
  return md
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Everything but <pre> blocks; entities are decoded by the caller.
function convert(html: string): string {
  return tidy(
    html
      .replace(
        /<blockquote[^>]*>([\s\S]*?)<\/blockquote>/g,
        (_, inner: string) =>
          '\n\n' +
          convert(inner)
            .split('\n')
            .map((line) => (line ? `> ${line}` : '>'))
            .join('\n') +
          '\n\n',
      )
      .replace(/<\/?(strong|b)>/g, '**')
      .replace(/<\/?(em|i)>/g, '*')
      .replace(/<\/?code>/g, '`')
      .replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, '[$2]($1)')
      .replace(/\s*<\/li>/g, '')
      .replace(/\s*<li[^>]*>\s*/g, '\n- ')
      .replace(/<\/?(p|ul|ol)[^>]*>/g, '\n\n')
      .replace(/<br\s*\/?>/g, '\n')
      .replace(/<\/?[a-z][^>]*>/gi, ''),
  );
}

export function htmlToMarkdown(html: string): string {
  // Code blocks go through untouched: set aside, put back at the end.
  const blocks: string[] = [];
  const rest = html.replace(
    /<pre[^>]*>\s*<code[^>]*>([\s\S]*?)<\/code>\s*<\/pre>/g,
    (_, code: string) => {
      blocks.push(
        '```javascript\n' + decodeEntities(code).trimEnd() + '\n```',
      );
      return `\n\n\0${blocks.length - 1}\0\n\n`;
    },
  );
  return decodeEntities(convert(rest)).replace(
    /\0(\d+)\0/g,
    (_, i: string) => blocks[Number(i)],
  );
}

// --- Completion entries -----------------------------------------------------

// The same filter as strudel.cc's autocomplete.
const HIDDEN_TAGS = ['superdirtOnly', 'noAutocomplete'];

const nameOf = (d: RawDoc) => d.name || d.longname;

function visible(d: RawDoc): boolean {
  const name = nameOf(d);
  return !!name && !name.startsWith('_') && d.kind !== 'package' &&
    !d.tags?.some((t) => HIDDEN_TAGS.includes(t.originalTitle ?? ''));
}

// Some names are documented twice, once with an empty internal copy
// (e.g. DoughVoice#note): the copy with more to say wins.
const richness = (d: RawDoc) =>
  (d.description?.length ?? 0) + (d.params?.length ?? 0) +
  (d.examples?.length ?? 0);

// Only top-level params: `config.rate` is a field of `config`.
function signature(name: string, params: RawParam[] = []): string {
  const top = params.filter((p) => !p.name.includes('.'));
  if (top.length === 0) return name;
  const args = top.map((p) => {
    const types = p.type?.names?.join(' | ');
    return (p.variable ? '...' : '') + p.name + (p.optional ? '?' : '') +
      (types ? `: ${types}` : '');
  });
  return `${name}(${args.join(', ')})`;
}

function paramLine(p: RawParam): string {
  const info = [
    p.type?.names?.join(' | '),
    p.optional && 'optional',
    p.defaultvalue !== undefined && `default \`${String(p.defaultvalue)}\``,
  ].filter(Boolean).join(', ');
  // One line per param, so the list stays a list.
  const desc = p.description
    ? htmlToMarkdown(p.description).replace(/\s*\n\s*/g, ' ')
    : '';
  return `- \`${p.name}\`` + (info ? ` (${info})` : '') +
    (desc ? `: ${desc}` : '');
}

function docText(d: RawDoc): string {
  const fence = (code: string) => '```javascript\n' + code.trimEnd() + '\n```';
  return [
    d.synonyms?.length &&
    'Synonyms: ' + d.synonyms.map((s) => `\`${s}\``).join(', '),
    d.description && htmlToMarkdown(d.description),
    d.params?.length &&
    ['**Parameters**', ...d.params.map(paramLine)].join('\n'),
    d.examples?.length &&
    ['**Examples**', ...d.examples.map(fence)].join('\n'),
  ].filter(Boolean).join('\n\n');
}

export function buildEntries(docs: RawDoc[]): Entry[] {
  const byName = new Map<string, RawDoc>();
  for (const d of docs.filter(visible)) {
    const name = nameOf(d)!;
    const seen = byName.get(name);
    if (!seen || richness(d) > richness(seen)) byName.set(name, d);
  }

  const names = [...byName.keys()].sort();
  // A synonym that has docs of its own (`cutoff`) completes to those, and
  // each label shows up once.
  const claimed = new Set(names);
  return names.map((name) => {
    const d = byName.get(name)!;
    const labels = [name];
    for (const s of d.synonyms ?? []) {
      if (claimed.has(s)) continue;
      claimed.add(s);
      labels.push(s);
    }
    return { labels, signature: signature(name, d.params), doc: docText(d) };
  });
}

// --- Fetching ---------------------------------------------------------------

async function fetchOk(url: string): Promise<Response> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res;
}

async function readFromTarball(
  res: Response,
  path: string,
): Promise<string> {
  const entries = res.body!
    .pipeThrough(new DecompressionStream('gzip'))
    .pipeThrough(new UntarStream());
  for await (const entry of entries) {
    if (entry.path === path && entry.readable) {
      return await new Response(entry.readable).text();
    }
    await entry.readable?.cancel();
  }
  throw new Error(`${path} not in the tarball`);
}

async function main() {
  const meta = await (await fetchOk(
    `https://registry.npmjs.org/${PACKAGE.replace('/', '%2f')}/latest`,
  )).json();
  const source = `${PACKAGE}@${meta.version}`;
  const bundle = await readFromTarball(
    await fetchOk(meta.dist.tarball),
    BUNDLE_PATH,
  );
  const entries = buildEntries(extractDocs(bundle));

  // One entry per line, so a refresh diffs line by line.
  const lines = entries.map((e) => JSON.stringify(e)).join(',\n');
  await Deno.mkdir(new URL('.', OUT), { recursive: true });
  await Deno.writeTextFile(
    OUT,
    `{"source":${JSON.stringify(source)},"entries":[\n${lines}\n]}\n`,
  );
  console.log(`${entries.length} entries from ${source} -> ${OUT.pathname}`);
}

if (import.meta.main) await main();
