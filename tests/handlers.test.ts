import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { AdfDoc, AdfNode } from '../src/engine/adf';
import { analyzeIssue } from '../src/engine/analyze';
import { createActions } from '../src/handlers/actions';
import { createPanelResolver } from '../src/handlers/panel';
import type { RawIssue } from '../src/jira/types';
import { JiraApiError } from '../src/jira/types';
import { WEAK_ISSUE, makeIssue } from './fixtures/issues';
import { FakeGateway } from './fixtures/fakeGateway';

const NOW = '2026-12-14T09:00:00.000Z';

function p(text: string): AdfNode {
  return { type: 'paragraph', content: [{ type: 'text', text }] };
}
function doc(...content: AdfNode[]): AdfDoc {
  return { type: 'doc', version: 1, content };
}

const rawIssue: RawIssue = {
  id: '10001',
  key: 'DEMO-101',
  fields: {
    summary: WEAK_ISSUE.summary,
    description: doc(
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Acceptance criteria' }] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [p('User can complete checkout')] }] },
    ),
    status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
    issuetype: { name: 'Story', subtask: false },
    labels: [],
    project: { key: 'DEMO' },
    issuelinks: [],
    subtasks: [],
    comment: { comments: [] },
    attachment: [],
  },
};

function makeGateway(overrides: ConstructorParameters<typeof FakeGateway>[0] = {}): FakeGateway {
  return new FakeGateway({ issues: { 'DEMO-101': rawIssue }, subtaskType: { id: '10002', name: 'Sub-task' }, ...overrides });
}

interface ResolverDefinitions {
  (
    request: { call: { functionKey: string; payload?: unknown }; context?: Record<string, unknown> },
    backendRuntimePayload?: Record<string, unknown>,
  ): Promise<any>;
}

describe('panel resolver', () => {
  it('answers an analyze request for the issue it is rendered on', async () => {
    const defs = createPanelResolver(makeGateway()) as unknown as ResolverDefinitions;
    const response = await defs(
      { call: { functionKey: 'analyze' }, context: { extension: { issue: { key: 'DEMO-101' } } } },
      { principal: { accountId: 'user-1' } },
    );
    assert.equal(response.ok, true);
    assert.equal(response.data.issue.key, 'DEMO-101');
    assert.equal(typeof response.data.report.score, 'number');
    assert.ok(Array.isArray(response.data.report.findings));
    assert.equal(response.data.issueUrl, 'https://example.atlassian.net/browse/DEMO-101');
  });

  it('applies the spec through the resolver and returns the refreshed panel', async () => {
    const gateway = makeGateway();
    const defs = createPanelResolver(gateway) as unknown as ResolverDefinitions;
    const response = await defs(
      {
        call: { functionKey: 'apply', payload: { options: { updateAcceptanceCriteria: true, createSubtasks: true, addLabel: true } } },
        context: { extension: { issue: { key: 'DEMO-101' } } },
      },
      { principal: { accountId: 'user-1' } },
    );
    assert.equal(response.ok, true);
    assert.ok(response.data.result.applied.length > 0);
    assert.equal(gateway.updatedDescriptions.length, 1);
    assert.ok(response.data.panel.report.generatedAt);
  });

  it('re-throws the Forge consent error so the user is asked to allow access', async () => {
    const consentError = Object.assign(new Error('Authentication required'), {
      name: 'NEEDS_AUTHENTICATION_ERR',
      status: 401,
      serviceKey: 'atlassian-token-service-key',
    });
    const defs = createPanelResolver(makeGateway({ authRequired: consentError })) as unknown as ResolverDefinitions;
    await assert.rejects(
      () =>
        defs(
          { call: { functionKey: 'analyze' }, context: { extension: { issue: { key: 'DEMO-101' } } } },
          { principal: { accountId: 'user-1' } },
        ),
      (error: { name?: string }) => error.name === 'NEEDS_AUTHENTICATION_ERR',
    );
  });

  it('reports a permission failure as a readable message', async () => {
    const gateway = makeGateway({ fail: { permission: new JiraApiError(403, 'You do not have permission to see this issue.') } });
    const defs = createPanelResolver(gateway) as unknown as ResolverDefinitions;
    const response = await defs(
      { call: { functionKey: 'analyze' }, context: { extension: { issue: { key: 'DEMO-101' } } } },
      { principal: { accountId: 'user-1' } },
    );
    assert.equal(response.ok, false);
    assert.match(response.error, /permission/i);
  });

  it('refuses to guess the issue when the context has none', async () => {
    const defs = createPanelResolver(makeGateway()) as unknown as ResolverDefinitions;
    const response = await defs({ call: { functionKey: 'analyze' }, context: {} });
    assert.equal(response.ok, false);
    assert.match(response.error, /which issue/i);
  });
});

