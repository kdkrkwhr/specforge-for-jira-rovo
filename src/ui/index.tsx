/**
 * The SpecForge issue panel (UI Kit).
 *
 * The panel only reads and displays what the resolver returned; every write goes
 * through the confirmation modal, and the modal lists exactly what will change
 * before the button is enabled.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import ForgeReconciler, {
  Button,
  Checkbox,
  Code,
  Heading,
  Inline,
  Lozenge,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  ProgressBar,
  SectionMessage,
  Spinner,
  Stack,
  Text,
} from '@forge/react';
import { invoke, view } from '@forge/bridge';
import type { Finding } from '../engine/types';
import {
  applySummary,
  bandAppearance,
  bandLabel,
  countProposed,
  defaultApplyOptions,
  groupFindings,
  summaryLine,
  verificationAge,
  type ApplyResponse,
  type PanelPayload,
  type PanelResponse,
} from './viewModel';

type LoadState = { loading: boolean; payload?: PanelPayload; error?: string };
type ApplyOptions = { updateAcceptanceCriteria: boolean; createSubtasks: boolean; addLabel: boolean; postComment: boolean };

function checkedFromEvent(event: unknown): boolean {
  const value = event as { target?: { checked?: boolean; value?: string } };
  if (typeof value?.target?.checked === 'boolean') return value.target.checked;
  return value?.target?.value === 'true';
}

const FindingCard = ({ finding }: { finding: Finding }) => {
  const appearance = finding.severity === 'error' ? 'danger' : finding.severity === 'warning' ? 'warning' : 'neutral';
  return (
    <Stack space="space.050">
      <Inline space="space.100" alignBlock="center">
        <Lozenge appearance={appearance}>{finding.severity === 'error' ? 'Blocking' : finding.severity === 'warning' ? 'Warning' : 'Note'}</Lozenge>
        <Text weight="bold">{finding.title}</Text>
      </Inline>
      <Text>{finding.summary}</Text>
      {finding.evidence.slice(0, 2).map((item, index) => (
        <Text key={`${finding.id}-evidence-${index}`} size="small" color="color.text.subtle">
          {`“${item}”`}
        </Text>
      ))}
      {finding.suggestion ? (
        <Text size="small" color="color.text.subtle">
          {`→ ${finding.suggestion}`}
        </Text>
      ) : null}
    </Stack>
  );
};

const SpecList = ({ payload }: { payload: PanelPayload }) => {
  const criteria = payload.spec.acceptanceCriteria;
  return (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center">
        <Text weight="bold">{`${criteria.length} acceptance criteria`}</Text>
        {countProposed(payload.spec) > 0 ? <Lozenge appearance="information">{`${countProposed(payload.spec)} proposed`}</Lozenge> : null}
      </Inline>
      <Stack space="space.075">
        {criteria.map((criterion, index) => (
          <Inline key={`criterion-${index}`} space="space.100" alignBlock="start" shouldWrap>
            <Code>{`${index + 1}.`}</Code>
            <Text>{criterion.text}</Text>
          </Inline>
        ))}
      </Stack>
      {payload.spec.openQuestions.length > 0 ? (
        <Stack space="space.050">
          <Text weight="bold">Open questions</Text>
          {payload.spec.openQuestions.map((question, index) => (
            <Text key={`question-${index}`} size="small">
              {`• ${question}`}
            </Text>
          ))}
        </Stack>
      ) : null}
    </Stack>
  );
};

const ContextSection = ({ payload }: { payload: PanelPayload }) => {
  const { context } = payload;
  const lines: string[] = [];
  if (context.parent) lines.push(`Parent ${context.parent.key}: ${context.parent.summary}`);
  for (const link of context.links.slice(0, 5)) lines.push(`${link.key} (${link.relationship}) — ${link.status}`);
  for (const document of context.documents) lines.push(`Document: ${document.title} — ${document.url}`);
  if (context.comments > 0) lines.push(`Comments read: ${context.comments}`);
  if (context.subtasks.length > 0) lines.push(`Existing sub-tasks: ${context.subtasks.map((subtask) => subtask.key).join(', ')}`);
  if (context.attachments > 0) lines.push(`Attachments: ${context.attachments}`);
  if (lines.length === 0) lines.push('No linked work, document or discussion was found for this issue.');

  return (
    <Stack space="space.050">
      <Heading size="small">Context used</Heading>
      {lines.map((line, index) => (
        <Text key={`context-${index}`} size="small" color="color.text.subtle">
          {line}
        </Text>
      ))}
    </Stack>
  );
};

const App = () => {
  const [state, setState] = useState<LoadState>({ loading: true });
  const [options, setOptions] = useState<ApplyOptions>({
    updateAcceptanceCriteria: true,
    createSubtasks: false,
    addLabel: true,
    postComment: true,
  });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [applying, setApplying] = useState(false);
  const [applyOutcome, setApplyOutcome] = useState<{ ok: boolean; lines: string[] } | null>(null);

  const load = useCallback(async () => {
    setState({ loading: true });
    try {
      // The resolver can usually derive the issue from its own context; sending the key
      // as well keeps the panel working if the runtime context shape changes.
      const context = (await view.getContext()) as {
        extension?: { issue?: { key?: string }; platformContext?: { issueKey?: string } };
        platformContext?: { issueKey?: string };
      };
      const issueKey =
        context.extension?.issue?.key ?? context.extension?.platformContext?.issueKey ?? context.platformContext?.issueKey;
      const response = (await invoke('analyze', issueKey ? { issueKey } : undefined)) as PanelResponse;
      if (response.ok && response.data) {
        setOptions(defaultApplyOptions(response.data));
        setState({ loading: false, payload: response.data });
      } else {
        setState({ loading: false, error: response.error ?? 'SpecForge could not analyse this issue.' });
      }
    } catch (error) {
      setState({ loading: false, error: error instanceof Error ? error.message : 'SpecForge could not reach Jira.' });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const payload = state.payload;
  const grouped = useMemo(() => (payload ? groupFindings(payload.report.findings) : { blocking: [], warnings: [], notes: [] }), [payload]);

  const confirmApply = useCallback(async () => {
    if (!payload) return;
    setApplying(true);
    try {
      const response = (await invoke('apply', {
        issueKey: payload.issue.key,
        options,
      })) as ApplyResponse;
      if (response.ok && response.data) {
        setApplyOutcome({ ok: true, lines: applySummary(response.data.result) });
        setOptions(defaultApplyOptions(response.data.panel));
        setState({ loading: false, payload: response.data.panel });
      } else {
        setApplyOutcome({ ok: false, lines: [response.error ?? 'SpecForge could not write to this issue.'] });
      }
    } catch (error) {
      setApplyOutcome({ ok: false, lines: [error instanceof Error ? error.message : 'SpecForge could not write to this issue.'] });
    } finally {
      setApplying(false);
      setConfirmOpen(false);
    }
  }, [options, payload]);

  if (state.loading && !payload) {
    return (
      <Stack space="space.200" alignInline="center">
        <Spinner label="Reading the issue and its context" />
        <Text size="small" color="color.text.subtle">
          Reading the issue, linked work and linked documents…
        </Text>
      </Stack>
    );
  }

  if (state.error && !payload) {
    return (
      <Stack space="space.200">
        <SectionMessage appearance="error" title="SpecForge could not analyse this issue">
          <Stack space="space.100">
            <Text>{state.error}</Text>
            <Button appearance="subtle" onClick={() => void load()}>
              Try again
            </Button>
          </Stack>
        </SectionMessage>
      </Stack>
    );
  }

  if (!payload) return null;

  const proposed = countProposed(payload.spec);
  const subTaskCount = payload.spec.subtasks.length;

  const modalLines: string[] = [];
  if (options.updateAcceptanceCriteria) {
    modalLines.push(`Replace the Acceptance Criteria section with ${payload.spec.acceptanceCriteria.length} criteria (${proposed} proposed).`);
  }
  if (options.createSubtasks) modalLines.push(`Create ${subTaskCount} implementation sub-task(s) under ${payload.issue.key}.`);
  if (options.addLabel) modalLines.push('Add the label specforge-verified.');
  if (options.postComment) modalLines.push('Post a verification comment with the score and the open questions.');

  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <Inline space="space.100" alignBlock="center">
          <Heading size="small">SpecForge</Heading>
          <Lozenge appearance={bandAppearance(payload.report.band)}>{bandLabel(payload.report.band)}</Lozenge>
          <Text weight="bold">{`${payload.report.score}/100`}</Text>
        </Inline>
        <Text size="small" color="color.text.subtle">
          {summaryLine(payload.report)}
        </Text>
        {payload.previousVerification ? (
          <Text size="small" color="color.text.subtle">
            {`Last verification: ${payload.previousVerification.score}/100 on ${verificationAge(payload.previousVerification) ?? 'an earlier date'}`}
          </Text>
        ) : null}
        <ProgressBar value={payload.report.score / 100} ariaLabel="Spec readiness" />
      </Stack>

      {grouped.blocking.length > 0 ? (
        <SectionMessage appearance="warning" title={`${grouped.blocking.length} blocking gap(s)`}>
          <Stack space="space.200">
            {grouped.blocking.map((finding) => (
              <FindingCard key={finding.id} finding={finding} />
            ))}
          </Stack>
        </SectionMessage>
      ) : (
        <SectionMessage appearance="success" title="No blocking gap">
          <Text>Every requirement has an observable outcome and a failure case. This issue can be implemented as written.</Text>
        </SectionMessage>
      )}

      {grouped.warnings.length > 0 ? (
        <Stack space="space.150">
          <Heading size="small">Warnings</Heading>
          <Stack space="space.150">
            {grouped.warnings.map((finding) => (
              <FindingCard key={finding.id} finding={finding} />
            ))}
          </Stack>
        </Stack>
      ) : null}

      {grouped.notes.length > 0 ? (
        <Stack space="space.100">
          <Heading size="small">Notes</Heading>
          {grouped.notes.map((finding) => (
            <Text key={finding.id} size="small" color="color.text.subtle">
              {`${finding.title}: ${finding.summary}`}
            </Text>
          ))}
        </Stack>
      ) : null}

      <SpecList payload={payload} />

      <Stack space="space.100">
        <Heading size="small">Apply the approved spec</Heading>
        <Text size="small" color="color.text.subtle">
          Nothing is written until you confirm in the next step.
        </Text>
        <Checkbox
          name="updateAcceptanceCriteria"
          label={`Replace the Acceptance Criteria section (${payload.spec.acceptanceCriteria.length})`}
          isChecked={options.updateAcceptanceCriteria}
          onChange={(event: unknown) => setOptions({ ...options, updateAcceptanceCriteria: checkedFromEvent(event) })}
        />
        <Checkbox
          name="createSubtasks"
          label={`Create ${subTaskCount} implementation sub-task(s)`}
          isChecked={options.createSubtasks}
          onChange={(event: unknown) => setOptions({ ...options, createSubtasks: checkedFromEvent(event) })}
        />
        <Checkbox
          name="addLabel"
          label="Add label specforge-verified"
          isChecked={options.addLabel}
          onChange={(event: unknown) => setOptions({ ...options, addLabel: checkedFromEvent(event) })}
        />
        <Checkbox
          name="postComment"
          label="Post the verification comment"
          isChecked={options.postComment}
          onChange={(event: unknown) => setOptions({ ...options, postComment: checkedFromEvent(event) })}
        />
        <Inline space="space.100">
          <Button appearance="primary" onClick={() => setConfirmOpen(true)} isDisabled={applying}>
            Review and apply
          </Button>
          <Button appearance="subtle" onClick={() => void load()} isDisabled={applying}>
            Re-run verification
          </Button>
        </Inline>
      </Stack>

      {applyOutcome ? (
        <SectionMessage appearance={applyOutcome.ok ? 'success' : 'error'} title={applyOutcome.ok ? 'Written to Jira' : 'Nothing was written'}>
          <Stack space="space.050">
            {applyOutcome.lines.map((line, index) => (
              <Text key={`apply-${index}`} size="small">
                {`• ${line}`}
              </Text>
            ))}
          </Stack>
        </SectionMessage>
      ) : null}

      <ContextSection payload={payload} />

      <Text size="small" color="color.text.subtle">
        Deterministic rules v1.0.0 · no model call · runs with your Jira permissions
      </Text>

      <ModalTransition>
        {confirmOpen ? (
          <Modal onClose={() => setConfirmOpen(false)} width="medium">
            <ModalHeader>
              <ModalTitle>{`Write the spec to ${payload.issue.key}?`}</ModalTitle>
            </ModalHeader>
            <ModalBody>
              <Stack space="space.100">
                <Text>This changes an issue your team reads. These are the changes:</Text>
                {modalLines.map((line, index) => (
                  <Text key={`modal-${index}`} size="small">
                    {`• ${line}`}
                  </Text>
                ))}
                <Text size="small" color="color.text.subtle">
                  Only the acceptance-criteria section is replaced; the rest of the description is kept.
                </Text>
              </Stack>
            </ModalBody>
            <ModalFooter>
              <Button appearance="subtle" onClick={() => setConfirmOpen(false)} isDisabled={applying}>
                Cancel
              </Button>
              <Button appearance="primary" onClick={() => void confirmApply()} isDisabled={applying}>
                {applying ? 'Writing…' : 'Confirm and write'}
              </Button>
            </ModalFooter>
          </Modal>
        ) : null}
      </ModalTransition>
    </Stack>
  );
};

ForgeReconciler.render(<App />);
