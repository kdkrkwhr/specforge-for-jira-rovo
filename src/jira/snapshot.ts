/**
 * Reads one Jira issue and everything the engine needs around it: linked work,
 * the parent epic, discussions, linked Confluence pages and the previous
 * verification result. Nothing here interprets the data; that is the engine's
 * job, which keeps this file about Jira shapes only.
 */

import { adfToText, isAdfDoc } from '../engine/adf';
import type {
  AttachmentSnapshot,
  IssueComment,
  IssueSnapshot,
  LinkedDocument,
  LinkedIssue,
  ParentIssue,
  PreviousVerification,
  SubtaskSnapshot,
} from '../engine/types';
import type { IssueGateway, RawIssue, RawStatus } from './types';

export const VERIFICATION_PROPERTY = 'specforge-verification';

export interface LoadOptions {
  includeDocuments?: boolean;
  includeParent?: boolean;
  maxDocuments?: number;
  maxComments?: number;
}

export function textOf(value: unknown): string {
  if (typeof value === 'string') return value;
  if (isAdfDoc(value)) return adfToText(value);
  return '';
}

function statusName(status: RawStatus | undefined): { name: string; category: string } {
  return {
    name: status?.name ?? 'Unknown',
    category: status?.statusCategory?.key ?? 'new',
  };
}

function mapLinks(raw: RawIssue): LinkedIssue[] {
  const links: LinkedIssue[] = [];
  for (const link of raw.fields.issuelinks ?? []) {
    const type = link.type ?? {};
    if (link.outwardIssue?.key) {
      const status = statusName(link.outwardIssue.fields?.status);
      links.push({
        key: link.outwardIssue.key,
        summary: link.outwardIssue.fields?.summary ?? '',
        relationship: (type.outward ?? type.name ?? 'relates to').toLowerCase(),
        status: status.name,
        statusCategory: status.category,
        type: link.outwardIssue.fields?.issuetype?.name ?? 'Issue',
      });
    }
    if (link.inwardIssue?.key) {
      const status = statusName(link.inwardIssue.fields?.status);
      links.push({
        key: link.inwardIssue.key,
        summary: link.inwardIssue.fields?.summary ?? '',
        relationship: (type.inward ?? type.name ?? 'relates to').toLowerCase(),
        status: status.name,
        statusCategory: status.category,
        type: link.inwardIssue.fields?.issuetype?.name ?? 'Issue',
      });
    }
  }
  return links;
}

function mapComments(raw: RawIssue, limit: number): IssueComment[] {
  if (limit <= 0) return [];
  const comments = raw.fields.comment?.comments ?? [];
  return comments.slice(-limit).map((comment, index) => ({
    id: comment.id ?? `${raw.key}-comment-${index}`,
    author: comment.author?.displayName ?? 'Unknown',
    body: textOf(comment.body),
    ...(comment.created ? { created: comment.created } : {}),
  }));
}

function mapSubtasks(raw: RawIssue): SubtaskSnapshot[] {
  return (raw.fields.subtasks ?? []).map((subtask) => {
    const status = statusName(subtask.fields?.status);
    return {
      key: subtask.key ?? '',
      summary: subtask.fields?.summary ?? '',
      status: status.name,
      statusCategory: status.category,
    };
  });
}

function mapAttachments(raw: RawIssue): AttachmentSnapshot[] {
  return (raw.fields.attachment ?? []).map((attachment) => ({
    filename: attachment.filename ?? 'attachment',
    ...(attachment.mimeType ? { mimeType: attachment.mimeType } : {}),
    ...(typeof attachment.size === 'number' ? { size: attachment.size } : {}),
  }));
}

export async function loadSnapshot(
  gateway: IssueGateway,
  key: string,
  options: LoadOptions = {},
): Promise<IssueSnapshot> {
  const { includeDocuments = true, includeParent = true, maxDocuments = 3, maxComments = 10 } = options;
  const { storyPointsFieldId, acceptanceFieldId } = await gateway.resolveFields();
  const extraFields = [storyPointsFieldId, acceptanceFieldId].filter((value): value is string => Boolean(value));
  const raw = await gateway.getIssue(key, extraFields);

  const status = statusName(raw.fields.status);
  const descriptionText = textOf(raw.fields.description);
  const acceptanceFieldText = acceptanceFieldId ? textOf(raw.fields[acceptanceFieldId]) : '';
  const storyPointsValue = storyPointsFieldId ? raw.fields[storyPointsFieldId] : null;

  let parent: ParentIssue | null = null;
  const parentKey = raw.fields.parent?.key;
  if (parentKey) {
    let parentSummary = raw.fields.parent?.fields?.summary ?? '';
    let parentDescription = textOf(raw.fields.parent?.fields?.description);
    if (includeParent && (!parentSummary || !parentDescription)) {
      try {
        const parentRaw = await gateway.getIssue(parentKey, []);
        parentSummary = parentSummary || (parentRaw.fields.summary ?? '');
        parentDescription = parentDescription || textOf(parentRaw.fields.description);
      } catch {
        // The parent may be invisible to this user; keep what we have.
      }
    }
    parent = { key: parentKey, summary: parentSummary, descriptionText: parentDescription };
  }

  const documents: LinkedDocument[] = [];
  if (includeDocuments) {
    const remoteLinks = await gateway.getRemoteLinks(key);
    const candidates = remoteLinks
      .filter((link) => /atlassian\.net\/wiki|\/wiki\//.test(link.object?.url ?? ''))
      .slice(0, maxDocuments);
    for (const candidate of candidates) {
      const url = candidate.object?.url ?? '';
      if (!url) continue;
      const page = await gateway.readConfluencePage(url);
      if (page) {
        documents.push({ title: page.title, url, text: page.text.slice(0, 20000) });
      } else {
        documents.push({ title: candidate.object?.title ?? 'Linked page', url, text: '' });
      }
    }
  }

  let previousVerification: PreviousVerification | null = null;
  try {
    previousVerification = await gateway.getIssueProperty<PreviousVerification>(key, VERIFICATION_PROPERTY);
  } catch {
    previousVerification = null;
  }

  return {
    key: raw.key ?? key,
    summary: raw.fields.summary ?? '',
    descriptionText,
    issueType: raw.fields.issuetype?.name ?? 'Task',
    status: status.name,
    statusCategory: status.category,
    projectKey: raw.fields.project?.key ?? key.split('-')[0] ?? '',
    labels: raw.fields.labels ?? [],
    storyPoints: typeof storyPointsValue === 'number' ? storyPointsValue : null,
    originalEstimateSeconds: raw.fields.timeoriginalestimate ?? null,
    acceptanceFieldText,
    comments: mapComments(raw, maxComments),
    links: mapLinks(raw),
    subtasks: mapSubtasks(raw),
    parent,
    documents,
    attachments: mapAttachments(raw),
    previousVerification,
  };
}
