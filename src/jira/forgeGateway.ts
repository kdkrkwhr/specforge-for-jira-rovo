/**
 * Jira REST v3 through the Forge API bridge.
 *
 * Reads and writes are requested as the user (`asUser`) on purpose: SpecForge
 * must never write an issue that the person using it could not edit, so Jira's
 * own permission model is the authorisation check for every write.
 *
 * One exception, for reads only: Forge asks each user to grant the app access
 * the first time (NEEDS_AUTHENTICATION_ERR). If that has not happened yet — or
 * does not settle on a site — a read is retried as the app so the panel can
 * still show the analysis of an issue the person already has open. Writes are
 * never retried that way.
 */

import api, { route } from '@forge/api';
import { docFromText, type AdfDoc } from '../engine/adf';
import {
  JiraApiError,
  type ConfluencePage,
  type CreateSubtaskInput,
  type IssueGateway,
  type IssueTypeInfo,
  type RawIssue,
  type RemoteLink,
} from './types';

type RouteRef = ReturnType<typeof route>;

interface JiraRequestInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

const BASE_ISSUE_FIELDS = [
  'summary',
  'description',
  'status',
  'issuetype',
  'labels',
  'parent',
  'issuelinks',
  'subtasks',
  'comment',
  'attachment',
  'project',
  'timeoriginalestimate',
].join(',');

const FIELD_CACHE_KEY = 'specforge.fields';

export class ForgeIssueGateway implements IssueGateway {
  private siteUrl: string | null = null;
  private fields: { storyPointsFieldId: string | null; acceptanceFieldId: string | null } | null = null;
  private projectTypes: Map<string, IssueTypeInfo[]> = new Map();

  /**
   * Reads run as the user; if this user has not granted the app access yet, Forge
   * throws NEEDS_AUTHENTICATION_ERR and the read is retried as the app so the panel
   * still shows the analysis. Writes are never retried that way: a write has to be
   * authorised by the person who pressed the button.
   */
  private async send(path: RouteRef, init?: JiraRequestInit) {
    try {
      return await api.asUser().requestJira(path, init);
    } catch (error) {
      const isRead = !init?.method || init.method === 'GET';
      if (isRead && isConsentError(error)) return api.asApp().requestJira(path, init);
      throw error;
    }
  }

