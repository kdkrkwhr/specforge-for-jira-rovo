/**
 * Text helpers for Jira content that has already been flattened to plain text
 * (see `adfToText`). Descriptions reach the engine as light markdown: headings
 * become `## Heading`, list items keep their bullet, paragraphs are separated by
 * a blank line. Everything here works on that shape and on hand-written text.
 */

export interface SectionInfo {
  title: string;
  level: number;
  headingLine: number;
  bodyStart: number;
  bodyEnd: number;
  body: string;
}

const HEADING_RE = /^(#{1,6})\s+(.+?)\s*#*$/;
const BOLD_HEADING_RE = /^\*\*(.{1,80})\*\*:?$/;
const BULLET_RE = /^\s*(?:[-*+•]|\d+[.)])\s+(?:\[[ xX]\]\s*)?(.+?)\s*$/;

export function normaliseWhitespace(value: string): string {
  return value.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/[ \t]+$/gm, '');
}

export function truncate(value: string, max: number): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

export function countWords(value: string): number {
  const trimmed = value.trim();
  if (!trimmed) return 0;
  // Count CJK characters individually: Korean text has few spaces.
  const cjk = (trimmed.match(/[\u3131-\uD79D]/g) ?? []).length;
  const latin = trimmed.replace(/[\u3131-\uD79D]/g, ' ').split(/\s+/).filter(Boolean).length;
  return cjk + latin;
}

/** Finds the first heading whose title matches one of the patterns. */
export function findSection(text: string, titlePatterns: RegExp[]): SectionInfo | null {
  const lines = normaliseWhitespace(text).split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    const heading = HEADING_RE.exec(line);
    const bold = !heading ? BOLD_HEADING_RE.exec(line.trim()) : null;
    const title = heading ? (heading[2] ?? '') : bold ? (bold[1] ?? '') : null;
    if (!title) continue;
    if (!titlePatterns.some((pattern) => pattern.test(title))) continue;

    const level = heading ? (heading[1] ?? '#').length : 6;
    let bodyEnd = lines.length;
    for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
      const candidate = lines[cursor] ?? '';
      const next = HEADING_RE.exec(candidate) ?? (candidate.trim().match(BOLD_HEADING_RE) ? [candidate, '######'] : null);
      if (next && next[1] && next[1].length <= level) {
        bodyEnd = cursor;
        break;
      }
    }
    return {
      title,
      level,
      headingLine: index,
      bodyStart: index + 1,
      bodyEnd,
      body: lines.slice(index + 1, bodyEnd).join('\n').trim(),
    };
  }
  return null;
}

/** Removes a bullet or numbering prefix from a single line. */
export function stripListMarker(line: string): string {
  return line.replace(/^\s*(?:[-*+•]|\d+[.)])\s+(?:\[[ xX]\]\s*)?/, '').trim();
}

export function isListItem(line: string): boolean {
  return BULLET_RE.test(line);
}

/** List items of a section body; falls back to sentences when no list exists. */
export function extractListItems(body: string): string[] {
  const lines = normaliseWhitespace(body)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const bullets = lines.filter(isListItem).map(stripListMarker).filter(Boolean);
  if (bullets.length > 0) return bullets;

  const sentences = splitSentences(lines.join(' '));
  return sentences.length > 0 ? sentences : [lines.join(' ')];
}

export function splitSentences(value: string): string[] {
  return normaliseWhitespace(value)
    .replace(/\n+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'(\uAC00-\uD7A3])/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 1);
}

export function sentenceOf(text: string, offset: number): string {
  const before = text.lastIndexOf('\n', Math.max(0, offset - 1));
  const after = text.indexOf('\n', offset);
  const start = before < 0 ? 0 : before + 1;
  const end = after < 0 ? text.length : after;
  return text.slice(start, end).trim();
}

/** Human-readable location for evidence, e.g. "description line 4". */
export function locationOf(text: string, offset: number): string {
  const line = text.slice(0, offset).split('\n').length;
  return `description line ${line}`;
}

export function uniqueBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const id = key(item);
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(item);
  }
  return result;
}
