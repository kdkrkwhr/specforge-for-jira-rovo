import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { analyzeIssue, buildContext, proposeCriteria, scoreOf, severitiesOf } from '../src/engine/analyze';
import { buildSpec } from '../src/engine/spec';
import type { CheckOutcome } from '../src/engine/types';
import { BLOCKED_ISSUE, READY_ISSUE, WEAK_ISSUE, makeIssue } from './fixtures/issues';

const NOW = '2026-12-14T09:00:00.000Z';

function analyze(issue = WEAK_ISSUE) {
  return analyzeIssue(issue, { now: NOW });
}

describe('analyzeIssue — scoring and bands', () => {
  it('scores a complete issue as ready with no blocking findings', () => {
    const { report, checks } = analyzeIssue(READY_ISSUE, { now: NOW });
    assert.equal(report.findings.filter((finding) => finding.severity === 'error').length, 0);
    assert.equal(report.verdict, 'PASS');
    assert.ok(report.score >= 85, `expected ready score, got ${report.score}`);
    assert.equal(report.band, 'ready');
    assert.equal(report.generatedAt, NOW);
    assert.ok(checks.length >= 12);
  });

  it('blocks an issue whose acceptance criteria are not measurable', () => {
    const { report } = analyze(WEAK_ISSUE);
    const ids = report.findings.filter((finding) => finding.severity === 'error').map((finding) => finding.id);
    assert.ok(ids.includes('ac-testability'), `findings: ${ids.join(', ')}`);
    assert.equal(report.verdict, 'BLOCKED');
    assert.ok(report.score <= 89);
  });

  it('blocks an issue that is blocked by an open dependency', () => {
    const { report } = analyzeIssue(BLOCKED_ISSUE, { now: NOW });
    const blocking = report.findings.find((finding) => finding.id === 'blocked-dependencies');
    assert.equal(blocking?.severity, 'error');
    assert.match(blocking?.summary ?? '', /DEMO-90/);
  });

  it('does not treat an issue that blocks another as blocked itself', () => {
    const issue = makeIssue({
      descriptionText: READY_ISSUE.descriptionText,
      links: [
        {
          key: 'DEMO-500',
          summary: 'Reporting: dashboard needs the checkout event',
          relationship: 'blocks',
          status: 'In Progress',
          statusCategory: 'indeterminate',
          type: 'Story',
        },
      ],
    });
    const { report } = analyzeIssue(issue, { now: NOW });
    assert.equal(report.findings.find((finding) => finding.id === 'blocked-dependencies'), undefined);
  });

  it('passes an issue that only has warnings, with a score below 100', () => {
    const thin = makeIssue({
      descriptionText: [
        '## Acceptance criteria',
        '- Given a cart with an archived product When the customer pays Then the order is rejected with a 409 and a message',
        '- Given the checkout API times out Then the order is marked pending and the customer sees a retry action',
      ].join('\n'),
    });
    const { report } = analyzeIssue(thin, { now: NOW });
    assert.equal(report.verdict, 'PASS');
    assert.ok(report.score < 100);
  });

  it('is deterministic for the same issue and clock', () => {
    const first = analyzeIssue(WEAK_ISSUE, { now: NOW });
    const second = analyzeIssue(WEAK_ISSUE, { now: NOW });
    assert.equal(JSON.stringify(first), JSON.stringify(second));
  });
});

