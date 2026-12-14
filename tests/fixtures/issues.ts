/**
 * Test fixtures: realistic Jira issues and the ADF shapes they arrive in.
 */

import type { AdfDoc, AdfNode } from '../../src/engine/adf';
import type { IssueSnapshot } from '../../src/engine/types';
import type { RawIssue } from '../../src/jira/types';

export function doc(...blocks: AdfNode[]): AdfDoc {
  return { type: 'doc', version: 1, content: blocks };
}

export function h2(text: string): AdfNode {
  return { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text }] };
}

export function p(text: string): AdfNode {
  return { type: 'paragraph', content: [{ type: 'text', text }] };
}

export function bullets(...items: string[]): AdfNode {
  return {
    type: 'bulletList',
    content: items.map((item) => ({
      type: 'listItem',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: item }] }],
    })),
  };
}

export function makeIssue(overrides: Partial<IssueSnapshot> = {}): IssueSnapshot {
  return {
    key: 'DEMO-101',
    summary: 'Checkout: fail the order instead of showing a 500 when a cart item is archived',
    descriptionText: '',
    issueType: 'Story',
    status: 'In Progress',
    statusCategory: 'indeterminate',
    projectKey: 'DEMO',
    labels: [],
    storyPoints: 3,
    originalEstimateSeconds: null,
    acceptanceFieldText: '',
    comments: [],
    links: [],
    subtasks: [],
    parent: null,
    documents: [],
    attachments: [],
    previousVerification: null,
    ...overrides,
  };
}

export const WEAK_DESCRIPTION = [
  '## Context',
  'Checkout sometimes shows an error when the cart has an archived product. Support gets about 10 tickets a week.',
  '',
  '## Acceptance criteria',
  '- User can complete checkout',
  '- Error message is shown appropriately',
].join('\n');

export const READY_DESCRIPTION = [
  '## Problem',
  'When a cart contains an archived product, checkout returns a 500 and the customer sees a blank screen. Support receives about 10 tickets a week and cannot tell the customer what to do.',
  '',
  '## Acceptance criteria',
  '- Given a cart with an archived product When the customer presses Pay Then the order is rejected with the message "One item is no longer available" and the cart keeps the other items',
  '- Given the archived item is the only item When checkout is attempted Then the cart shows an empty state and no payment is attempted',
  '- Given the checkout API returns 409 for an archived item Then the client retries once after refreshing the cart and logs the conflict with the cart id',
  '- Given a payment provider timeout of 30 seconds Then the order is marked pending and the customer sees a retry action',
  '- Given the customer is not authorized to pay for the cart Then the API returns 403 and the UI explains who can pay',
  '',
  '## Verification',
  'Integration test against the checkout API with a seeded archived product; UI test for the message and empty state. Run `npm test -- checkout` in CI.',
  '',
  '## Out of scope',
  '- Re-pricing the cart automatically',
  '- Email notification to the support team',
].join('\n');

export const WEAK_ISSUE: IssueSnapshot = makeIssue({
  descriptionText: WEAK_DESCRIPTION,
  comments: [
    {
      id: '1',
      author: 'Jira Bot',
      body: 'This issue is linked to the checkout epic.',
    },
  ],
});

export const READY_ISSUE: IssueSnapshot = makeIssue({
  descriptionText: READY_DESCRIPTION,
  links: [
    {
      key: 'DEMO-90',
      summary: 'Cart service: expose archived flag on cart items',
      relationship: 'is blocked by',
      status: 'Done',
      statusCategory: 'done',
      type: 'Story',
    },
  ],
  parent: { key: 'DEMO-10', summary: 'Checkout reliability', descriptionText: 'Reduce checkout failures to under 0.5% of sessions.' },
  documents: [
    {
      title: 'Checkout resilience design',
      url: 'https://example.atlassian.net/wiki/spaces/DEMO/pages/123456/Checkout+resilience',
      text: 'The checkout API must return 409 when a cart item is archived. Rate limit: 20 requests per second per customer.',
    },
  ],
});

export const BLOCKED_ISSUE: IssueSnapshot = makeIssue({
  descriptionText: READY_DESCRIPTION,
  storyPoints: null,
  links: [
    {
      key: 'DEMO-90',
      summary: 'Cart service: expose archived flag on cart items',
      relationship: 'is blocked by',
      status: 'In Progress',
      statusCategory: 'indeterminate',
      type: 'Story',
    },
  ],
});

export function rawIssueFrom(snapshot: IssueSnapshot, overrides: Partial<RawIssue> = {}): RawIssue {
  return {
    id: '10001',
    key: snapshot.key,
    fields: {
      summary: snapshot.summary,
      description: doc(...snapshot.descriptionText.split('\n').map((line) => p(line))),
      status: { name: snapshot.status, statusCategory: { key: snapshot.statusCategory } },
      issuetype: { name: snapshot.issueType, subtask: false },
      labels: snapshot.labels,
      project: { key: snapshot.projectKey },
      issuelinks: [],
      subtasks: [],
      comment: { comments: [] },
      attachment: [],
      timeoriginalestimate: snapshot.originalEstimateSeconds,
    },
    ...overrides,
  };
}
