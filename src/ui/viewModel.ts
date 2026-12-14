/**
 * Pure view-model helpers for the issue panel, kept out of the JSX so they can
 * be unit tested without rendering UI Kit.
 */

import type { AnalysisResult, Finding, ReadinessBand } from '../engine/types';

export interface PanelPayload {
  issueUrl: string;
  report: AnalysisResult['report'];
  checks: { id: string; title: string; status: string; area: string; summary: string }[];
  spec: AnalysisResult['spec'];
  context: {
    parent: { key: string; summary: string } | null;
    links: { key: string; summary: string; relationship: string; status: string; statusCategory: string }[];
    documents: { title: string; url: string }[];
    comments: number;
    attachments: number;
    subtasks: { key: string; summary: string; status: string }[];
    labels: string[];
    storyPoints: number | null;
  };
  issue: { key: string; summary: string; issueType: string; status: string; projectKey: string };
  previousVerification: { score: number; band: ReadinessBand; verifiedAt: string; appliedAt?: string } | null;
}

export interface PanelResponse {
  ok: boolean;
  data?: PanelPayload;
  error?: string;
}

export interface ApplyResponse {
  ok: boolean;
  data?: {
    result: {
      issueKey: string;
      issueUrl: string;
      applied: string[];
      subtasksCreated: { key: string; summary: string }[];
      warnings: string[];
      fingerprint: string;
    };
    panel: PanelPayload;
  };
  error?: string;
}

export function bandLabel(band: ReadinessBand): string {
  switch (band) {
    case 'ready':
      return 'Ready';
    case 'nearly-ready':
      return 'Nearly ready';
    case 'needs-work':
      return 'Needs work';
    default:
      return 'Not ready';
  }
}

export function bandAppearance(band: ReadinessBand): 'success' | 'information' | 'warning' | 'danger' {
  switch (band) {
    case 'ready':
      return 'success';
    case 'nearly-ready':
      return 'information';
    case 'needs-work':
      return 'warning';
    default:
      return 'danger';
  }
}

export interface GroupedFindings {
  blocking: Finding[];
  warnings: Finding[];
  notes: Finding[];
}

export function groupFindings(findings: Finding[]): GroupedFindings {
  return {
    blocking: findings.filter((finding) => finding.severity === 'error'),
    warnings: findings.filter((finding) => finding.severity === 'warning'),
    notes: findings.filter((finding) => finding.severity === 'info'),
  };
}

export function summaryLine(report: PanelPayload['report']): string {
  const { errors, warnings } = report.counts;
  const parts: string[] = [];
  parts.push(errors === 0 ? 'Nothing blocks implementation' : `${errors} blocking gap${errors === 1 ? '' : 's'}`);
  if (warnings > 0) parts.push(`${warnings} warning${warnings === 1 ? '' : 's'}`);
  return `${parts.join(' · ')} · ${report.issueKey} scored ${report.score}/100`;
}

export function countProposed(spec: PanelPayload['spec']): number {
  return spec.acceptanceCriteria.filter((criterion) => criterion.source === 'generated').length;
}

export function defaultApplyOptions(payload: PanelPayload): {
  updateAcceptanceCriteria: boolean;
  createSubtasks: boolean;
  addLabel: boolean;
  postComment: boolean;
} {
  const blockingOnEdgeCases = groupFindings(payload.report.findings).blocking.some((finding) => finding.id === 'ac-edge-cases');
  return {
    updateAcceptanceCriteria: payload.spec.acceptanceCriteria.length > 0,
    createSubtasks: blockingOnEdgeCases || payload.spec.subtasks.length > 1,
    addLabel: true,
    postComment: true,
  };
}

export function applySummary(result: NonNullable<ApplyResponse['data']>['result']): string[] {
  const lines: string[] = [];
  if (result.applied.includes('acceptance-criteria:replaced')) lines.push('Acceptance Criteria section replaced.');
  if (result.applied.includes('acceptance-criteria:created')) lines.push('Acceptance Criteria section added.');
  if (result.applied.includes('label:added')) lines.push('Label specforge-verified added.');
  if (result.subtasksCreated.length > 0) {
    lines.push(`${result.subtasksCreated.length} sub-task(s): ${result.subtasksCreated.map((subtask) => subtask.key).join(', ')}`);
  }
  if (result.applied.includes('comment:posted')) lines.push('Verification comment posted.');
  if (result.warnings.length > 0) lines.push(...result.warnings);
  return lines;
}

export function verificationAge(previous: PanelPayload['previousVerification']): string | null {
  if (!previous) return null;
  const when = previous.appliedAt ?? previous.verifiedAt;
  const date = new Date(when);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}
