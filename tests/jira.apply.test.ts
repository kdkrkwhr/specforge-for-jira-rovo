import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { adfToText, type AdfDoc, type AdfNode } from '../src/engine/adf';
import { analyzeIssue } from '../src/engine/analyze';
import { applySpec, buildVerificationComment, VERIFIED_LABEL } from '../src/jira/apply';
import { VERIFICATION_PROPERTY } from '../src/jira/snapshot';
import { JiraApiError, type RawIssue } from '../src/jira/types';
import { READY_ISSUE } from './fixtures/issues';
import { FakeGateway } from './fixtures/fakeGateway';

const NOW = '2026-12-14T09:00:00.000Z';

function heading(level: number, text: string): AdfNode {
  return { type: 'heading', attrs: { level }, content: [{ type: 'text', text }] };
}
function p(text: string): AdfNode {
  return { type: 'paragraph', content: [{ type: 'text', text }] };
}
function list(...items: string[]): AdfNode {
  return { type: 'bulletList', content: items.map((item) => ({ type: 'listItem', content: [p(item)] })) };
}
function doc(...content: AdfNode[]): AdfDoc {
  return { type: 'doc', version: 1, content };
}

const description = doc(
  heading(2, 'Problem'),
  p('Checkout returns 500 for archived products.'),
  heading(2, 'Acceptance criteria'),
  list('User can complete checkout', 'Error message is shown appropriately'),
  heading(2, 'Out of scope'),
  list('Re-pricing the cart'),
);

function rawIssue(overrides: Partial<RawIssue['fields']> = {}): RawIssue {
  return {
    id: '10001',
    key: 'DEMO-101',
    fields: {
      summary: READY_ISSUE.summary,
      description,
      status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
      issuetype: { name: 'Story', subtask: false },
      labels: ['checkout'],
      project: { key: 'DEMO' },
      issuelinks: [],
      subtasks: [],
      comment: { comments: [] },
      attachment: [],
      ...overrides,
    },
  };
}

function setup(options: { subtaskType?: { id: string; name: string } | null; failComment?: boolean } = {}) {
  const gateway = new FakeGateway({
    issues: { 'DEMO-101': rawIssue() },
    subtaskType: options.subtaskType === undefined ? { id: '10002', name: 'Sub-task' } : options.subtaskType,
    ...(options.failComment ? { fail: { addComment: new JiraApiError(403, 'You do not have permission to comment.') } } : {}),
  });
  const analysis = analyzeIssue(READY_ISSUE, { now: NOW });
  return { gateway, analysis };
}

