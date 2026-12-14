/**
 * Forge entry points. Every handler named in `manifest.yml` is exported here:
 *
 *   panelResolver       the Jira issue panel (UI Kit) resolver
 *   analyzeIssueAction  Rovo action `specforge-analyze-issue`
 *   applySpecAction     Rovo action `specforge-apply-spec`
 *   scanProjectAction   Rovo action `specforge-scan-project`
 */

import { createActions } from './handlers/actions';
import { createPanelResolver } from './handlers/panel';
import { ForgeIssueGateway } from './jira/forgeGateway';

// One gateway per warm execution environment: it caches the site URL, the field
// ids and the project issue types, which saves several Jira calls per view.
const gateway = new ForgeIssueGateway();
const actions = createActions(gateway);

export const panelResolver = createPanelResolver(gateway);
export const analyzeIssueAction = actions.analyzeIssueAction;
export const applySpecAction = actions.applySpecAction;
export const scanProjectAction = actions.scanProjectAction;

export { toPanelPayload } from './handlers/helpers';
