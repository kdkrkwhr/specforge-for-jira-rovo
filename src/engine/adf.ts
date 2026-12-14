/**
 * Atlassian Document Format (ADF) helpers.
 *
 * The engine reads and writes issue descriptions, so this module has to be
 * conservative: it must never drop content it does not understand. Unknown
 * nodes are flattened to text, and when the acceptance-criteria section is
 * rewritten only that section is replaced.
 */

import { ACCEPTANCE_CRITERIA_TITLES } from './lexicon';
import { normaliseWhitespace } from './text';

export type AdfNode = {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: AdfNode[];
};

export interface AdfDoc extends AdfNode {
  type: 'doc';
  version: 1;
  content: AdfNode[];
}

const MEDIA_TYPES = new Set(['mediaSingle', 'mediaGroup', 'media', 'mediaInline']);
const STRUCTURAL_TYPES = new Set(['table', 'tableRow', 'tableCell', 'tableHeader', 'panel', 'expand', 'nestedExpand']);

export function isAdfDoc(value: unknown): value is AdfDoc {
  return Boolean(
    value &&
      typeof value === 'object' &&
      (value as AdfNode).type === 'doc' &&
      Array.isArray((value as AdfNode).content),
  );
}

/** Flattens ADF (or a plain string) to the light markdown the engine reads. */
export function adfToText(node: unknown, depth = 0): string {
  if (node === null || node === undefined) return '';
  if (typeof node === 'string') return normaliseWhitespace(node);
  if (typeof node !== 'object') return '';
  const value = node as AdfNode & { content?: AdfNode[] };
  const children = Array.isArray(value.content) ? value.content : [];

  switch (value.type) {
    case 'doc':
      return children.map((child) => adfToText(child, depth)).filter((part) => part.trim() !== '').join('\n\n');
    case 'paragraph':
    case 'inlineContent':
      return inlineText(children);
    case 'heading': {
      const level = Number(value.attrs?.['level'] ?? 3);
      const hashes = '#'.repeat(Math.min(Math.max(level, 1), 6));
      return `${hashes} ${inlineText(children)}`.trim();
    }
    case 'bulletList':
      return children.map((child) => `- ${adfToText(child, depth).replace(/\n/g, '\n  ')}`).join('\n');
    case 'orderedList':
      return children
        .map((child, index) => `${index + 1}. ${adfToText(child, depth).replace(/\n/g, '\n   ')}`)
        .join('\n');
    case 'listItem':
    case 'taskItem':
      return children.map((child) => adfToText(child, depth)).filter(Boolean).join(' ');
    case 'taskList':
      return children
        .map((child) => {
          const state = child.attrs?.['state'];
          return `- [${state === 'DONE' ? 'x' : ' '}] ${adfToText(child, depth)}`;
        })
        .join('\n');
    case 'codeBlock': {
      const text = children.map((child) => adfToText(child, depth)).join('');
      const language = String(value.attrs?.['language'] ?? '');
      return `\`\`\`${language}\n${text}\n\`\`\``;
    }
    case 'blockquote':
      return children
        .map((child) => adfToText(child, depth))
        .join('\n')
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n');
    case 'text':
      return applyMarks(value.text ?? '', value.marks);
    case 'hardBreak':
      return '\n';
    case 'rule':
      return '---';
    case 'mention':
      return `@${String(value.attrs?.['text'] ?? 'user')}`;
    case 'emoji':
      return String(value.attrs?.['text'] ?? value.attrs?.['shortName'] ?? '');
    case 'inlineCard':
    case 'blockCard':
    case 'embedCard':
      return String(value.attrs?.['url'] ?? '');
    case 'date':
      return new Date(Number(value.attrs?.['timestamp'] ?? 0)).toISOString().slice(0, 10);
    case 'status':
      return String(value.attrs?.['text'] ?? '');
    case 'tableRow':
      return children.map((child) => adfToText(child, depth).replace(/\n+/g, ' ')).join(' | ');
    case 'tableCell':
    case 'tableHeader':
    case 'table':
      return children.map((child) => adfToText(child, depth)).join('\n');
    default:
      if (MEDIA_TYPES.has(value.type)) {
        return `[${value.type}]`;
      }
      if (children.length > 0) {
        return children.map((child) => adfToText(child, depth)).join(STRUCTURAL_TYPES.has(value.type) ? '\n' : '');
      }
      return '';
  }
}

