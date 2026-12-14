/**
 * The verification engine: turns an `IssueSnapshot` into a scored report.
 *
 * Every check is a pure function of the snapshot. There is no model call and no
 * randomness, so the same issue always yields the same score and the same
 * evidence — a requirement review that a team can argue with.
 */

import {
  ACCEPTANCE_CRITERIA_TITLES,
  OUT_OF_SCOPE_TITLES,
  bucketFor,
  coversEdgeCase,
  findAmbiguities,
  isCovered,
  isMeasurable,
  mentionsTestApproach,
  topicsIn,
  type AmbiguityHit,
} from './lexicon';
import { countWords, extractListItems, findSection, truncate, type SectionInfo } from './text';
import { buildSpec } from './spec';
import type {
  AcceptanceCriterion,
  AnalysisResult,
  CheckOutcome,
  Finding,
  IssueSnapshot,
  ReadinessBand,
  Report,
} from './types';

export const ENGINE_VERSION = '1.0.0';

const PLACEHOLDER_PATTERN = /\bTODO\b|\bTBD\b|\bTBC\b|\?\?\?|\{\{[^}\n]{1,60}\}\}|<[A-Z][A-Z0-9_ \-]{2,40}>|\[INSERT[^\]\n]*\]/;

export interface AnalyzeOptions {
  /** Injected clock so tests are deterministic. */
  now?: string;
  /** How many proposed criteria may be generated. Defaults to 4. */
  maxGeneratedCriteria?: number;
}

export interface AnalysisContext {
  issue: IssueSnapshot;
  text: string;
  acSection: SectionInfo | null;
  ac: AcceptanceCriterion[];
  acText: string;
  ambiguities: AmbiguityHit[];
  bucket: ReturnType<typeof bucketFor>;
  combinedText: string;
}

export function buildContext(issue: IssueSnapshot): AnalysisContext {
  const text = issue.descriptionText ?? '';
  const acSection = findSection(text, ACCEPTANCE_CRITERIA_TITLES);
  const fieldItems = (issue.acceptanceFieldText ?? '')
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[-*+•]|\d+[.)])\s*/, '').trim())
    .filter(Boolean);

  const issueItems = acSection ? extractListItems(acSection.body) : [];
  const ac: AcceptanceCriterion[] = [
    ...issueItems.map((item) => ({
      text: item,
      source: 'issue' as const,
      measurable: isMeasurable(item),
      coversEdgeCase: coversEdgeCase(item),
      quote: item,
    })),
    ...fieldItems.map((item) => ({
      text: item,
      source: 'field' as const,
      measurable: isMeasurable(item),
      coversEdgeCase: coversEdgeCase(item),
      quote: item,
    })),
  ];

  const acText = ac.map((item) => item.text).join('\n');
  const combinedText = [text, issue.acceptanceFieldText ?? '', ...issue.comments.map((comment) => comment.body)].join('\n');
  return {
    issue,
    text,
    acSection,
    ac,
    acText,
    ambiguities: findAmbiguities(text, acText),
    bucket: bucketFor(issue.issueType, issue.summary, text),
    combinedText,
  };
}

/* -------------------------------------------------------------------------- */
/* Checks                                                                     */
/* -------------------------------------------------------------------------- */

function outcome(
  id: string,
  title: string,
  area: Finding['area'],
  status: CheckOutcome['status'],
  summary: string,
  details: string[] = [],
  suggestion?: string,
  metrics?: Record<string, number>,
): CheckOutcome {
  return { id, title, area, status, summary, details, ...(suggestion ? { suggestion } : {}), ...(metrics ? { metrics } : {}) };
}

function checkDescription(ctx: AnalysisContext): CheckOutcome {
  const words = countWords(ctx.text);
  if (words === 0) {
    return outcome(
      'description-present',
      'Description',
      'description',
      'fail',
      'The issue has no description at all.',
      [],
      'Paste the request, the reported behaviour and the outcome you expect. Everything else depends on it.',
      { words },
    );
  }
  if (words < 25) {
    return outcome(
      'description-present',
      'Description',
      'description',
      'fail',
      `The description is ${words} words long, too short to build from.`,
      [truncate(ctx.text, 180)],
      'Add the current behaviour, the expected behaviour and the affected surface.',
      { words },
    );
  }
  if (words < 80) {
    return outcome(
      'description-present',
      'Description',
      'description',
      'warn',
      `The description is only ${words} words; context is probably missing.`,
      [],
      'Add the problem statement and the user-visible outcome.',
      { words },
    );
  }
  return outcome('description-present', 'Description', 'description', 'pass', `Description has ${words} words.`, [], undefined, { words });
}

