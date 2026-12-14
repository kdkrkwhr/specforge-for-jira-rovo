import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  adfToText,
  docFromText,
  findAcceptanceSection,
  fingerprint,
  isAdfDoc,
  mergeAcceptanceCriteria,
  paragraph,
  textToAdfBlocks,
  type AdfDoc,
  type AdfNode,
} from '../src/engine/adf';

function heading(level: number, text: string): AdfNode {
  return { type: 'heading', attrs: { level }, content: [{ type: 'text', text }] };
}

function p(text: string): AdfNode {
  return { type: 'paragraph', content: [{ type: 'text', text }] };
}

function list(...items: string[]): AdfNode {
  return {
    type: 'bulletList',
    content: items.map((item) => ({ type: 'listItem', content: [p(item)] })),
  };
}

function doc(...content: AdfNode[]): AdfDoc {
  return { type: 'doc', version: 1, content };
}

describe('adfToText', () => {
  it('flattens headings, lists, code, mentions and cards', () => {
    const text = adfToText(
      doc(
        heading(2, 'Context'),
        p('Checkout fails for archived products.'),
        list('first item', 'second item'),
        {
          type: 'codeBlock',
          attrs: { language: 'bash' },
          content: [{ type: 'text', text: 'npm test' }],
        },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'See ' },
            { type: 'mention', attrs: { text: 'Jira Bot' } },
            { type: 'text', text: ' and ' },
            { type: 'inlineCard', attrs: { url: 'https://example.atlassian.net/browse/DEMO-1' } },
            { type: 'text', text: '.', marks: [{ type: 'strong' }] },
          ],
        },
      ),
    );
    assert.match(text, /## Context/);
    assert.match(text, /- first item/);
    assert.match(text, /```bash\nnpm test\n```/);
    assert.match(text, /@Jira Bot/);
    assert.match(text, /https:\/\/example\.atlassian\.net\/browse\/DEMO-1/);
  });

  it('returns an empty string for missing descriptions', () => {
    assert.equal(adfToText(null), '');
    assert.equal(adfToText(undefined), '');
    assert.equal(adfToText(''), '');
  });

  it('accepts a plain string as description', () => {
    assert.equal(adfToText('Just text'), 'Just text');
  });

  it('breaks lines inside a paragraph instead of embedding newlines', () => {
    const node = paragraph('line one\nline two');
    assert.equal(node.type, 'paragraph');
    assert.ok((node.content ?? []).some((child) => child.type === 'hardBreak'));
    assert.equal((node.content ?? []).some((child) => (child.text ?? '').includes('\n')), false);
  });

  it('recognises a doc', () => {
    assert.equal(isAdfDoc(doc(p('x'))), true);
    assert.equal(isAdfDoc({ type: 'paragraph' }), false);
    assert.equal(isAdfDoc(null), false);
  });
});

describe('mergeAcceptanceCriteria', () => {
  const original = doc(
    heading(2, 'Problem'),
    p('Support receives ten tickets a week.'),
    heading(2, 'Acceptance criteria'),
    p('Old criteria below.'),
    list('User can complete checkout', 'Error message shown'),
    heading(2, 'Notes'),
    p('Keep this line.'),
    { type: 'mediaSingle', content: [{ type: 'media', attrs: { id: 'abc' } }] },
  );

  it('replaces only the acceptance-criteria section', () => {
    const result = mergeAcceptanceCriteria(original, ['Given A When B Then C', 'Given D When E Then F']);
    assert.equal(result.mode, 'replaced');
    const text = adfToText(result.doc);
    assert.match(text, /## Problem/);
    assert.match(text, /Support receives ten tickets a week\./);
    assert.match(text, /## Notes/);
    assert.match(text, /Keep this line\./);
    assert.match(text, /Given A When B Then C/);
    assert.doesNotMatch(text, /User can complete checkout/);
    assert.doesNotMatch(text, /Old criteria below/);
    assert.equal(result.doc.content.filter((node) => node.type === 'bulletList').length, 1);
  });

  it('keeps an unrelated media node after the section', () => {
    const result = mergeAcceptanceCriteria(original, ['Given A When B Then C']);
    assert.ok(result.doc.content.some((node) => node.type === 'mediaSingle'));
  });

  it('is idempotent', () => {
    const once = mergeAcceptanceCriteria(original, ['Given A When B Then C']).doc;
    const twice = mergeAcceptanceCriteria(once, ['Given A When B Then C']).doc;
    assert.equal(JSON.stringify(twice), JSON.stringify(once));
  });

  it('does not mutate the original document', () => {
    const snapshot = JSON.stringify(original);
    mergeAcceptanceCriteria(original, ['x']);
    assert.equal(JSON.stringify(original), snapshot);
  });

  it('creates the section when the description has none', () => {
    const result = mergeAcceptanceCriteria(doc(p('Only a paragraph.')), ['Given A When B Then C']);
    assert.equal(result.mode, 'created');
    const text = adfToText(result.doc);
    assert.match(text, /Acceptance Criteria/);
    assert.match(text, /Only a paragraph\./);
    assert.match(text, /Given A When B Then C/);
  });

  it('handles an empty description', () => {
    const result = mergeAcceptanceCriteria(null, ['Given A When B Then C']);
    assert.equal(result.mode, 'created');
    assert.equal(result.doc.content.length, 2);
  });

  it('finds a Korean acceptance section', () => {
    const koreanDoc = doc(heading(2, '수용 기준'), list('기존 기준'), heading(2, '참고'));
    const section = findAcceptanceSection(koreanDoc);
    assert.ok(section);
    assert.equal(section?.headingIndex, 0);
    assert.equal(section?.endIndex, 2);
  });

  it('finds "Definition of Done" sections', () => {
    const dod = doc(heading(3, 'Definition of done'), list('a'), heading(3, 'Other'));
    assert.equal(findAcceptanceSection(dod)?.level, 3);
  });
});

describe('textToAdfBlocks', () => {
  it('round-trips the light markdown produced by adfToText', () => {
    const markdown = ['## Scope', 'In scope: checkout.', '- item one', '- item two', '```ts', 'const a = 1;', '```'].join('\n');
    const blocks = textToAdfBlocks(markdown);
    const text = adfToText(docFromText(markdown));
    assert.ok(blocks.some((block) => block.type === 'heading'));
    assert.ok(blocks.some((block) => block.type === 'bulletList'));
    assert.ok(blocks.some((block) => block.type === 'codeBlock'));
    assert.match(text, /## Scope/);
    assert.match(text, /- item one/);
    assert.match(text, /const a = 1;/);
  });

  it('keeps bold and inline code marks', () => {
    const doc = docFromText('**Bold** and `code`');
    const paragraphNode = doc.content[0];
    assert.equal(paragraphNode?.type, 'paragraph');
    const marks = (paragraphNode?.content ?? []).map((node) => node.marks?.[0]?.type).filter(Boolean);
    assert.deepEqual(marks, ['strong', 'code']);
  });
});

describe('fingerprint', () => {
  it('is stable and short', () => {
    assert.equal(fingerprint('abc'), fingerprint('abc'));
    assert.notEqual(fingerprint('abc'), fingerprint('abd'));
    assert.match(fingerprint('abc'), /^[0-9a-f]{8}$/);
  });
});
