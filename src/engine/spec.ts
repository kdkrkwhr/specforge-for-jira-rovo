/**
 * Spec synthesis: turns the verified context into the document that gets written
 * back to Jira — acceptance criteria (existing + proposed), open questions, a
 * test plan and an implementation split.
 */

import { GENERATED_CRITERIA, OUT_OF_SCOPE_TITLES } from './lexicon';
import { extractListItems, findSection, truncate } from './text';
import type { AnalysisContext } from './analyze';
import type { CheckOutcome } from './types';
import type { ImplementationSpec, SpecCriterion, SpecSubtask } from './types';

const JIRA_SUMMARY_LIMIT = 255;

function testKindFor(text: string): string {
  if (/\b(?:4\d{2}|5\d{2})\b|invalid|payload|endpoint|request|response|status code|스키마|응답/i.test(text)) return 'contract test';
  if (/\b(?:screen|button|panel|form|display|render|ui|page|modal)\b|화면|버튼|패널|폼/i.test(text)) return 'UI test';
  if (/\b\d+\s*(?:ms|seconds?)\b|latency|throughput|performance|지연|성능/i.test(text)) return 'performance check';
  if (/migration|batch|job|backfill|import|etl|마이그레이션|배치/i.test(text)) return 'integration test on a seeded dataset';
  return 'unit test';
}

/** Criteria proposals for topics the issue does not cover yet. */
export function proposeCriteria(ctx: AnalysisContext, max = 4): string[] {
  const generated: string[] = [];
  for (const template of GENERATED_CRITERIA[ctx.bucket]) {
    const alreadyCovered = ctx.ac.some((item) => template.keywords.test(item.text));
    if (alreadyCovered) continue;
    generated.push(template.text);
    if (generated.length >= max) break;
  }
  return generated;
}

function criterionLabel(index: number, text: string): string {
  return `#${index} ${truncate(text, 110)}`;
}