function checkAcceptanceCriteria(ctx: AnalysisContext): CheckOutcome {
  const count = ctx.ac.length;
  const source = ctx.acSection ? 'the description' : ctx.issue.acceptanceFieldText ? 'the acceptance criteria field' : null;
  if (count === 0) {
    return outcome(
      'acceptance-criteria',
      'Acceptance criteria',
      'acceptance-criteria',
      'fail',
      'No acceptance criteria found.',
      [],
      'Add an "Acceptance Criteria" section with at least two checkable outcomes, or use the site\'s acceptance criteria field.',
      { criteria: 0 },
    );
  }
  if (count === 1) {
    return outcome(
      'acceptance-criteria',
      'Acceptance criteria',
      'acceptance-criteria',
      'warn',
      `Only one criterion found in ${source ?? 'the issue'}.`,
      [truncate(ctx.ac[0]?.text ?? '', 160)],
      'Add the success path and at least one failure or boundary path.',
      { criteria: 1 },
    );
  }
  if (count > 12) {
    return outcome(
      'acceptance-criteria',
      'Acceptance criteria',
      'acceptance-criteria',
      'warn',
      `${count} criteria found; this is too large for one issue.`,
      [],
      'Split the issue, or move the non-essential criteria into a follow-up.',
      { criteria: count },
    );
  }
  return outcome(
    'acceptance-criteria',
    'Acceptance criteria',
    'acceptance-criteria',
    'pass',
    `${count} acceptance criteria found in ${source ?? 'the issue'}.`,
    [],
    undefined,
    { criteria: count },
  );
}

function checkTestability(ctx: AnalysisContext): CheckOutcome {
  if (ctx.ac.length === 0) {
    return outcome('ac-testability', 'Testable criteria', 'acceptance-criteria', 'pass', 'No criteria to test yet.', []);
  }
  const weak = ctx.ac.filter((item) => !item.measurable);
  const ratio = weak.length / ctx.ac.length;
  const evidence = weak.slice(0, 3).map((item) => truncate(item.text, 140));
  if (ratio >= 0.5) {
    return outcome(
      'ac-testability',
      'Testable criteria',
      'acceptance-criteria',
      'fail',
      `${weak.length} of ${ctx.ac.length} criteria describe an intention, not an observable outcome.`,
      evidence,
      'Rewrite each one as a state you can see or a number you can assert.',
      { weak: weak.length, total: ctx.ac.length },
    );
  }
  if (weak.length > 0) {
    return outcome(
      'ac-testability',
      'Testable criteria',
      'acceptance-criteria',
      'warn',
      `${weak.length} of ${ctx.ac.length} criteria are not measurable.`,
      evidence,
      'Add the threshold or the screen state that proves each one.',
      { weak: weak.length, total: ctx.ac.length },
    );
  }
  return outcome('ac-testability', 'Testable criteria', 'acceptance-criteria', 'pass', 'Every criterion names an observable outcome.', []);
}

function checkEdgeCases(ctx: AnalysisContext): CheckOutcome {
  if (ctx.ac.length === 0) {
    return outcome('ac-edge-cases', 'Failure and edge cases', 'acceptance-criteria', 'pass', 'No criteria to inspect yet.', []);
  }
  const covered = ctx.ac.filter((item) => item.coversEdgeCase);
  if (covered.length === 0) {
    return outcome(
      'ac-edge-cases',
      'Failure and edge cases',
      'acceptance-criteria',
      'fail',
      'No criterion covers a failure, boundary or empty case.',
      [],
      'Add at least one: invalid input, empty result, missing permission, timeout or the maximum allowed value.',
      { covered: 0 },
    );
  }
  return outcome(
    'ac-edge-cases',
    'Failure and edge cases',
    'acceptance-criteria',
    'pass',
    `${covered.length} criterion(s) cover a failure or boundary case.`,
    covered.slice(0, 3).map((item) => truncate(item.text, 140)),
    undefined,
    { covered: covered.length },
  );
}