describe('analyzeIssue — individual checks', () => {
  it('fails an issue with no description', () => {
    const { report } = analyzeIssue(makeIssue({ descriptionText: '' }), { now: NOW });
    assert.ok(report.findings.some((finding) => finding.id === 'description-present'));
  });

  it('fails an issue with no acceptance criteria section', () => {
    const { report } = analyzeIssue(
      makeIssue({ descriptionText: 'Checkout fails when a product is archived. It should work better for customers.' }),
      { now: NOW },
    );
    assert.ok(report.findings.some((finding) => finding.id === 'acceptance-criteria'));
  });

  it('reads acceptance criteria from a dedicated field when the description has none', () => {
    const { spec } = analyzeIssue(
      makeIssue({
        descriptionText: 'Checkout fails for archived products and support needs a clear error.',
        acceptanceFieldText: '- The order is rejected with 409 and the message is shown\n- The cart keeps the other items',
      }),
      { now: NOW },
    );
    const fromIssue = spec.acceptanceCriteria.filter((criterion) => criterion.source === 'issue');
    assert.equal(fromIssue.length, 2);
    assert.match(fromIssue[0]?.text ?? '', /409/);
  });

  it('flags vague wording and escalates when there are several hits', () => {
    const vague = makeIssue({
      descriptionText: [
        '## Acceptance criteria',
        '- Checkout should be fast and user-friendly',
        '- Errors are handled properly and appropriately',
        '- The experience is intuitive, simple and seamless',
        '- Various edge cases are handled gracefully',
      ].join('\n'),
    });
    const { report } = analyzeIssue(vague, { now: NOW });
    const ambiguity = report.findings.find((finding) => finding.id === 'ambiguity');
    assert.equal(ambiguity?.severity, 'error');
    assert.ok((ambiguity?.evidence.length ?? 0) > 0);
  });

  it('flags unresolved TODO markers as blocking', () => {
    const { report } = analyzeIssue(
      makeIssue({ descriptionText: '## Acceptance criteria\n- TODO decide what happens on timeout\n- The order is rejected with 409' }),
      { now: NOW },
    );
    assert.equal(report.findings.find((finding) => finding.id === 'placeholders')?.severity, 'error');
  });

  it('warns when nothing links the issue to its context', () => {
    const { report } = analyzeIssue(makeIssue({ descriptionText: READY_ISSUE.descriptionText }), { now: NOW });
    assert.equal(report.findings.find((finding) => finding.id === 'context-grounding')?.severity, 'warning');
  });

  it('warns when a linked document raises a topic the issue ignores', () => {
    const { report } = analyzeIssue(
      makeIssue({
        descriptionText: '## Acceptance criteria\n- The order is rejected with 409 and the message is shown',
        documents: [
          {
            title: 'Checkout resilience design',
            url: 'https://example.atlassian.net/wiki/spaces/DEMO/pages/1',
            text: 'Rate limit: 20 requests per second per customer. Authentication uses the customer token.',
          },
        ],
      }),
      { now: NOW },
    );
    const coverage = report.findings.find((finding) => finding.id === 'context-coverage');
    assert.equal(coverage?.severity, 'warning');
    assert.match(coverage?.evidence.join(' ') ?? '', /rate limiting|authentication/i);
  });

  it('warns about a missing estimate', () => {
    const { report } = analyzeIssue(makeIssue({ descriptionText: READY_ISSUE.descriptionText, storyPoints: null }), { now: NOW });
    assert.equal(report.findings.find((finding) => finding.id === 'estimate')?.severity, 'warning');
  });

  it('reports duplicate criteria', () => {
    const { report } = analyzeIssue(
      makeIssue({
        descriptionText: [
          '## Acceptance criteria',
          '- The order is rejected with 409',
          '- The order is rejected with 409',
          '- Given a timeout Then the order is marked pending',
        ].join('\n'),
      }),
      { now: NOW },
    );
    assert.equal(report.findings.find((finding) => finding.id === 'ac-duplicates')?.severity, 'warning');
  });

  it('understands Korean acceptance criteria', () => {
    const { report, spec } = analyzeIssue(
      makeIssue({
        descriptionText: [
          '## 수용 기준',
          '- 장바구니에 단종 상품이 있으면 결제 시 409를 반환하고 "구매할 수 없는 상품" 메시지를 표시한다',
          '- 결제 API가 30초 안에 응답하지 않으면 주문을 pending 으로 저장하고 재시도 버튼을 노출한다',
          '- 권한이 없는 사용자가 결제를 시도하면 403을 반환한다',
        ].join('\n'),
      }),
      { now: NOW },
    );
    assert.ok(spec.acceptanceCriteria.length >= 3);
    assert.equal(report.findings.find((finding) => finding.id === 'ac-edge-cases'), undefined);
  });
});

