/**
 * Service layer shared by the issue panel, the Rovo actions and the tests.
 * It owns input validation, loading and error translation; the engine and the
 * gateway stay unaware of each other.
 */

import { analyzeIssue, type AnalyzeOptions } from '../engine/analyze';
import type { AnalysisResult } from '../engine/types';
import { applySpec, type ApplyOptions, type ApplyResult } from '../jira/apply';
import { loadSnapshot, type LoadOptions } from '../jira/snapshot';
import { JiraApiError, type IssueGateway } from '../jira/types';

const ISSUE_KEY_RE = /^[A-Za-z][A-Za-z0-9_]*-\d+$/;
const PROJECT_KEY_RE = /^[A-Za-z][A-Za-z0-9_]*$/;

export function assertIssueKey(value: unknown): string {
  if (typeof value !== 'string' || !ISSUE_KEY_RE.test(value.trim())) {
    throw new Error(`"${String(value)}" is not a Jira issue key. Use a key like PROJ-123.`);
  }
  return value.trim().toUpperCase();
}

export function assertProjectKey(value: unknown): string {
  if (typeof value !== 'string' || !PROJECT_KEY_RE.test(value.trim()) || value.trim().length > 10) {
    throw new Error(`"${String(value)}" is not a Jira project key.`);
  }
  return value.trim().toUpperCase();
}

export interface AnalyzeOutcome {
  analysis: AnalysisResult;
  issueUrl: string;
}

export async function analyzeByKey(
  gateway: IssueGateway,
  issueKey: string,
  options: { load?: LoadOptions; analyze?: AnalyzeOptions } = {},
): Promise<AnalyzeOutcome> {
  const key = assertIssueKey(issueKey);
  const [snapshot, siteUrl] = await Promise.all([loadSnapshot(gateway, key, options.load), gateway.getSiteUrl()]);
  const analysis = analyzeIssue(snapshot, options.analyze);
  return { analysis, issueUrl: siteUrl ? `${siteUrl}/browse/${key}` : `/browse/${key}` };
}

export interface ApplyOutcome extends ApplyResult {
  ok: boolean;
}

export async function applyApprovedSpec(
  gateway: IssueGateway,
  issueKey: string,
  options: ApplyOptions,
  actor?: { accountId?: string; displayName?: string },
): Promise<ApplyOutcome> {
  const key = assertIssueKey(issueKey);
  const { analysis } = await analyzeByKey(gateway, key);
  const result = await applySpec(gateway, analysis, options, actor);
  return { ...result, ok: true };
}

/** Turns gateway errors into something a person can act on. */
/**
 * Forge asks the user for consent by catching this error itself: when a UI Kit
 * app calls `api.asUser()` before the user has granted access, the bridge throws
 * `NEEDS_AUTHENTICATION_ERR`. A resolver that turns it into a friendly message
 * swallows the consent prompt, so the panel has to re-throw it.
 */
export function isNeedsAuthentication(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { name?: unknown; status?: unknown; serviceKey?: unknown; message?: unknown };
  if (candidate.name === 'NEEDS_AUTHENTICATION_ERR') return true;
  return (
    candidate.status === 401 &&
    candidate.serviceKey === 'atlassian-token-service-key' &&
    typeof candidate.message === 'string'
  );
}

export function describeError(error: unknown): string {
  if (error instanceof JiraApiError) {
    if (error.isPermissionError) {
      return `Jira refused the request (${error.status}). You need permission to view or edit this issue.`;
    }
    if (error.status === 404) return `Jira could not find that issue (404). Check the key.`;
    return error.detail;
  }
  if (error instanceof Error) return error.message;
  return 'Unknown error.';
}