function checkDuplicates(ctx: AnalysisContext): CheckOutcome {
  const seen = new Map<string, number>();
  const duplicates: string[] = [];
  for (const item of ctx.ac) {
    const key = item.text.toLowerCase().replace(/[^a-z0-9\uAC00-\uD7A3]+/g, ' ').trim();
    if (!key) continue;
    if (seen.has(key)) {
      duplicates.push(truncate(item.text, 120));
    } else {
      seen.set(key, 1);
    }
  }
  if (duplicates.length === 0) {
    return outcome('ac-duplicates', 'Duplicate criteria', 'acceptance-criteria', 'pass', 'No duplicate criteria.', []);
  }
  return outcome(
    'ac-duplicates',
    'Duplicate criteria',
    'acceptance-criteria',
    'warn',
    `${duplicates.length} criterion(s) repeat another one.`,
    duplicates,
    'Merge them; duplicates hide which outcome is authoritative.',
    { duplicates: duplicates.length },
  );
}

function checkAmbiguity(ctx: AnalysisContext): CheckOutcome {
  const hits = ctx.ambiguities;
  if (hits.length === 0) {
    return outcome('ambiguity', 'Vague wording', 'description', 'pass', 'No vague wording detected.', []);
  }
  const evidence = hits.slice(0, 5).map((hit) => `"${hit.term}" — ${truncate(hit.sentence, 130)}`);
  const blocking = hits.length >= 4 || hits.some((hit) => hit.weight >= 3);
  const advice = hits[0]?.advice ?? 'Replace the vague term with a measurable outcome.';
  return outcome(
    'ambiguity',
    'Vague wording',
    'description',
    blocking ? 'fail' : 'warn',
    `${hits.length} vague expression(s) leave a decision to the implementer.`,
    evidence,
    advice,
    { hits: hits.length, blocking: blocking ? 1 : 0 },
  );
}

function checkPlaceholders(ctx: AnalysisContext): CheckOutcome {
  const hits: string[] = [];
  for (const line of ctx.text.split('\n')) {
    const match = PLACEHOLDER_PATTERN.exec(line);
    if (match) hits.push(`"${match[0]}" — ${truncate(line.trim(), 120)}`);
  }
  if (hits.length === 0) {
    return outcome('placeholders', 'Unresolved markers', 'description', 'pass', 'No TODO or placeholder markers.', []);
  }
  return outcome(
    'placeholders',
    'Unresolved markers',
    'description',
    'fail',
    `${hits.length} unresolved marker(s) will be copied into the implementation.`,
    hits.slice(0, 4),
    'Resolve each marker or turn it into an open question with an owner.',
    { markers: hits.length },
  );
}

function checkSummary(ctx: AnalysisContext): CheckOutcome {
  const summary = ctx.issue.summary.trim();
  const generic = /^(?:bug|fix|update|change|improve|작업|수정|버그|개선|기타)$/i.test(summary);
  if (summary.length < 12 || generic) {
    return outcome(
      'summary-quality',
      'Summary',
      'summary',
      'warn',
      `The summary is too generic to find or triage: "${truncate(summary, 60)}".`,
      [],
      'Name the surface and the change, for example "Order export: fail the job instead of truncating long addresses".',
    );
  }
  return outcome('summary-quality', 'Summary', 'summary', 'pass', 'Summary names a concrete change.', []);
}

function checkContext(ctx: AnalysisContext): CheckOutcome {
  const { issue } = ctx;
  const substantiveComments = issue.comments.filter((comment) => comment.body.trim().length >= 40);
  const hasParentWithBody = Boolean(issue.parent?.descriptionText?.trim());
  const signals: string[] = [];
  if (issue.links.length > 0) signals.push(`${issue.links.length} linked issue(s)`);
  if (hasParentWithBody) signals.push(`parent ${issue.parent?.key}`);
  if (issue.documents.length > 0) signals.push(`${issue.documents.length} linked document(s)`);
  if (substantiveComments.length > 0) signals.push(`${substantiveComments.length} comment(s)`);

  if (signals.length === 0) {
    return outcome(
      'context-grounding',
      'Linked context',
      'context',
      'warn',
      'Nothing in Jira ties this issue to related work, a design document or a discussion.',
      issue.attachments.length > 0 ? [`${issue.attachments.length} attachment(s) are the only context.`] : [],
      'Link the epic, the design page, or the issue this depends on. Unlinked requirements are re-decided in every review.',
      { signals: 0 },
    );
  }
  return outcome('context-grounding', 'Linked context', 'context', 'pass', `Context found: ${signals.join(', ')}.`, [], undefined, {
    signals: signals.length,
  });
}

