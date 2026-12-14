/**
 * Writing the approved spec back to Jira.
 *
 * The rules this file follows, because they are the difference between a useful
 * assistant and a vandal:
 *  - the description is re-read immediately before the write, so a comment or
 *    edit made while the panel was open is not lost;
 *  - only the acceptance-criteria section is replaced, everything else in the
 *    description is kept node for node;
 *  - every step is independent: a project without a sub-task type still gets
 *    its acceptance criteria and its comment;
 *  - the result of each step is reported, never assumed.
 */

import {
  bulletList,
  docFromText,
  heading,
  isAdfDoc,
  mergeAcceptanceCriteria,
  orderedList,
  paragraph,
  rule,
  fingerprint,
  type AdfDoc,
} from '../engine/adf';
import { ENGINE_VERSION } from '../engine/analyze';
import type { AnalysisResult, ReadinessBand } from '../engine/types';
import { JiraApiError, type IssueGateway } from './types';
import { VERIFICATION_PROPERTY, textOf } from './snapshot';

export interface ApplyOptions {
  updateAcceptanceCriteria?: boolean;
  createSubtasks?: boolean;
  addLabel?: boolean;
  postComment?: boolean;
}

export interface ApplyResult {
  issueKey: string;
  issueUrl: string;
  applied: string[];
  subtasksCreated: { key: string; summary: string }[];
  warnings: string[];
  commentId?: string;
  fingerprint: string;
  verifiedAt: string;
  scoreAtApply: number;
  bandAtApply: ReadinessBand;
}

export const VERIFIED_LABEL = 'specforge-verified';

export function buildVerificationComment(
  analysis: AnalysisResult,
  applied: { criteria: boolean; subtasks: { key: string; summary: string }[]; label: boolean },
  fp: string,
  issueUrl: string,
): AdfDoc {
  const { report, spec } = analysis;
  const blocks = [
    heading(2, 'SpecForge verification'),
    paragraph(
      `**Readiness ${report.score}/100 — ${report.band}** · engine v${ENGINE_VERSION} · fingerprint \`${fp}\` · [${report.issueKey}](${issueUrl})`,
    ),
  ];

  const blocking = report.findings.filter((finding) => finding.severity === 'error' || finding.severity === 'warning').slice(0, 5);
  if (blocking.length > 0) {
    blocks.push(heading(3, 'Findings at the time of verification'));
    blocks.push(
      bulletList(
        blocking.map((finding) => `${finding.severity === 'error' ? '**Blocking**' : 'Warning'} — ${finding.summary}`),
      ),
    );
  }

  const criteria = spec.acceptanceCriteria.map((criterion) =>
    criterion.source === 'generated' ? `${criterion.text} _(proposed)_` : criterion.text,
  );
  if (applied.criteria && criteria.length > 0) {
    blocks.push(heading(3, 'Acceptance criteria now in the description'));
    blocks.push(orderedList(criteria));
  }

  if (applied.subtasks.length > 0) {
    blocks.push(heading(3, 'Implementation sub-tasks created'));
    blocks.push(bulletList(applied.subtasks.map((subtask) => `${subtask.key} — ${subtask.summary}`)));
  }

  if (spec.openQuestions.length > 0) {
    blocks.push(heading(3, 'Open questions to resolve'));
    blocks.push(bulletList(spec.openQuestions));
  }

  blocks.push(rule());
  blocks.push(
    paragraph(
      `Written by SpecForge after approval. Criteria marked _(proposed)_ were generated from the issue type. ` +
        `Re-running the verification adds a new comment and never overwrites this one.` +
        (applied.label ? ` Label \`${VERIFIED_LABEL}\` was added.` : ''),
    ),
  );
  return { type: 'doc', version: 1, content: blocks };
}