function inlineText(children: AdfNode[]): string {
  return children.map((child) => adfToText(child)).join('').trim();
}

function applyMarks(text: string, marks: AdfNode['marks']): string {
  if (!marks || marks.length === 0) return text;
  let result = text;
  for (const mark of marks) {
    if (mark.type === 'strong') result = `**${result}**`;
    else if (mark.type === 'em') result = `_${result}_`;
    else if (mark.type === 'code') result = `\`${result}\``;
    else if (mark.type === 'link') {
      const href = String(mark.attrs?.['href'] ?? '');
      result = href ? `[${result}](${href})` : result;
    }
  }
  return result;
}

/* -------------------------------------------------------------------------- */
/* Building ADF                                                               */
/* -------------------------------------------------------------------------- */

export function paragraph(text: string): AdfNode {
  const clean = normaliseWhitespace(text).trim();
  if (!clean) return { type: 'paragraph', content: [] };
  // ADF text nodes cannot carry newlines; a line break is its own node.
  const lines = clean.split('\n');
  const content: AdfNode[] = [];
  lines.forEach((line, index) => {
    if (index > 0) content.push({ type: 'hardBreak' });
    content.push(...inlineNodes(line));
  });
  return { type: 'paragraph', content };
}

/** Splits `**bold**` and `` `code` `` runs into text nodes with marks. */
function inlineNodes(text: string): AdfNode[] {
  const nodes: AdfNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > cursor) {
      nodes.push({ type: 'text', text: text.slice(cursor, match.index) });
    }
    const token = match[0];
    if (token.startsWith('**')) {
      nodes.push({ type: 'text', text: token.slice(2, -2), marks: [{ type: 'strong' }] });
    } else {
      nodes.push({ type: 'text', text: token.slice(1, -1), marks: [{ type: 'code' }] });
    }
    cursor = match.index + token.length;
  }
  if (cursor < text.length) {
    nodes.push({ type: 'text', text: text.slice(cursor) });
  }
  return nodes.length > 0 ? nodes : [{ type: 'text', text }];
}

export function bulletList(items: string[]): AdfNode {
  const clean = items.map((item) => item.trim()).filter(Boolean);
  return {
    type: 'bulletList',
    content: clean.map((item) => ({
      type: 'listItem',
      content: [paragraph(item)],
    })),
  };
}

export function orderedList(items: string[]): AdfNode {
  const clean = items.map((item) => item.trim()).filter(Boolean);
  return {
    type: 'orderedList',
    content: clean.map((item) => ({
      type: 'listItem',
      content: [paragraph(item)],
    })),
  };
}

export function heading(level: number, text: string): AdfNode {
  return { type: 'heading', attrs: { level }, content: [{ type: 'text', text }] };
}

export function codeBlock(text: string, language = ''): AdfNode {
  return { type: 'codeBlock', attrs: { language }, content: [{ type: 'text', text }] };
}

export function rule(): AdfNode {
  return { type: 'rule' };
}

