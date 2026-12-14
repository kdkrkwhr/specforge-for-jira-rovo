/**
 * The Jira issue panel resolver. `createPanelResolver` takes the gateway so the
 * same code runs against Forge in production and against a fake in tests.
 */

import Resolver from '@forge/resolver';
import type { IssueGateway } from '../jira/types';
import { analyzeByKey, applyApprovedSpec, describeError, isNeedsAuthentication } from '../services/analysisService';
import { normaliseApplyOptions, resolvePanelIssueKey, toPanelPayload, type ResolverRequest } from './helpers';

export function createPanelResolver(gateway: IssueGateway) {
  const resolver = new Resolver();

  resolver.define('analyze', async (request: ResolverRequest) => {
    try {
      console.log('SF_DEBUG context', JSON.stringify(request.context), 'payloadKeys', Object.keys(request.payload ?? {}));
      const issueKey = resolvePanelIssueKey(request.payload, request.context);
      const { analysis, issueUrl } = await analyzeByKey(gateway, issueKey);
      return { ok: true, data: toPanelPayload(analysis, issueUrl) };
    } catch (error) {
      // Let Forge show its own "Allow access" prompt instead of a dead-end error.
      if (isNeedsAuthentication(error)) throw error;
      return { ok: false, error: describeError(error) };
    }
  });

  resolver.define('apply', async (request: ResolverRequest) => {
    try {
      const issueKey = resolvePanelIssueKey(request.payload, request.context);
      const options = normaliseApplyOptions(request.payload?.['options']);
      const result = await applyApprovedSpec(gateway, issueKey, options, {
        ...(request.context?.accountId ? { accountId: request.context.accountId } : {}),
      });
      const { analysis, issueUrl } = await analyzeByKey(gateway, issueKey);
      return { ok: true, data: { result, panel: toPanelPayload(analysis, issueUrl) } };
    } catch (error) {
      // Let Forge show its own "Allow access" prompt instead of a dead-end error.
      if (isNeedsAuthentication(error)) throw error;
      return { ok: false, error: describeError(error) };
    }
  });

  return resolver.getDefinitions();
}