function checkDependencies(ctx: AnalysisContext): CheckOutcome {
  // Only links where *this* issue is the blocked side count; "blocks" the other way is our own work.
  const blockers = ctx.issue.links.filter(
    (link) => /blocked by|차단됨|에 의해 차단/i.test(link.relationship) && link.statusCategory !== 'done',
  );
  if (blockers.length === 0) {
    return outcome('blocked-dependencies', 'Dependencies', 'dependencies', 'pass', 'No open blocking dependency.', [], undefined, { blockers: 0 });
  }
  return outcome(
    'blocked-dependencies',
    'Dependencies',
    'dependencies',
    'fail',
    `Blocked by ${blockers.length} open issue(s): ${blockers.map((link) => `${link.key} (${link.status})`).join(', ')}.`,
    blockers.map((link) => `${link.key} — ${truncate(link.summary, 100)} [${link.status}]`),
    'Finish or unlink the blocker before an agent starts; otherwise the implementation is written against a moving contract.',
    { blockers: blockers.length },
  );
}

function checkContextCoverage(ctx: AnalysisContext): CheckOutcome {
  if (ctx.issue.documents.length === 0) {
    return outcome('context-coverage', 'Document coverage', 'context', 'pass', 'No linked document to compare against.', []);
  }
  const issueText = [ctx.text, ctx.acText, ...ctx.issue.comments.map((comment) => comment.body), ctx.issue.parent?.descriptionText ?? ''].join('\n');
  const gaps: { label: string; doc: string; question: string }[] = [];
  for (const document of ctx.issue.documents) {
    for (const topic of topicsIn(document.text)) {
      if (!isCovered(topic, issueText)) {
        gaps.push({ label: topic.label, doc: document.title, question: topic.question });
      } else if (!isCovered(topic, ctx.text)) {
        gaps.push({ label: topic.label, doc: document.title, question: topic.question });
      }
    }
  }
  const unique = gaps.filter((gap, index) => gaps.findIndex((other) => other.label === gap.label) === index).slice(0, 4);
  if (unique.length === 0) {
    return outcome('context-coverage', 'Document coverage', 'context', 'pass', 'The linked documents raise no topic the issue ignores.', []);
  }
  return outcome(
    'context-coverage',
    'Document coverage',
    'context',
    'warn',
    `${unique.length} topic(s) in the linked documents are not covered by the issue.`,
    unique.map((gap) => `${gap.label} — raised in "${truncate(gap.doc, 60)}"`),
    `${unique[0]?.question ?? 'Decide whether the topic is in scope.'} Add a criterion or an explicit out-of-scope line.`,
    { gaps: unique.length },
  );
}

function checkEstimate(ctx: AnalysisContext): CheckOutcome {
  const { storyPoints, originalEstimateSeconds } = ctx.issue;
  if (storyPoints === null || storyPoints === undefined) {
    if (!originalEstimateSeconds) {
      return outcome(
        'estimate',
        'Estimate',
        'planning',
        'warn',
        'No story point or time estimate is set.',
        [],
        'Estimate after the spec is agreed; an unestimated slice is the usual reason a sprint overruns.',
      );
    }
  }
  return outcome('estimate', 'Estimate', 'planning', 'pass', 'The issue is estimated.', []);
}

function checkVerificationPlan(ctx: AnalysisContext): CheckOutcome {
  if (mentionsTestApproach(ctx.combinedText)) {
    return outcome('verification-plan', 'Verification plan', 'planning', 'pass', 'A test or verification approach is mentioned.', []);
  }
  return outcome(
    'verification-plan',
    'Verification plan',
    'planning',
    'warn',
    'Nothing says how the change will be verified.',
    [],
    'Add one line: which test proves the change, or who verifies it by hand.',
  );
}