  private async request<T>(path: RouteRef, init?: JiraRequestInit): Promise<T> {
    const response = await this.send(path, init);
    if (!response.ok) {
      const body = await response.text();
      throw new JiraApiError(response.status, summariseError(body));
    }
    if (response.status === 204) return undefined as T;
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  private async requestConfluence<T>(path: RouteRef): Promise<T> {
    let response;
    try {
      response = await api.asUser().requestConfluence(path);
    } catch (error) {
      if (!isConsentError(error)) throw error;
      response = await api.asApp().requestConfluence(path);
    }
    if (!response.ok) {
      const body = await response.text();
      throw new JiraApiError(response.status, summariseError(body));
    }
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  async getSiteUrl(): Promise<string> {
    if (this.siteUrl) return this.siteUrl;
    try {
      const info = await this.request<{ baseUrl?: string }>(route`/rest/api/3/serverInfo`);
      this.siteUrl = (info.baseUrl ?? '').replace(/\/$/, '');
    } catch {
      this.siteUrl = '';
    }
    return this.siteUrl;
  }

  async getIssue(key: string, extraFields: string[] = []): Promise<RawIssue> {
    const fields = [...BASE_ISSUE_FIELDS.split(','), ...extraFields].filter(Boolean).join(',');
    return this.request<RawIssue>(route`/rest/api/3/issue/${key}?fields=${fields}`);
  }

  async getRemoteLinks(key: string): Promise<RemoteLink[]> {
    try {
      return await this.request<RemoteLink[]>(route`/rest/api/3/issue/${key}/remotelinks`);
    } catch (error) {
      if (error instanceof JiraApiError) return [];
      throw error;
    }
  }

  async readConfluencePage(url: string): Promise<ConfluencePage | null> {
    const pageId = extractPageId(url);
    if (!pageId) return null;
    try {
      const page = await this.requestConfluence<{
        id?: string;
        title?: string;
        body?: { storage?: { value?: string } };
      }>(route`/wiki/rest/api/content/${pageId}?body-format=storage`);
      const html = page.body?.storage?.value ?? '';
      return {
        id: pageId,
        title: page.title ?? 'Untitled page',
        url,
        text: stripHtml(html),
      };
    } catch (error) {
      // A page the user cannot read is context we simply do not have.
      if (error instanceof JiraApiError) return null;
      throw error;
    }
  }

  async getProjectIssueTypes(projectKey: string): Promise<IssueTypeInfo[]> {
    const cached = this.projectTypes.get(projectKey);
    if (cached) return cached;
    const project = await this.request<{ issueTypes?: { id?: string; name?: string; subtask?: boolean }[] }>(
      route`/rest/api/3/project/${projectKey}`,
    );
    const types = (project.issueTypes ?? [])
      .filter((type) => Boolean(type.id && type.name))
      .map((type) => ({ id: type.id as string, name: type.name as string, subtask: Boolean(type.subtask) }));
    this.projectTypes.set(projectKey, types);
    return types;
  }

  async updateDescription(key: string, description: AdfDoc): Promise<void> {
    await this.request(route`/rest/api/3/issue/${key}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { description } }),
    });
  }

  async updateLabels(key: string, labels: string[]): Promise<void> {
    await this.request(route`/rest/api/3/issue/${key}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { labels } }),
    });
  }

  async addComment(key: string, body: AdfDoc): Promise<{ id?: string }> {
    return this.request<{ id?: string }>(route`/rest/api/3/issue/${key}/comment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body }),
    });
  }

  async createSubtask(input: CreateSubtaskInput): Promise<{ key: string }> {
    const types = await this.getProjectIssueTypes(input.projectKey ?? input.parentKey.split('-')[0] ?? '');
    const subtaskType = types.find((type) => type.subtask);
    if (!subtaskType) {
      throw new JiraApiError(400, 'This project has no sub-task issue type.');
    }
    const created = await this.request<{ key?: string }>(route`/rest/api/3/issue`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          project: { key: input.projectKey ?? input.parentKey.split('-')[0] },
          parent: { key: input.parentKey },
          issuetype: { id: subtaskType.id },
          summary: input.summary,
          description: docFromText(input.description.slice(0, 30000)),
          ...(input.labels && input.labels.length > 0 ? { labels: input.labels } : {}),
        },
      }),
    });
    if (!created.key) throw new JiraApiError(500, 'Sub-task was created without a key.');
    return { key: created.key };
  }

  async getIssueProperty<T>(key: string, propertyKey: string): Promise<T | null> {
    try {
      const value = await this.request<{ value?: T }>(route`/rest/api/3/issue/${key}/properties/${propertyKey}`);
      return (value?.value ?? null) as T | null;
    } catch (error) {
      if (error instanceof JiraApiError && error.status === 404) return null;
      throw error;
    }
  }

  async setIssueProperty(key: string, propertyKey: string, value: unknown): Promise<void> {
    await this.request(route`/rest/api/3/issue/${key}/properties/${propertyKey}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    });
  }

  async searchIssues(jql: string, limit: number, fields: string[]): Promise<RawIssue[]> {
    const result = await this.request<{ issues?: RawIssue[] }>(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jql, maxResults: limit, fields }),
    });
    return result.issues ?? [];
  }

  async resolveFields(): Promise<{ storyPointsFieldId: string | null; acceptanceFieldId: string | null }> {
    if (this.fields) return this.fields;
    try {
      const all = await this.request<{ id?: string; name?: string; schema?: { type?: string } }[]>(route`/rest/api/3/field`);
      const storyPoints = all.find(
        (field) => field.id && /story\s*points?/i.test(field.name ?? '') && /number/i.test(field.schema?.type ?? ''),
      );
      const acceptance = all.find(
        (field) =>
          field.id &&
          /acceptance\s*crit/i.test(field.name ?? '') &&
          /string|doc/i.test(field.schema?.type ?? ''),
      );
      this.fields = {
        storyPointsFieldId: storyPoints?.id ?? null,
        acceptanceFieldId: acceptance?.id ?? null,
      };
    } catch {
      this.fields = { storyPointsFieldId: null, acceptanceFieldId: null };
    }
    return this.fields;
  }
}

export const FIELD_CACHE_NAME = FIELD_CACHE_KEY;

function isConsentError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { name?: unknown; status?: unknown; serviceKey?: unknown };
  return (
    candidate.name === 'NEEDS_AUTHENTICATION_ERR' ||
    (candidate.status === 401 && candidate.serviceKey === 'atlassian-token-service-key')
  );
}

function summariseError(body: string): string {
  if (!body) return 'No response body.';
  try {
    const parsed = JSON.parse(body) as {
      errorMessages?: string[];
      errors?: Record<string, string>;
      message?: string;
    };
    const messages = [
      ...(parsed.errorMessages ?? []),
      ...Object.values(parsed.errors ?? {}),
      ...(parsed.message ? [parsed.message] : []),
    ];
    if (messages.length > 0) return messages.join(' · ').slice(0, 400);
  } catch {
    // fall through to the raw body
  }
  return body.slice(0, 400);
}

export function extractPageId(url: string): string | null {
  const match = /\/pages\/(\d+)/.exec(url);
  if (match?.[1]) return match[1];
  const alt = /[?&]pageId=(\d+)/.exec(url);
  return alt?.[1] ?? null;
}

const ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
};

/** Confluence storage format to plain text, good enough for rule matching. */
export function stripHtml(html: string): string {
  return html
    .replace(/<ac:[\w-]+[^>]*\/>/g, ' ')
    .replace(/<ac:[\w-]+[^>]*>/g, ' ')
    .replace(/<\/ac:[\w-]+>/g, ' ')
    .replace(/<h(\d)[^>]*>/gi, (_match, level: string) => `\n${'#'.repeat(Number(level))} `)
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<\/(?:p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCharCode(Number(code)))
    .replace(/&[a-z]+;/gi, (entity) => ENTITIES[entity.toLowerCase()] ?? ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
