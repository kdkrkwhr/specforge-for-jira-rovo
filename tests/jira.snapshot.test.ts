import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { loadSnapshot, textOf, VERIFICATION_PROPERTY } from '../src/jira/snapshot';
import type { RawIssue } from '../src/jira/types';
import { FakeGateway } from './fixtures/fakeGateway';

function p(text: string): { type: string; content: { type: string; text: string }[] } {
  return { type: 'paragraph', content: [{ type: 'text', text }] };
}

const parentIssue: RawIssue = {
  key: 'DEMO-10',
  fields: {
    summary: 'Checkout reliability',
    description: { type: 'doc', version: 1, content: [p('Reduce checkout failures to under 0.5% of sessions.')] },
    issuetype: { name: 'Epic' },
  },
};

const issue: RawIssue = {
  id: '10001',
  key: 'DEMO-101',
  fields: {
    summary: 'Checkout: fail the order instead of showing a 500',
    description: {
      type: 'doc',
      version: 1,
      content: [p('When a cart contains an archived product, checkout returns a 500.'), p('Support gets ten tickets a week.')],
    },
    status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
    issuetype: { name: 'Story', subtask: false },
    labels: ['checkout', 'reliability'],
    project: { key: 'DEMO' },
    parent: { key: 'DEMO-10', fields: { summary: 'Checkout reliability' } },
    customfield_10016: 5,
    customfield_10200: 'Given a cart with an archived product Then the order is rejected with 409',
    timeoriginalestimate: 7200,
    issuelinks: [
      {
        type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
        inwardIssue: {
          key: 'DEMO-90',
          fields: { summary: 'Cart service: expose archived flag', status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } }, issuetype: { name: 'Story' } },
        },
      },
      {
        type: { name: 'Relates', inward: 'relates to', outward: 'relates to' },
        outwardIssue: { key: 'DEMO-55', fields: { summary: 'Checkout metrics', status: { name: 'Done', statusCategory: { key: 'done' } } } },
      },
    ],
    subtasks: [{ key: 'DEMO-102', fields: { summary: 'Add 409 handling', status: { name: 'To Do', statusCategory: { key: 'new' } } } }],
    comment: {
      comments: [
        { id: 'c1', author: { displayName: 'Jira Bot' }, body: { type: 'doc', version: 1, content: [p('Linked from the epic.')] } },
        { id: 'c2', author: { displayName: 'Donggi Kim' }, body: { type: 'doc', version: 1, content: [p('The API already returns 409; the UI swallows it and shows a 500 instead.')] } },
      ],
    },
    attachment: [{ filename: 'checkout-error.png', mimeType: 'image/png', size: 20480 }],
  },
};

function makeGateway(): FakeGateway {
  return new FakeGateway({
    issues: { 'DEMO-101': issue, 'DEMO-10': parentIssue },
    storyPointsFieldId: 'customfield_10016',
    acceptanceFieldId: 'customfield_10200',
    remoteLinks: {
      'DEMO-101': [
        { object: { title: 'Checkout resilience design', url: 'https://example.atlassian.net/wiki/spaces/DEMO/pages/123456/Checkout' } },
        { object: { title: 'Grafana dashboard', url: 'https://grafana.example.com/d/abc' } },
      ],
    },
    pages: {
      'https://example.atlassian.net/wiki/spaces/DEMO/pages/123456/Checkout': {
        id: '123456',
        title: 'Checkout resilience design',
        url: 'https://example.atlassian.net/wiki/spaces/DEMO/pages/123456/Checkout',
        text: 'The API must return 409 for archived products.',
      },
    },
    previous: {
      'DEMO-101': { score: 71, band: 'needs-work', verifiedAt: '2026-12-01T00:00:00.000Z' },
    },
  });
}