describe('proposeCriteria and spec synthesis', () => {
  it('proposes edge cases for an API issue with none', () => {
    const issue = makeIssue({
      summary: 'Checkout API: return a typed error for archived products',
      issueType: 'Story',
      descriptionText: '## Acceptance criteria\n- The endpoint returns 409 when the product is archived',
    });
    const ctx = buildContext(issue);
    const proposals = proposeCriteria(ctx, 4);
    assert.equal(ctx.bucket, 'api');
    assert.ok(proposals.length > 0);
    assert.ok(proposals.length <= 4);
    assert.match(proposals.join(' '), /400|403|idempotency|503/);
  });

  it('does not propose criteria the issue already covers', () => {
    const issue = makeIssue({
      summary: 'Checkout API: return a typed error for archived products',
      descriptionText: [
        '## Acceptance criteria',
        '- Given a missing body When the endpoint is called Then it returns 400 and writes nothing',
        '- Given a caller without permission When the endpoint is called Then it returns 403',
      ].join('\n'),
    });
    const ctx = buildContext(issue);
    assert.doesNotMatch(proposeCriteria(ctx, 4).join(' '), /returns 400 with a field-level error/);
  });

  it('produces a spec whose generated criteria are marked as proposals', () => {
    const result = analyzeIssue(WEAK_ISSUE, { now: NOW });
    const generated = result.spec.acceptanceCriteria.filter((criterion) => criterion.source === 'generated');
    assert.ok(generated.length > 0);
    assert.match(result.spec.assumptions.join(' '), /starting point/i);
    assert.ok(result.spec.subtasks.length > 0);
    assert.ok(result.spec.subtasks.length <= 4);
    assert.ok(result.spec.subtasks.every((subtask) => subtask.summary.length <= 255));
  });

  it('opens questions from vague wording instead of silently fixing it', () => {
    const result = analyzeIssue(WEAK_ISSUE, { now: NOW });
    assert.match(result.spec.openQuestions.join(' '), /appropriately|what does/i);
    assert.ok(result.spec.openQuestions.length <= 5);
  });

  it('keeps out-of-scope from the description when stated', () => {
    const result = analyzeIssue(READY_ISSUE, { now: NOW });
    assert.match(result.spec.outOfScope.join(' '), /re-pricing/i);
  });
});

describe('score arithmetic', () => {
  it('deducts for errors and warnings and caps blocked issues', () => {
    assert.deepEqual(scoreOf([]), { score: 100, band: 'ready', verdict: 'PASS' });
    const warn: CheckOutcome = { id: 'x', title: 'x', area: 'description', status: 'warn', summary: '', details: [] };
    const fail: CheckOutcome = { ...warn, status: 'fail' };
    assert.equal(scoreOf([warn, warn]).score, 92);
    assert.equal(scoreOf([fail]).score, 88);
    assert.equal(scoreOf(new Array(8).fill(fail)).score, 4);
    assert.deepEqual(
      severitiesOf([warn, fail, { ...warn, status: 'pass' }, { ...warn, status: 'info' }]),
      { errors: 1, warnings: 1, infos: 1, passed: 1 },
    );
  });

  it('builds a spec from an already-analysed context', () => {
    const ctx = buildContext(READY_ISSUE);
    const spec = buildSpec(ctx, [], {});
    assert.match(spec.objective, /Checkout/);
    assert.ok(spec.testPlan.length > 0);
    assert.match(spec.contextSummary.join(' '), /DEMO-10/);
  });
});