export async function applySpec(
  gateway: IssueGateway,
  analysis: AnalysisResult,
  options: ApplyOptions,
  actor?: { accountId?: string; displayName?: string },
): Promise<ApplyResult> {
  const issueKey = analysis.report.issueKey;
  const siteUrl = await gateway.getSiteUrl();
  const issueUrl = siteUrl ? `${siteUrl}/browse/${issueKey}` : `/browse/${issueKey}`;
  const applied: string[] = [];
  const warnings: string[] = [];
  let commentId: string | undefined;
  const criteriaTexts = analysis.spec.acceptanceCriteria.map((criterion) => criterion.text);
  const fp = fingerprint(
    JSON.stringify({
      key: issueKey,
      score: analysis.report.score,
      findings: analysis.report.findings.map((finding) => finding.id),
      criteria: criteriaTexts,
      engine: ENGINE_VERSION,
    }),
  );

  const fresh = await gateway.getIssue(issueKey, []);
  const rawDescription = fresh.fields.description;
  let currentDoc: AdfDoc | null = null;
  if (isAdfDoc(rawDescription)) {
    currentDoc = rawDescription;
  } else if (textOf(rawDescription).trim()) {
    currentDoc = docFromText(textOf(rawDescription));
    warnings.push('The description was plain text; it was converted to rich text so the section could be rewritten.');
  }

  if (options.updateAcceptanceCriteria && criteriaTexts.length > 0) {
    const merged = mergeAcceptanceCriteria(currentDoc, criteriaTexts);
    await gateway.updateDescription(issueKey, merged.doc);
    applied.push(merged.mode === 'replaced' ? 'acceptance-criteria:replaced' : 'acceptance-criteria:created');
  }

  if (options.addLabel) {
    const existing = fresh.fields.labels ?? [];
    if (!existing.includes(VERIFIED_LABEL)) {
      await gateway.updateLabels(issueKey, [...existing, VERIFIED_LABEL]);
      applied.push('label:added');
    }
  }

  const subtasksCreated: { key: string; summary: string }[] = [];
  if (options.createSubtasks) {
    const planned = analysis.spec.subtasks.slice(0, 4);
    for (const subtask of planned) {
      try {
        const created = await gateway.createSubtask({
          parentKey: issueKey,
          projectKey: analysis.snapshot.projectKey,
          summary: subtask.summary,
          description: subtask.description,
          labels: [VERIFIED_LABEL],
        });
        subtasksCreated.push({ key: created.key, summary: subtask.summary });
        applied.push(`subtask:${created.key}`);
      } catch (error) {
        const reason = error instanceof JiraApiError ? error.detail : error instanceof Error ? error.message : 'unknown error';
        warnings.push(`Sub-task "${subtask.summary}" was not created: ${reason}`);
        // A missing sub-task type fails for every item; stop instead of repeating.
        if (error instanceof JiraApiError && /no sub-task issue type/i.test(error.detail)) break;
      }
    }
  }

  if (options.postComment !== false) {
    try {
      const comment = buildVerificationComment(
        analysis,
        { criteria: Boolean(options.updateAcceptanceCriteria), subtasks: subtasksCreated, label: Boolean(options.addLabel) },
        fp,
        issueUrl,
      );
      const created = await gateway.addComment(issueKey, comment);
      commentId = created.id;
      applied.push('comment:posted');
    } catch (error) {
      const reason = error instanceof JiraApiError ? error.detail : error instanceof Error ? error.message : 'unknown error';
      warnings.push(`The verification comment was not posted: ${reason}`);
    }
  }

  const verifiedAt = analysis.report.generatedAt;
  try {
    await gateway.setIssueProperty(issueKey, VERIFICATION_PROPERTY, {
      score: analysis.report.score,
      band: analysis.report.band,
      verifiedAt,
      appliedAt: new Date().toISOString(),
      appliedBy: actor?.displayName ?? actor?.accountId ?? 'SpecForge user',
      fingerprint: fp,
      criteriaCount: criteriaTexts.length,
      subtasks: subtasksCreated.map((subtask) => subtask.key),
      engineVersion: ENGINE_VERSION,
    });
    applied.push('property:recorded');
  } catch (error) {
    const reason = error instanceof JiraApiError ? error.detail : error instanceof Error ? error.message : 'unknown error';
    warnings.push(`The verification record could not be stored on the issue: ${reason}`);
  }

  return {
    issueKey,
    issueUrl,
    applied,
    subtasksCreated,
    warnings,
    ...(commentId ? { commentId } : {}),
    fingerprint: fp,
    verifiedAt,
    scoreAtApply: analysis.report.score,
    bandAtApply: analysis.report.band,
  };
}
