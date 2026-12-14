/**
 * Rovo action handlers. Each action is a thin, validating wrapper around the
 * same services the panel uses, and each returns a `message` the agent can quote
 * plus structured data it can reason over.
 */

import type { IssueGateway } from '../jira/types';
import { analyzeByKey, applyApprovedSpec, assertIssueKey, describeError } from '../services/analysisService';
import { MAX_SCAN, scanProject } from '../services/scanService';
import {
  actionInputs,
  firstString,
  normaliseApplyOptions,
  summarizeForAgent,
  type ActionPayload,
} from './helpers';

export interface ActionFunctions {
  analyzeIssueAction(payload?: ActionPayload): Promise<unknown>;
  applySpecAction(payload?: ActionPayload): Promise<unknown>;
  scanProjectAction(payload?: ActionPayload): Promise<unknown>;
}

export function createActions(gateway: IssueGateway): ActionFunctions {
  async function analyzeIssueAction(payload?: ActionPayload) {
    const inputs = actionInputs(payload);
    const rawKey = firstString(inputs['issueKey'], payload?.context?.jira?.issueKey);
    if (!rawKey) {
      return { ok: false, error: 'No issue key was provided. Ask the user which issue to verify, for example PROJ-123.' };
    }
    try {
      const issueKey = assertIssueKey(rawKey);
      const { analysis, issueUrl } = await analyzeByKey(gateway, issueKey);
      return {
        ok: true,
        message: summarizeForAgent(analysis, issueUrl),
        issueUrl,
        report: analysis.report,
        spec: analysis.spec,
        context: {
          parent: analysis.snapshot.parent,
          links: analysis.snapshot.links,
          documents: analysis.snapshot.documents.map((document) => ({ title: document.title, url: document.url })),
          commentsRead: analysis.snapshot.comments.length,
          subtasks: analysis.snapshot.subtasks,
          previousVerification: analysis.snapshot.previousVerification,
        },
      };
    } catch (error) {
      return { ok: false, error: describeError(error) };
    }
  }

  async function applySpecAction(payload?: ActionPayload) {
    const inputs = actionInputs(payload);
    const rawKey = firstString(inputs['issueKey'], payload?.context?.jira?.issueKey);
    if (!rawKey) {
      return { ok: false, error: 'No issue key was provided.' };
    }
    if (inputs['confirm'] !== true) {
      return {
        ok: false,
        error:
          'Refused: writing to Jira requires confirm: true. Show the proposed acceptance criteria and sub-tasks to the user and ask for an explicit yes first.',
      };
    }
    try {
      const issueKey = assertIssueKey(rawKey);
      const options = normaliseApplyOptions(inputs);
      const result = await applyApprovedSpec(gateway, issueKey, options, {
        ...(payload?.context?.accountId ? { accountId: payload.context.accountId } : {}),
      });
      const written = result.applied.length > 0 ? result.applied.join(', ') : 'nothing (all options were disabled)';
      return {
        ok: true,
        message: `${issueKey}: wrote ${written}. ${result.subtasksCreated.length} sub-task(s) created.${
          result.warnings.length ? ` Warnings: ${result.warnings.join(' ')}` : ''
        }`,
        result,
      };
    } catch (error) {
      return { ok: false, error: describeError(error) };
    }
  }

  async function scanProjectAction(payload?: ActionPayload) {
    const inputs = actionInputs(payload);
    const rawProject = firstString(inputs['projectKey']);
    if (!rawProject) {
      return { ok: false, error: 'No project key was provided.' };
    }
    const limitRaw = inputs['limit'];
    const limit = typeof limitRaw === 'number' ? limitRaw : Number(limitRaw ?? 10);
    try {
      const result = await scanProject(gateway, rawProject, Number.isFinite(limit) ? limit : 10);
      const bands = Object.entries(result.counts)
        .map(([band, count]) => `${band}: ${count}`)
        .join(', ');
      return {
        ok: true,
        message: `Scanned ${result.scanned} open issue(s) in ${result.projectKey} (${bands}). Most common gaps: ${
          result.commonFindings
            .slice(0, 3)
            .map((finding) => `${finding.title} (${finding.count})`)
            .join(', ') || 'none'
        }. Maximum scan size is ${MAX_SCAN}.`,
        ...result,
      };
    } catch (error) {
      return { ok: false, error: describeError(error) };
    }
  }

  return { analyzeIssueAction, applySpecAction, scanProjectAction };
}