describe('Rovo actions', () => {
  it('analyzes an issue and returns a message the agent can quote', async () => {
    const actions = createActions(makeGateway());
    const result = (await actions.analyzeIssueAction({ inputs: { issueKey: 'DEMO-101' } })) as Record<string, any>;
    assert.equal(result.ok, true);
    assert.match(result.message, /DEMO-101 scored \d+\/100/);
    assert.ok(Array.isArray(result.report.findings));
    assert.ok(Array.isArray(result.spec.acceptanceCriteria));
  });

  it('falls back to the issue in the Rovo context when no input is given', async () => {
    const actions = createActions(makeGateway());
    const result = (await actions.analyzeIssueAction({ context: { jira: { issueKey: 'DEMO-101' } } })) as Record<string, any>;
    assert.equal(result.ok, true);
  });

  it('asks for an issue key instead of scanning everything', async () => {
    const actions = createActions(makeGateway());
    const result = (await actions.analyzeIssueAction({ inputs: {} })) as Record<string, any>;
    assert.equal(result.ok, false);
    assert.match(result.error, /which issue/i);
  });

  it('returns a readable error for an unknown issue', async () => {
    const actions = createActions(makeGateway());
    const result = (await actions.analyzeIssueAction({ inputs: { issueKey: 'DEMO-999' } })) as Record<string, any>;
    assert.equal(result.ok, false);
    assert.match(result.error, /could not find/i);
  });

  it('rejects an invalid issue key', async () => {
    const actions = createActions(makeGateway());
    const result = (await actions.analyzeIssueAction({ inputs: { issueKey: 'not a key' } })) as Record<string, any>;
    assert.equal(result.ok, false);
    assert.match(result.error, /not a Jira issue key/i);
  });

  it('refuses to write without explicit confirmation', async () => {
    const gateway = makeGateway();
    const actions = createActions(gateway);
    const result = (await actions.applySpecAction({ inputs: { issueKey: 'DEMO-101', updateAcceptanceCriteria: true } })) as Record<string, any>;
    assert.equal(result.ok, false);
    assert.match(result.error, /confirm: true/);
    assert.equal(gateway.updatedDescriptions.length, 0);
  });

  it('writes when confirmation is given', async () => {
    const gateway = makeGateway();
    const actions = createActions(gateway);
    const result = (await actions.applySpecAction({
      inputs: { issueKey: 'DEMO-101', confirm: true, updateAcceptanceCriteria: true, createSubtasks: true },
      context: { accountId: 'user-1' },
    })) as Record<string, any>;
    assert.equal(result.ok, true);
    assert.equal(gateway.updatedDescriptions.length, 1);
    assert.ok(gateway.createdSubtasks.length > 0);
    assert.match(result.message, /DEMO-101: wrote/);
  });

  it('scans a project read-only and caps the limit', async () => {
    const gateway = makeGateway({
      issues: {
        'DEMO-101': rawIssue,
        'DEMO-102': { ...rawIssue, key: 'DEMO-102' },
      },
    });
    const actions = createActions(gateway);
    const result = (await actions.scanProjectAction({ inputs: { projectKey: 'DEMO', limit: 1 } })) as Record<string, any>;
    assert.equal(result.ok, true);
    assert.equal(result.scanned, 1);
    assert.equal(gateway.searchCalls[0]?.limit, 1);
    assert.match(gateway.searchCalls[0]?.jql ?? '', /project = "DEMO"/);
    assert.match(result.message, /Scanned 1 open issue/);
  });

  it('clamps a huge scan request to the maximum', async () => {
    const gateway = makeGateway();
    const actions = createActions(gateway);
    await actions.scanProjectAction({ inputs: { projectKey: 'DEMO', limit: 500 } });
    assert.equal(gateway.searchCalls[0]?.limit, 25);
  });

  it('rejects an injection-shaped project key', async () => {
    const actions = createActions(makeGateway());
    const result = (await actions.scanProjectAction({ inputs: { projectKey: 'DEMO" OR 1=1' } })) as Record<string, any>;
    assert.equal(result.ok, false);
    assert.match(result.error, /not a Jira project key/i);
  });

  it('reports missing input for a scan', async () => {
    const actions = createActions(makeGateway());
    const result = (await actions.scanProjectAction({ inputs: {} })) as Record<string, any>;
    assert.equal(result.ok, false);
    assert.match(result.error, /project key/i);
  });
});

describe('panel payload shape', () => {
  it('contains no raw ADF or comment bodies', async () => {
    const defs = createPanelResolver(makeGateway()) as unknown as ResolverDefinitions;
    const response = await defs(
      { call: { functionKey: 'analyze' }, context: { extension: { issue: { key: 'DEMO-101' } } } },
      { principal: { accountId: 'user-1' } },
    );
    const serialised = JSON.stringify(response.data);
    assert.doesNotMatch(serialised, /"type":"doc"/);
    assert.ok(serialised.length < 60000);
  });

  it('exposes the previous verification when one exists', () => {
    const analysis = analyzeIssue(makeIssue({ previousVerification: { score: 60, band: 'needs-work', verifiedAt: NOW } }), { now: NOW });
    assert.equal(analysis.snapshot.previousVerification?.score, 60);
  });
});
