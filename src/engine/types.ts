/**
 * Domain types shared by the analysis engine, the Jira gateway and the UI.
 *
 * The engine is deliberately free of Forge and Jira imports: everything below is
 * plain data so it can be unit tested without a Jira site.
 */

export type CheckStatus = 'pass' | 'warn' | 'fail' | 'info';

export type Severity = 'error' | 'warning' | 'info';

export type ReadinessBand = 'ready' | 'nearly-ready' | 'needs-work' | 'not-ready';

export interface IssueComment {
  id: string;
  author: string;
  body: string;
  created?: string;
}

export interface LinkedIssue {
  key: string;
  summary: string;
  /** Normalised relationship from the point of view of the analysed issue. */
  relationship: string;
  status: string;
  statusCategory: string;
  type: string;
}

export interface LinkedDocument {
  title: string;
  url: string;
  /** Plain text of the linked document, truncated by the gateway. */
  text: string;
}

export interface ParentIssue {
  key: string;
  summary: string;
  descriptionText: string;
}

export interface SubtaskSnapshot {
  key: string;
  summary: string;
  status: string;
  statusCategory: string;
}

export interface AttachmentSnapshot {
  filename: string;
  mimeType?: string;
  size?: number;
}

export interface PreviousVerification {
  score: number;
  band: ReadinessBand;
  verifiedAt: string;
  appliedAt?: string;
  appliedBy?: string;
}

export interface IssueSnapshot {
  key: string;
  summary: string;
  descriptionText: string;
  issueType: string;
  status: string;
  statusCategory: string;
  projectKey: string;
  labels: string[];
  storyPoints?: number | null;
  originalEstimateSeconds?: number | null;
  /** Text of a dedicated acceptance-criteria custom field, when the site has one mapped. */
  acceptanceFieldText?: string | null;
  comments: IssueComment[];
  links: LinkedIssue[];
  subtasks: SubtaskSnapshot[];
  parent?: ParentIssue | null;
  documents: LinkedDocument[];
  attachments: AttachmentSnapshot[];
  previousVerification?: PreviousVerification | null;
}

export interface AcceptanceCriterion {
  /** Criterion text as it will be written back to Jira. */
  text: string;
  /** Where the criterion came from. Generated criteria are proposals, not facts. */
  source: 'issue' | 'field' | 'generated';
  /** True when the criterion names an observable outcome, threshold or status code. */
  measurable: boolean;
  /** True when the criterion covers a failure, boundary or negative path. */
  coversEdgeCase: boolean;
  /** Original wording before normalisation, for evidence. */
  quote?: string;
}

export interface Finding {
  id: string;
  title: string;
  severity: Severity;
  status: CheckStatus;
  summary: string;
  evidence: string[];
  suggestion?: string;
  /** Which part of the issue the finding refers to. */
  area: 'description' | 'acceptance-criteria' | 'context' | 'dependencies' | 'planning' | 'summary';
}

export interface CheckOutcome {
  id: string;
  title: string;
  status: CheckStatus;
  area: Finding['area'];
  summary: string;
  details: string[];
  suggestion?: string;
  metrics?: Record<string, number>;
}

export interface Report {
  issueKey: string;
  score: number;
  band: ReadinessBand;
  verdict: 'PASS' | 'BLOCKED';
  counts: { errors: number; warnings: number; infos: number; passed: number };
  findings: Finding[];
  generatedAt: string;
}

export interface SpecCriterion {
  text: string;
  source: 'issue' | 'generated';
  measurable: boolean;
  coversEdgeCase: boolean;
}

export interface SpecSubtask {
  summary: string;
  description: string;
  /** 1-based indexes into `acceptanceCriteria`. */
  criteria: number[];
}

export interface ImplementationSpec {
  objective: string;
  scopeIn: string[];
  outOfScope: string[];
  acceptanceCriteria: SpecCriterion[];
  openQuestions: string[];
  assumptions: string[];
  testPlan: string[];
  subtasks: SpecSubtask[];
  contextSummary: string[];
}

export interface AnalysisResult {
  report: Report;
  spec: ImplementationSpec;
  checks: CheckOutcome[];
  snapshot: IssueSnapshot;
}
