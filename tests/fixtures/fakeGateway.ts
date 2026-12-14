/**
 * In-memory implementation of the Jira gateway used by the service and handler
 * tests. It records every write so tests can assert on the payload that would
 * have reached Jira.
 */

import { JiraApiError } from '../../src/jira/types';
import type {
  ConfluencePage,
  CreateSubtaskInput,
  IssueGateway,
  IssueTypeInfo,
  RawIssue,
  RemoteLink,
} from '../../src/jira/types';

export interface FakeGatewayOptions {
  issues?: Record<string, RawIssue>;
  siteUrl?: string;
  subtaskType?: { id: string; name: string } | null;
  remoteLinks?: Record<string, RemoteLink[]>;
  pages?: Record<string, ConfluencePage>;
  storyPointsFieldId?: string | null;
  acceptanceFieldId?: string | null;
  previous?: Record<string, unknown>;
  authRequired?: Error;
  fail?: {
    updateDescription?: JiraApiError;
    addComment?: JiraApiError;
    createSubtask?: JiraApiError;
    setProperty?: JiraApiError;
    permission?: JiraApiError;
  };
}

export class FakeGateway implements IssueGateway {
  private readonly options: FakeGatewayOptions;
  updatedDescriptions: { key: string; description: unknown }[] = [];
  updatedLabels: { key: string; labels: string[] }[] = [];
  comments: { key: string; body: unknown }[] = [];
  createdSubtasks: CreateSubtaskInput[] = [];
  properties: Record<string, unknown> = {};
  siteUrlCalls = 0;
  searchCalls: { jql: string; limit: number }[] = [];

  constructor(options: FakeGatewayOptions = {}) {
    this.options = options;
  }

  async getSiteUrl(): Promise<string> {
    this.siteUrlCalls += 1;
    return this.options.siteUrl ?? 'https://example.atlassian.net';
  }

  async getIssue(key: string): Promise<RawIssue> {
    if (this.options.authRequired) throw this.options.authRequired;
    if (this.options.fail?.permission) throw this.options.fail.permission;
    const issue = this.options.issues?.[key];
    if (!issue) throw new JiraApiError(404, `Issue does not exist or you do not have permission to see it: ${key}`);
    return JSON.parse(JSON.stringify(issue)) as RawIssue;
  }

  async getRemoteLinks(key: string): Promise<RemoteLink[]> {
    return this.options.remoteLinks?.[key] ?? [];
  }

  async readConfluencePage(url: string): Promise<ConfluencePage | null> {
    return this.options.pages?.[url] ?? null;
  }

  async getProjectIssueTypes(): Promise<IssueTypeInfo[]> {
    if (this.options.subtaskType === null) {
      return [{ id: '10001', name: 'Story', subtask: false }];
    }
    return [
      { id: '10001', name: 'Story', subtask: false },
      { id: this.options.subtaskType?.id ?? '10002', name: this.options.subtaskType?.name ?? 'Sub-task', subtask: true },
    ];
  }

  async updateDescription(key: string, description: unknown): Promise<void> {
    if (this.options.fail?.updateDescription) throw this.options.fail.updateDescription;
    this.updatedDescriptions.push({ key, description });
  }

  async updateLabels(key: string, labels: string[]): Promise<void> {
    this.updatedLabels.push({ key, labels });
  }

  async addComment(key: string, body: unknown): Promise<{ id?: string }> {
    if (this.options.fail?.addComment) throw this.options.fail.addComment;
    this.comments.push({ key, body });
    return { id: String(1000 + this.comments.length) };
  }

  async createSubtask(input: CreateSubtaskInput): Promise<{ key: string }> {
    if (this.options.fail?.createSubtask) throw this.options.fail.createSubtask;
    if (this.options.subtaskType === null) {
      throw new JiraApiError(400, 'This project has no sub-task issue type.');
    }
    this.createdSubtasks.push(input);
    return { key: `DEMO-${200 + this.createdSubtasks.length}` };
  }

  async getIssueProperty<T>(key: string): Promise<T | null> {
    return (this.properties[key] as T) ?? (this.options.previous?.[key] as T) ?? null;
  }

  async setIssueProperty(key: string, propertyKey: string, value: unknown): Promise<void> {
    if (this.options.fail?.setProperty) throw this.options.fail.setProperty;
    this.properties[`${key}:${propertyKey}`] = value;
    this.properties[key] = value;
  }

  async searchIssues(jql: string, limit: number): Promise<RawIssue[]> {
    this.searchCalls.push({ jql, limit });
    return Object.values(this.options.issues ?? {}).slice(0, limit);
  }

  async resolveFields(): Promise<{ storyPointsFieldId: string | null; acceptanceFieldId: string | null }> {
    return {
      storyPointsFieldId: this.options.storyPointsFieldId ?? null,
      acceptanceFieldId: this.options.acceptanceFieldId ?? null,
    };
  }
}