describe('applySpec — acceptance criteria', () => {
  it('rewrites only the acceptance-criteria section and keeps the rest', async () => {
    const { gateway, analysis } = setup();
    const result = await applySpec(gateway, analysis, { updateAcceptanceCriteria: true }, { accountId: 'user-1' });

    assert.equal(gateway.updatedDescriptions.length, 1);
    const updated = gateway.updatedDescriptions[0]?.description as AdfDoc;
    const text = adfToText(updated);
    assert.match(text, /## Problem/);
    assert.match(text, /Checkout returns 500 for archived products\./);
    assert.match(text, /## Out of scope/);
    assert.match(text, /Re-pricing the cart/);
    assert.doesNotMatch(text, /Error message is shown appropriately/);
    assert.match(text, /archived product/);
    assert.ok(result.applied.includes('acceptance-criteria:replaced'));
    assert.equal(result.issueUrl, 'https://example.atlassian.net/browse/DEMO-101');
  });

  it('converts a plain-text description instead of dropping it', async () => {
    const { analysis } = setup();
    const gateway = new FakeGateway({
      issues: { 'DEMO-101': rawIssue({ description: '## Acceptance criteria\n- old criterion' }) },
      subtaskType: null,
    });
    const result = await applySpec(gateway, analysis, { updateAcceptanceCriteria: true });
    const text = adfToText(gateway.updatedDescriptions[0]?.description as AdfDoc);
    assert.match(text, /old criterion|User can complete checkout|archived product/);
    assert.ok(result.warnings.some((warning) => /plain text/.test(warning)));
  });

  it('does nothing to the description when the option is off', async () => {
    const { gateway, analysis } = setup();
    await applySpec(gateway, analysis, { updateAcceptanceCriteria: false, postComment: false });
    assert.equal(gateway.updatedDescriptions.length, 0);
  });
});

describe('applySpec — labels, sub-tasks and audit', () => {
  it('adds the verified label without dropping existing labels', async () => {
    const { gateway, analysis } = setup();
    const result = await applySpec(gateway, analysis, { addLabel: true, postComment: false, updateAcceptanceCriteria: false });
    assert.deepEqual(gateway.updatedLabels[0]?.labels, ['checkout', VERIFIED_LABEL]);
    assert.ok(result.applied.includes('label:added'));
  });

  it('does not add the label twice', async () => {
    const { analysis } = setup();
    const gateway = new FakeGateway({ issues: { 'DEMO-101': rawIssue({ labels: ['checkout', VERIFIED_LABEL] }) }, subtaskType: null });
    await applySpec(gateway, analysis, { addLabel: true, postComment: false, updateAcceptanceCriteria: false });
    assert.equal(gateway.updatedLabels.length, 0);
  });

  it('creates at most four sub-tasks with the verified label', async () => {
    const { gateway, analysis } = setup();
    const result = await applySpec(gateway, analysis, { createSubtasks: true, postComment: false, updateAcceptanceCriteria: false });
    assert.ok(gateway.createdSubtasks.length > 0);
    assert.ok(gateway.createdSubtasks.length <= 4);
    assert.equal(gateway.createdSubtasks[0]?.parentKey, 'DEMO-101');
    assert.deepEqual(gateway.createdSubtasks[0]?.labels, [VERIFIED_LABEL]);
    assert.equal(result.subtasksCreated.length, gateway.createdSubtasks.length);
  });

  it('writes sub-task descriptions as valid ADF with a list of criteria', async () => {
    const { gateway, analysis } = setup();
    await applySpec(gateway, analysis, { createSubtasks: true, postComment: false, updateAcceptanceCriteria: false });
    const implementation = gateway.createdSubtasks.find((subtask) => subtask.summary.startsWith('Implement:'));
    assert.ok(implementation);
    assert.match(implementation.description, /acceptance criteria/i);
    assert.match(implementation.description, /\n- #\d/);
    assert.ok(implementation.summary.length <= 255);
  });

  it('still applies the rest when the project has no sub-task issue type', async () => {
    const { gateway, analysis } = setup({ subtaskType: null });
    const result = await applySpec(gateway, analysis, {
      updateAcceptanceCriteria: true,
      createSubtasks: true,
      addLabel: true,
      postComment: true,
    });
    assert.equal(result.subtasksCreated.length, 0);
    assert.ok(result.warnings.some((warning) => /no sub-task issue type/i.test(warning)));
    assert.equal(gateway.updatedDescriptions.length, 1);
    assert.equal(gateway.comments.length, 1);
    assert.ok(result.applied.includes('acceptance-criteria:replaced'));
  });

  it('records the verification on the issue property', async () => {
    const { gateway, analysis } = setup();
    const result = await applySpec(gateway, analysis, { updateAcceptanceCriteria: true, postComment: false });
    const stored = gateway.properties[`DEMO-101:${VERIFICATION_PROPERTY}`] as Record<string, unknown>;
    assert.equal(stored['score'], analysis.report.score);
    assert.equal(stored['fingerprint'], result.fingerprint);
    assert.equal(stored['appliedBy'], 'SpecForge user');
    assert.ok(result.applied.includes('property:recorded'));
  });
});

describe('applySpec — comment and failure handling', () => {
  it('posts a comment that carries the score, the fingerprint and the criteria', async () => {
    const { gateway, analysis } = setup();
    const result = await applySpec(gateway, analysis, { updateAcceptanceCriteria: true, createSubtasks: true, addLabel: true });
    assert.equal(gateway.comments.length, 1);
    const text = adfToText(gateway.comments[0]?.body as AdfDoc);
    assert.match(text, /SpecForge verification/);
    assert.match(text, new RegExp(`Readiness ${analysis.report.score}\\/100`));
    assert.match(text, new RegExp(result.fingerprint));
    assert.match(text, /Acceptance criteria now in the description/);
    assert.match(text, /Implementation sub-tasks created/);
    assert.equal(result.commentId, '1001');
    assert.ok(result.applied.includes('comment:posted'));
  });

  it('reports a failed comment as a warning instead of failing the whole write', async () => {
    const { gateway, analysis } = setup({ failComment: true });
    const result = await applySpec(gateway, analysis, { updateAcceptanceCriteria: true, addLabel: true });
    assert.ok(result.warnings.some((warning) => /comment was not posted/.test(warning)));
    assert.ok(!result.applied.includes('comment:posted'));
    assert.equal(gateway.updatedDescriptions.length, 1);
  });

  it('builds a comment document with a proposed marker for generated criteria', () => {
    const { analysis } = setup();
    const comment = buildVerificationComment(
      analysis,
      { criteria: true, subtasks: [{ key: 'DEMO-201', summary: 'Implement step' }], label: true },
      'deadbeef',
      'https://example.atlassian.net/browse/DEMO-101',
    );
    const text = adfToText(comment);
    assert.match(text, /\(proposed\)/);
    assert.match(text, /DEMO-201/);
    assert.match(text, /deadbeef/);
  });
});