function checkScope(ctx: AnalysisContext): CheckOutcome {
  const section = findSection(ctx.text, OUT_OF_SCOPE_TITLES);
  if (section && section.body.trim()) {
    return outcome('scope', 'Out of scope', 'description', 'pass', 'Out-of-scope is stated.', []);
  }
  return outcome(
    'scope',
    'Out of scope',
    'description',
    'info',
    'The issue does not say what is out of scope.',
    [],
    'One line prevents the "while you are in there" expansion that turns a two-day task into a week.',
  );
}

export function runChecks(ctx: AnalysisContext): CheckOutcome[] {
  return [
    checkDescription(ctx),
    checkAcceptanceCriteria(ctx),
    checkTestability(ctx),
    checkEdgeCases(ctx),
    checkDuplicates(ctx),
    checkAmbiguity(ctx),
    checkPlaceholders(ctx),
    checkSummary(ctx),
    checkContext(ctx),
    checkDependencies(ctx),
    checkContextCoverage(ctx),
    checkEstimate(ctx),
    checkVerificationPlan(ctx),
    checkScope(ctx),
  ];
}

/* -------------------------------------------------------------------------- */
/* Scoring                                                                    */
/* -------------------------------------------------------------------------- */

export function severitiesOf(checks: CheckOutcome[]): { errors: number; warnings: number; infos: number; passed: number } {
  let errors = 0;
  let warnings = 0;
  let infos = 0;
  let passed = 0;
  for (const check of checks) {
    if (check.status === 'fail') errors += 1;
    else if (check.status === 'warn') warnings += 1;
    else if (check.status === 'pass') passed += 1;
    else infos += 1;
  }
  return { errors, warnings, infos, passed };
}

export function scoreOf(checks: CheckOutcome[]): { score: number; band: ReadinessBand; verdict: 'PASS' | 'BLOCKED' } {
  const { errors, warnings } = severitiesOf(checks);
  const raw = 100 - errors * 12 - warnings * 4;
  const score = errors > 0 ? Math.min(Math.max(raw, 0), 89) : Math.max(raw, 0);
  const verdict: 'PASS' | 'BLOCKED' = errors > 0 ? 'BLOCKED' : 'PASS';
  // A blocked issue is never "ready" in the human sense, whatever the arithmetic says.
  const band: ReadinessBand =
    verdict === 'BLOCKED'
      ? score >= 60
        ? 'needs-work'
        : 'not-ready'
      : score >= 85
        ? 'ready'
        : score >= 70
          ? 'nearly-ready'
          : score >= 50
            ? 'needs-work'
            : 'not-ready';
  return { score, band, verdict };
}

export function toFindings(checks: CheckOutcome[]): Finding[] {
  const order: Record<CheckOutcome['status'], number> = { fail: 0, warn: 1, info: 2, pass: 3 };
  return checks
    .filter((check) => check.status !== 'pass')
    .map((check) => ({
      id: check.id,
      title: check.title,
      severity: check.status === 'fail' ? ('error' as const) : check.status === 'warn' ? ('warning' as const) : ('info' as const),
      status: check.status,
      summary: check.summary,
      evidence: check.details,
      ...(check.suggestion ? { suggestion: check.suggestion } : {}),
      area: check.area,
    }))
    .sort((a, b) => order[a.status] - order[b.status]);
}

export function analyzeIssue(issue: IssueSnapshot, options: AnalyzeOptions = {}): AnalysisResult {
  const ctx = buildContext(issue);
  const checks = runChecks(ctx);
  const { score, band, verdict } = scoreOf(checks);
  const counts = severitiesOf(checks);
  const report: Report = {
    issueKey: issue.key,
    score,
    band,
    verdict,
    counts,
    findings: toFindings(checks),
    generatedAt: options.now ?? new Date().toISOString(),
  };
  const spec = buildSpec(ctx, checks, { maxGeneratedCriteria: options.maxGeneratedCriteria ?? 4 });
  return { report, spec, checks, snapshot: issue };
}

/** Re-exported so callers only need `analyze.ts`. */
export { proposeCriteria } from './spec';