describe('loadSnapshot', () => {
  it('maps the issue, its status and its project', async () => {
    const snapshot = await loadSnapshot(makeGateway(), 'DEMO-101');
    assert.equal(snapshot.key, 'DEMO-101');
    assert.equal(snapshot.issueType, 'Story');
    assert.equal(snapshot.status, 'In Progress');
    assert.equal(snapshot.statusCategory, 'indeterminate');
    assert.equal(snapshot.projectKey, 'DEMO');
    assert.deepEqual(snapshot.labels, ['checkout', 'reliability']);
    assert.match(snapshot.descriptionText, /archived product/);
  });

  it('reads story points and a dedicated acceptance criteria field', async () => {
    const snapshot = await loadSnapshot(makeGateway(), 'DEMO-101');
    assert.equal(snapshot.storyPoints, 5);
    assert.equal(snapshot.originalEstimateSeconds, 7200);
    assert.match(snapshot.acceptanceFieldText ?? '', /409/);
  });

  it('normalises link relationships from the point of view of the issue', async () => {
    const snapshot = await loadSnapshot(makeGateway(), 'DEMO-101');
    const blockedBy = snapshot.links.find((link) => link.key === 'DEMO-90');
    const relates = snapshot.links.find((link) => link.key === 'DEMO-55');
    assert.equal(blockedBy?.relationship, 'is blocked by');
    assert.equal(blockedBy?.statusCategory, 'indeterminate');
    assert.equal(relates?.relationship, 'relates to');
    assert.equal(relates?.statusCategory, 'done');
  });

  it('fetches the parent epic when the inline fields are incomplete', async () => {
    const snapshot = await loadSnapshot(makeGateway(), 'DEMO-101');
    assert.equal(snapshot.parent?.key, 'DEMO-10');
    assert.equal(snapshot.parent?.summary, 'Checkout reliability');
    assert.match(snapshot.parent?.descriptionText ?? '', /0\.5%/);
  });

  it('reads comments as text and keeps the latest ones', async () => {
    const snapshot = await loadSnapshot(makeGateway(), 'DEMO-101', { maxComments: 1 });
    assert.equal(snapshot.comments.length, 1);
    assert.equal(snapshot.comments[0]?.author, 'Donggi Kim');
    assert.match(snapshot.comments[0]?.body ?? '', /swallows it/);
  });

  it('reads linked Confluence pages and skips non-Confluence links', async () => {
    const snapshot = await loadSnapshot(makeGateway(), 'DEMO-101');
    assert.equal(snapshot.documents.length, 1);
    assert.equal(snapshot.documents[0]?.title, 'Checkout resilience design');
    assert.match(snapshot.documents[0]?.text ?? '', /409/);
  });

  it('can skip documents and the parent to keep a project scan cheap', async () => {
    const gateway = makeGateway();
    const snapshot = await loadSnapshot(gateway, 'DEMO-101', { includeDocuments: false, includeParent: false, maxComments: 0 });
    assert.equal(snapshot.documents.length, 0);
    assert.equal(snapshot.comments.length, 0);
    assert.equal(snapshot.parent?.descriptionText, '');
  });

  it('loads the previous verification result from the issue property', async () => {
    const snapshot = await loadSnapshot(makeGateway(), 'DEMO-101');
    assert.equal(snapshot.previousVerification?.score, 71);
  });

  it('surfaces a 404 as a Jira error', async () => {
    await assert.rejects(() => loadSnapshot(makeGateway(), 'DEMO-999'), /does not exist or you do not have permission/);
  });

  it('keeps attachments', async () => {
    const snapshot = await loadSnapshot(makeGateway(), 'DEMO-101');
    assert.equal(snapshot.attachments[0]?.filename, 'checkout-error.png');
  });
});

describe('textOf', () => {
  it('handles strings, ADF and null', () => {
    assert.equal(textOf('plain'), 'plain');
    assert.equal(textOf(null), '');
    assert.equal(textOf({ type: 'doc', version: 1, content: [p('hello')] }), 'hello');
  });

  it('exposes the property key used for the audit record', () => {
    assert.equal(VERIFICATION_PROPERTY, 'specforge-verification');
  });
});