export function buildSpec(ctx: AnalysisContext, checks: CheckOutcome[], options: { maxGeneratedCriteria?: number } = {}): ImplementationSpec {
  const { issue } = ctx;
  const existingText = new Set(ctx.ac.map((item) => item.text.toLowerCase().replace(/\s+/g, ' ').trim()));
  const proposed = proposeCriteria(ctx, options.maxGeneratedCriteria ?? 4).filter(
    (text) => !existingText.has(text.toLowerCase().replace(/\s+/g, ' ').trim()),
  );
  const criteria: SpecCriterion[] = [
    ...ctx.ac.map((item) => ({
      text: item.text,
      source: 'issue' as const,
      measurable: item.measurable,
      coversEdgeCase: item.coversEdgeCase,
    })),
    ...proposed.map((text) => ({ text, source: 'generated' as const, measurable: true, coversEdgeCase: true })),
  ];

  const openQuestions: string[] = [];
  const seenRules = new Set<string>();
  for (const hit of ctx.ambiguities) {
    if (seenRules.has(hit.ruleId)) continue;
    seenRules.add(hit.ruleId);
    openQuestions.push(`What does "${hit.term}" mean here? ${hit.advice}`);
    if (openQuestions.length >= 3) break;
  }
  const coverage = checks.find((check) => check.id === 'context-coverage');
  if (coverage && coverage.status !== 'pass') {
    for (const detail of coverage.details.slice(0, 2)) {
      openQuestions.push(`A linked document raises ${detail}. Decide whether it is in scope.`);
    }
  }
  if (proposed.length > 0) {
    openQuestions.push(`${proposed.length} proposed criteria were generated from the issue type. Confirm which ones are true.`);
  }

  const assumptions: string[] = [];
  if (proposed.length > 0) {
    assumptions.push('Proposed criteria (marked generated) are a starting point, not a decision.');
  }
  if (issue.links.length > 0 || issue.documents.length > 0 || issue.comments.length > 0) {
    assumptions.push(
      `Context was read from ${issue.links.length} linked issue(s), ${issue.documents.length} linked document(s) and ${issue.comments.length} comment(s).`,
    );
  }
  if (issue.storyPoints === null || issue.storyPoints === undefined) {
    assumptions.push('The issue is not estimated; the sub-task split assumes one delivery increment per step.');
  }
  if (assumptions.length === 0) {
    assumptions.push('No assumptions beyond the issue text.');
  }

  const scopeSection = findSection(ctx.text, OUT_OF_SCOPE_TITLES);
  const outOfScope = scopeSection ? extractListItems(scopeSection.body).slice(0, 5) : ['Not stated in the issue — confirm before implementation.'];

  const testPlan = criteria.slice(0, 8).map((criterion, index) => `${testKindFor(criterion.text)}: ${criterionLabel(index + 1, criterion.text)}`);
  if (testPlan.length > 0) testPlan.push('Run these in CI before merge; attach the failing case for each generated criterion you keep.');

  const subtasks: SpecSubtask[] = [];
  if (openQuestions.length > 0) {
    subtasks.push({
      summary: truncate(`Resolve ${openQuestions.length} open question(s) in ${issue.key}`, JIRA_SUMMARY_LIMIT),
      description: `Confirm the following with the requestor before implementation:\n\n${openQuestions.map((question) => `- ${question}`).join('\n')}`,
      criteria: [],
    });
  }

  const chunks: number[][] = [];
  for (let index = 0; index < criteria.length; index += 3) {
    chunks.push(criteria.slice(index, index + 3).map((_criterion, offset) => index + offset + 1));
  }
  for (const chunk of chunks.slice(0, 2)) {
    const first = criteria[(chunk[0] ?? 1) - 1];
    subtasks.push({
      summary: truncate(`Implement: ${first?.text ?? 'acceptance criteria'}`, JIRA_SUMMARY_LIMIT),
      description: [
        'Deliver the following acceptance criteria from the spec:',
        '',
        ...chunk.map((criterionIndex) => `- ${criterionLabel(criterionIndex, criteria[criterionIndex - 1]?.text ?? '')}`),
        '',
        'Definition of done: the criteria above pass in review, and the verification plan for them is in the pull request.',
      ].join('\n'),
      criteria: chunk,
    });
  }
  if (criteria.length > 0) {
    subtasks.push({
      summary: truncate('Prove the acceptance criteria with tests', JIRA_SUMMARY_LIMIT),
      description: `Add the tests listed in the spec's verification plan:\n\n${testPlan.slice(0, 6).map((line) => `- ${line}`).join('\n')}`,
      criteria: [],
    });
  }

  const contextSummary: string[] = [`Issue: ${issue.key} — ${issue.summary} (${issue.issueType}, ${issue.status})`];
  if (issue.parent) contextSummary.push(`Parent: ${issue.parent.key} — ${truncate(issue.parent.summary, 90)}`);
  for (const link of issue.links.slice(0, 5)) {
    contextSummary.push(`Linked: ${link.key} (${link.relationship}) — ${truncate(link.summary, 80)} [${link.status}]`);
  }
  for (const document of issue.documents.slice(0, 3)) {
    contextSummary.push(`Document: ${truncate(document.title, 80)} — ${document.url}`);
  }
  if (issue.comments.length > 0) contextSummary.push(`Comments read: ${issue.comments.length}`);
  if (issue.subtasks.length > 0) contextSummary.push(`Existing sub-tasks: ${issue.subtasks.map((subtask) => subtask.key).join(', ')}`);
  if (issue.attachments.length > 0) {
    contextSummary.push(`Attachments: ${issue.attachments.slice(0, 3).map((attachment) => attachment.filename).join(', ')}`);
  }

  const objective = [
    `Deliver "${truncate(issue.summary, 120)}" (${issue.issueType}) with the acceptance criteria below.`,
    issue.parent ? `This is one slice of ${issue.parent.key}: ${truncate(issue.parent.summary, 100)}.` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const scopeIn =
    criteria.length > 0
      ? criteria.slice(0, 6).map((criterion) => truncate(criterion.text, 140))
      : [truncate(issue.summary, 140)];

  return {
    objective,
    scopeIn,
    outOfScope,
    acceptanceCriteria: criteria,
    openQuestions: openQuestions.slice(0, 5),
    assumptions,
    testPlan,
    subtasks,
    contextSummary,
  };
}

/** Markdown rendering of the spec, used for the comment body and for copy/paste. */
export function specToMarkdown(spec: ImplementationSpec, issueKey: string): string {
  const lines: string[] = [];
  lines.push(`*SpecForge spec — ${issueKey}*`);
  lines.push('');
  lines.push('*Objective*');
  lines.push(spec.objective);
  lines.push('');
  lines.push('*Acceptance criteria*');
  spec.acceptanceCriteria.forEach((criterion, index) => {
    const tag = criterion.source === 'generated' ? ' _(proposed)_' : '';
    lines.push(`${index + 1}. ${criterion.text}${tag}`);
  });
  if (spec.openQuestions.length > 0) {
    lines.push('');
    lines.push('*Open questions*');
    for (const question of spec.openQuestions) lines.push(`- ${question}`);
  }
  if (spec.testPlan.length > 0) {
    lines.push('');
    lines.push('*Verification plan*');
    for (const line of spec.testPlan) lines.push(`- ${line}`);
  }
  if (spec.subtasks.length > 0) {
    lines.push('');
    lines.push('*Implementation split*');
    for (const subtask of spec.subtasks) lines.push(`- ${subtask.summary}`);
  }
  lines.push('');
  lines.push('*Out of scope*');
  for (const item of spec.outOfScope) lines.push(`- ${item}`);
  lines.push('');
  lines.push('*Context used by SpecForge*');
  for (const item of spec.contextSummary) lines.push(`- ${item}`);
  return lines.join('\n');
}
