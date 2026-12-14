/**
 * The narrow slice of the Jira REST API that SpecForge needs, expressed as an
 * interface so the services can be tested against a fake gateway.
 */

import type { AdfDoc } from '../engine/adf';

export interface RawStatus {
  name?: string;
  statusCategory?: { key?: string; name?: string };
}

export interface RawIssueLink {
  type?: { name?: string; inward?: string; outward?: string };
  outwardIssue?: { key?: string; fields?: { summary?: string; status?: RawStatus; issuetype?: { name?: string } } };
  inwardIssue?: { key?: string; fields?: { summary?: string; status?: RawStatus; issuetype?: { name?: string } } };
}

export interface RawComment {
  id?: string;
  body?: unknown;
  author?: { displayName?: string };
  created?: string;
}

export interface RawIssueFields {
  summary?: string;
  description?: unknown;
  status?: RawStatus;
  issuetype?: { id?: string; name?: string; subtask?: boolean };
  labels?: string[];
  parent?: { key?: string; fields?: { summary?: string; description?: unknown; issuetype?: { name?: string } } };
  issuelinks?: RawIssueLink[];
  subtasks?: { key?: string; fields?: { summary?: string; status?: RawStatus } }[];
  comment?: { comments?: RawComment[] };
  attachment?: { filename?: string; mimeType?: string; size?: number }[];
  project?: { key?: string; id?: string };
  timeoriginalestimate?: number | null;
  [key: string]: unknown;
}

export interface RawIssue {
  id?: string;
  key: string;
  fields: RawIssueFields;
}

export interface RemoteLink {
  object?: { title?: string; url?: string };
}

export interface ConfluencePage {
  id: string;
  title: string;
  url: string;
  text: string;
}

export interface CreateSubtaskInput {
  parentKey: string;
  summary: string;
  description: string;
  labels?: string[];
  projectKey?: string;
}

export interface IssueTypeInfo {
  id: string;
  name: string;
  subtask: boolean;
}

export interface IssueGateway {
  /** Base URL of the site, for building browse links (cached by the implementation). */
  getSiteUrl(): Promise<string>;
  getIssue(key: string, extraFields?: string[]): Promise<RawIssue>;
  getRemoteLinks(key: string): Promise<RemoteLink[]>;
  readConfluencePage(url: string): Promise<ConfluencePage | null>;
  getProjectIssueTypes(projectKey: string): Promise<IssueTypeInfo[]>;
  updateDescription(key: string, description: AdfDoc): Promise<void>;
  updateLabels(key: string, labels: string[]): Promise<void>;
  addComment(key: string, body: AdfDoc): Promise<{ id?: string }>;
  createSubtask(input: CreateSubtaskInput): Promise<{ key: string }>;
  getIssueProperty<T>(key: string, propertyKey: string): Promise<T | null>;
  setIssueProperty(key: string, propertyKey: string, value: unknown): Promise<void>;
  searchIssues(jql: string, limit: number, fields: string[]): Promise<RawIssue[]>;
  /** Finds the field id of the site's story points and acceptance criteria fields. */
  resolveFields(): Promise<{ storyPointsFieldId: string | null; acceptanceFieldId: string | null }>;
}

export class JiraApiError extends Error {
  constructor(
    readonly status: number,
    readonly detail: string,
  ) {
    super(`Jira ${status}: ${detail}`);
    this.name = 'JiraApiError';
  }

  get isPermissionError(): boolean {
    return this.status === 401 || this.status === 403;
  }
}
