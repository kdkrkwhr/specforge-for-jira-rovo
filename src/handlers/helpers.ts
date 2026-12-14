/**
 * Shared helpers for the Forge entry points. Kept free of Forge imports so both
 * the panel and the Rovo actions can be tested against a fake gateway.
 */

import type { AnalysisResult } from '../engine/types';
import type { ApplyOptions } from '../jira/apply';
import { assertIssueKey, assertProjectKey } from '../services/analysisService';

export function firstString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

export interface ResolverContext {
  accountId?: string;
  extension?: {
    issue?: { key?: string; id?: string };
    platformContext?: { issueKey?: string };
  };
}

export interface ResolverRequest {
  payload?: Record<string, unknown>;
  context?: ResolverContext;
}

export interface ActionPayload {
  inputs?: Record<string, unknown>;
  context?: { accountId?: string; jira?: { issueKey?: string }; cloudId?: string };
  [key: string]: unknown;
}

export function actionInputs(payload: ActionPayload | undefined): Record<string, unknown> {
  if (!payload) return {};
  if (payload.inputs && typeof payload.inputs === 'object') return payload.inputs;
  return payload;
}

export function resolvePanelIssueKey(
  payload: Record<string, unknown> | undefined,
  context: ResolverContext | undefined,
): string {
  const key = firstString(context?.extension?.issue?.key, context?.extension?.platformContext?.issueKey, payload?.['issueKey']);
  if (!key) throw new Error('SpecForge could not tell which issue this is. Open an issue and try again.');
  return assertIssueKey(key);
}

export function normaliseApplyOptions(raw: unknown): ApplyOptions {
  const options = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const bool = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);
  return {
    updateAcceptanceCriteria: bool(options['updateAcceptanceCriteria'], true),
    createSubtasks: bool(options['createSubtasks'], false),
    addLabel: bool(options['addLabel'], true),
    postComment: bool(options['postComment'], true),
  };
}

/** A compact payload for the panel: no raw Jira objects, no unneeded fields. */
export function toPanelPayload(analysis: AnalysisResult, issueUrl: string) {
  const { report, spec, checks, snapshot } = analysis;
  return {
    issueUrl,
    report,
    checks: checks.map((check) => ({
      id: check.id,
      title: check.title,
      status: check.status,
      area: check.area,
      summary: check.summary,
    })),
    spec,
    context: {
      parent: snapshot.parent ? { key: snapshot.parent.key, summary: snapshot.parent.summary } : null,
      links: snapshot.links.map((link) => ({
        key: link.key,
        summary: link.summary,
        relationship: link.relationship,
        status: link.status,
        statusCategory: link.statusCategory,
      })),
      documents: snapshot.documents.map((document) => ({ title: document.title, url: document.url })),
      comments: snapshot.comments.length,
      attachments: snapshot.attachments.length,
      subtasks: snapshot.subtasks.map((subtask) => ({ key: subtask.key, summary: subtask.summary, status: subtask.status })),
      labels: snapshot.labels,
      storyPoints: snapshot.storyPoints ?? null,
    },
    issue: {
      key: snapshot.key,
      summary: snapshot.summary,
      issueType: snapshot.issueType,
      status: snapshot.status,
      projectKey: snapshot.projectKey,
    },
    previousVerification: snapshot.previousVerification ?? null,
  };
}

export function summarizeForAgent(analysis: AnalysisResult, issueUrl: string): string {
  const { report } = analysis;
  const errors = report.findings.filter((finding) => finding.severity === 'error');
  const warnings = report.findings.filter((finding) => finding.severity === 'warning');
  const parts = [`${report.issueKey} scored ${report.score}/100 (${report.band}).`];
  if (errors.length > 0) {
    parts.push(`Blocking (${errors.length}): ${errors.map((finding) => finding.summary).join(' ')}`);
  }
  if (warnings.length > 0) {
    parts.push(`Warnings (${warnings.length}): ${warnings.slice(0, 2).map((finding) => finding.summary).join(' ')}`);
  }
  if (errors.length === 0 && warnings.length === 0) {
    parts.push('No blocking findings: the issue is ready to implement as written.');
  }
  parts.push(
    `${analysis.spec.acceptanceCriteria.length} acceptance criteria in the proposed spec (${analysis.spec.acceptanceCriteria.filter((criterion) => criterion.source === 'generated').length} proposed). ${issueUrl}`,
  );
  return parts.join(' ');
}

export { assertProjectKey };