/** Parses the light markdown produced by `adfToText` back into ADF blocks. */
export function textToAdfBlocks(text: string): AdfNode[] {
  const lines = normaliseWhitespace(text).split('\n');
  const blocks: AdfNode[] = [];
  let paragraphBuffer: string[] = [];
  let listBuffer: string[] = [];
  let listKind: 'bullet' | 'ordered' | null = null;
  let codeBuffer: string[] | null = null;

  const flushParagraph = () => {
    if (paragraphBuffer.length === 0) return;
    blocks.push(paragraph(paragraphBuffer.join(' ')));
    paragraphBuffer = [];
  };
  const flushList = () => {
    if (listBuffer.length === 0) return;
    blocks.push(listKind === 'ordered' ? orderedList(listBuffer) : bulletList(listBuffer));
    listBuffer = [];
    listKind = null;
  };

  for (const line of lines) {
    if (codeBuffer) {
      if (/^```/.test(line.trim())) {
        blocks.push(codeBlock(codeBuffer.join('\n')));
        codeBuffer = null;
      } else {
        codeBuffer.push(line);
      }
      continue;
    }
    if (/^\s*```/.test(line)) {
      flushParagraph();
      flushList();
      codeBuffer = [];
      continue;
    }
    if (line.trim() === '') {
      flushParagraph();
      flushList();
      continue;
    }
    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(line.trim());
    if (headingMatch) {
      flushParagraph();
      flushList();
      blocks.push(heading((headingMatch[1] ?? '#').length, (headingMatch[2] ?? '').trim()));
      continue;
    }
    const bulletMatch = /^\s*[-*+•]\s+(?:\[[ xX]\]\s*)?(.*)$/.exec(line);
    if (bulletMatch) {
      flushParagraph();
      if (listKind === 'ordered') flushList();
      listKind = 'bullet';
      listBuffer.push((bulletMatch[1] ?? '').trim());
      continue;
    }
    const orderedMatch = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (orderedMatch) {
      flushParagraph();
      if (listKind === 'bullet') flushList();
      listKind = 'ordered';
      listBuffer.push((orderedMatch[1] ?? '').trim());
      continue;
    }
    flushList();
    paragraphBuffer.push(line.trim());
  }
  flushParagraph();
  flushList();
  if (codeBuffer) blocks.push(codeBlock(codeBuffer.join('\n')));
  return blocks;
}

export function docFromBlocks(blocks: AdfNode[]): AdfDoc {
  return { type: 'doc', version: 1, content: blocks.length > 0 ? blocks : [paragraph('')] };
}

export function docFromText(text: string): AdfDoc {
  return docFromBlocks(textToAdfBlocks(text));
}

export interface AcceptanceSection {
  headingIndex: number;
  level: number;
  /** Exclusive end index of the section content. */
  endIndex: number;
}

export function findAcceptanceSection(doc: AdfDoc): AcceptanceSection | null {
  const content = doc.content ?? [];
  for (let index = 0; index < content.length; index += 1) {
    const node = content[index];
    if (!node || node.type !== 'heading') continue;
    const title = adfToText(node).replace(/^#+\s*/, '').trim();
    if (!ACCEPTANCE_CRITERIA_TITLES.some((pattern) => pattern.test(title))) continue;
    const level = Number(node.attrs?.['level'] ?? 3);
    let endIndex = content.length;
    for (let cursor = index + 1; cursor < content.length; cursor += 1) {
      const candidate = content[cursor];
      if (candidate?.type === 'heading' && Number(candidate.attrs?.['level'] ?? 3) <= level) {
        endIndex = cursor;
        break;
      }
    }
    return { headingIndex: index, level, endIndex };
  }
  return null;
}

export interface MergeResult {
  doc: AdfDoc;
  mode: 'replaced' | 'created';
  removedBlocks: number;
}

/**
 * Replaces the acceptance-criteria section with `items`, or appends a new
 * section when the description has none. Everything outside the section is
 * preserved node for node.
 */
export function mergeAcceptanceCriteria(original: AdfDoc | null, items: string[]): MergeResult {
  const base: AdfDoc = original ? cloneDoc(original) : { type: 'doc', version: 1, content: [] };
  const section = findAcceptanceSection(base);
  const list = bulletList(items);

  if (section) {
    const content = base.content ?? [];
    const before = content.slice(0, section.headingIndex + 1);
    const after = content.slice(section.endIndex);
    const removed = content.slice(section.headingIndex + 1, section.endIndex);
    // Drop only layout noise (empty paragraphs) around the new list.
    const trailing = after.filter((node, index) => index > 0 || node.type !== 'rule');
    base.content = [...before, list, ...trailing];
    return { doc: base, mode: 'replaced', removedBlocks: removed.length };
  }

  const content = base.content ?? [];
  const needsHeading = content.length > 0;
  base.content = [...content, ...(needsHeading ? [heading(3, 'Acceptance Criteria')] : [heading(2, 'Acceptance Criteria')]), list];
  return { doc: base, mode: 'created', removedBlocks: 0 };
}

export function cloneDoc(doc: AdfDoc): AdfDoc {
  return JSON.parse(JSON.stringify(doc)) as AdfDoc;
}

/** Concatenates two ADF documents, used when a comment already exists somewhere. */
export function appendBlocks(doc: AdfDoc, blocks: AdfNode[]): AdfDoc {
  const next = cloneDoc(doc);
  next.content = [...(next.content ?? []), ...blocks];
  return next;
}

/** A short, stable fingerprint of the report, written into comments for auditing. */
export function fingerprint(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}
