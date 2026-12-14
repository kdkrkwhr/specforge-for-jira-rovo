/**
 * Project-level scan: the read-only triage view of SpecForge. It answers "which
 * requirements in this project would stall someone who was not in the
 * conversation?" without touching a single issue.
 */

import { analyzeIssue } from '../engine/analyze';
import type { ReadinessBand } from '../engine/types';
import { loadSnapshot } from '../jira/snapshot';
import type { IssueGateway } from '../jira/types';
import { assertProjectKey } from './analysisService';

export interface ScanRow {
  key: string;
  summary: string;
  status: string;
  type: string;
  score: number;
  band: ReadinessBand;
  topFinding: string | null;
  blockedBy: string[];
}

export interface ScanResult {
  projectKey: string;
  jql: string;
  scanned: number;
  limit: number;
  counts: Record<ReadinessBand, number>;
  commonFindings: { id: string; title: string; count: number }[];
  rows: ScanRow[];
}

export const MAX_SCAN = 25;

export async function scanProject(gateway: IssueGateway, projectKey: string, limit = 10, now?: string): Promise<ScanResult> {
  const project = assertProjectKey(projectKey);
  const capped = Math.min(Math.max(Math.trunc(limit) || 10, 1), MAX_SCAN);
  const jql = `project = "${project}" AND statusCategory != Done ORDER BY updated DESC`;
  const issues = await gateway.searchIssues(jql, capped, ['summary', 'status', 'issuetype', 'issuelinks', 'labels', 'description']);

  const rows: ScanRow[] = [];
  const findingCounts = new Map<string, { title: string; count: number }>();
  const counts: Record<ReadinessBand, number> = { ready: 0, 'nearly-ready': 0, 'needs-work': 0, 'not-ready': 0 };

  for (const issue of issues) {
    const snapshot = await loadSnapshot(gateway, issue.key, {
      includeDocuments: false,
      includeParent: false,
      maxComments: 0,
    });
    const analysis = analyzeIssue(snapshot, now ? { now } : {});
    const firstError = analysis.report.findings.find((finding) => finding.severity === 'error');
    const firstWarning = analysis.report.findings.find((finding) => finding.severity === 'warning');
    counts[analysis.report.band] += 1;
    for (const finding of analysis.report.findings) {
      if (finding.severity === 'info') continue;
      const current = findingCounts.get(finding.id) ?? { title: finding.title, count: 0 };
      findingCounts.set(finding.id, { title: current.title, count: current.count + 1 });
    }
    rows.push({
      key: issue.key,
      summary: snapshot.summary,
      status: snapshot.status,
      type: snapshot.issueType,
      score: analysis.report.score,
      band: analysis.report.band,
      topFinding: (firstError ?? firstWarning)?.summary ?? null,
      blockedBy: snapshot.links.filter((link) => /is blocked by/i.test(link.relationship) && link.statusCategory !== 'done').map((link) => link.key),
    });
  }

  const commonFindings = [...findingCounts.entries()]
    .map(([id, value]) => ({ id, title: value.title, count: value.count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  return {
    projectKey: project,
    jql,
    scanned: rows.length,
    limit: capped,
    counts,
    commonFindings,
    rows: rows.sort((a, b) => a.score - b.score),
  };
}
