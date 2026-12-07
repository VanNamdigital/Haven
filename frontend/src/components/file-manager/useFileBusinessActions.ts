import { t, useI18n } from '../../lib/i18n';
import { presetWorkflowLabel } from '../../lib/cdeLabels';


import { useDialog, useToast } from '../AppFeedback';
import type { FileItem, Transmittal, WorkflowTemplate } from '../../lib/types';
import { api } from '../../lib/api';
import { unwrapListPayload } from '../../lib/pagination';
import type { ResolvedPreset } from '../../features/presets/presetTypes';

import { type FileManagerActionSelection, type FileManagerBusinessAction, type FileManagerBusinessActionId } from '../../capabilities/actionRegistry';

export function useFileBusinessActions({ workspaceId, workspacePreset, getAvailableBusinessActions, handleVersions, setActionError, onRefresh }: { workspaceId: string | null; workspacePreset?: ResolvedPreset | null; getAvailableBusinessActions: (selection: readonly FileManagerActionSelection[]) => readonly FileManagerBusinessAction[]; handleVersions: (file: FileItem) => Promise<void>; setActionError: (error: string | null) => void; onRefresh: () => void; }) {
  const { locale } = useI18n();
  const dialog = useDialog();
  const { showToast } = useToast();
  const isBusinessActionAvailable = (
    actionId: FileManagerBusinessActionId,
    selection: readonly FileManagerActionSelection[],
  ): boolean => getAvailableBusinessActions(selection).some((action) => action.id === actionId);

  const handleStartWorkflow = async (file: FileItem, versionId: string): Promise<void> => {
    if (!workspaceId) return;
    if (!isBusinessActionAvailable('start-workflow', [file])) {
      const message = t(locale, 'cde.workflowPermissionHint');
      setActionError(message);
      showToast({ tone: 'info', title: t(locale, 'cde.workflowUnavailable'), message });
      return;
    }

    setActionError(null);
    try {
      const templatesRes = await api.get('/workflow-templates', { params: { workspaceId } });
      const templates = unwrapListPayload<WorkflowTemplate>(templatesRes.data).filter(
        (template) => template.isActive,
      );
      const state = file.stateKey ?? file.state_key ?? workspacePreset?.lifecycleStates[0]?.key;
      const presetWorkflows = versionId === file.currentVersionId
        ? (workspacePreset?.approvalWorkflows ?? []).filter((workflow) => {
            const edges = workspacePreset?.lifecycleTransitions.filter((edge) => edge.guards?.some((guard) => guard.type === 'approval_complete' && guard.config.workflowKey === workflow.key)) ?? [];
            return edges.length === 0 || edges.some((edge) => edge.from === state);
          })
        : [];

      if (templates.length === 0 && presetWorkflows.length === 0) {
        showToast({
          tone: 'error',
          title: t(locale, 'cde.noActiveWorkflowTemplate'),
          message: t(locale, 'cde.createAnApprovalWorkflowTemplateBeforeSubmittingThisVersion'),
        });
        return;
      }

      const values = await dialog.prompt({
        title: t(locale, 'cde.submitVersionForApproval'),
        description:
          t(locale, 'cde.workflowSubmitHint'),
        submitLabel: t(locale, 'cde.submitForApproval'),
        fields: [
          {
            name: 'workflowTemplateId',
            label: t(locale, 'transmittal.workflow'),
            type: 'select',
            required: true,
            defaultValue: presetWorkflows[0] ? `preset:${presetWorkflows[0].key}` : templates[0]?.id,
            options: [...presetWorkflows.map((workflow) => ({ value: `preset:${workflow.key}`, label: t(locale, 'cde.presetWorkflowOption', presetWorkflowLabel(locale, workflow, workspacePreset?.i18n), workflow.steps.length) })), ...templates.map((template) => ({
              value: template.id,
              label: t(locale, 'cde.workflowOption', template.name, template.steps.length),
            }))],
          },
          {
            name: 'comment',
            label: t(locale, 'cde.customWorkflowNote'),
            type: 'textarea',
            placeholder: t(locale, 'cde.notesAreUsedByCustomWorkflowsPresetApprovalsReviewADocumentSnapshot'),
          },
        ],
      });

      if (!values?.workflowTemplateId) return;
      const presetWorkflow = presetWorkflows.find((workflow) => `preset:${workflow.key}` === values.workflowTemplateId);
      if (presetWorkflow) {
        await api.post(`/files/${file.id}/approvals/${encodeURIComponent(presetWorkflow.key)}/start`, { expectedFileVersionId: versionId });
      } else {
        await api.post(`/files/${versionId}/workflows/start`, {
          workspaceId,
          workflowTemplateId: values.workflowTemplateId,
          comment: values.comment?.trim() || undefined,
        });
      }

      showToast({ tone: 'success', title: t(locale, 'cde.workflowStarted'), message: file.name });
      await handleVersions(file);
      onRefresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : t(locale, 'cde.failedToStartWorkflow');
      setActionError(message);
      showToast({ tone: 'error', title: t(locale, 'cde.workflowSubmitFailed'), message });
    }
  };

  const handleCreateTransmittal = async (selection: readonly FileItem[]): Promise<void> => {
    if (!workspaceId || selection.length === 0) return;

    const values = await dialog.prompt({
      title: t(locale, 'transmittal.create'),
      description: t(locale, 'cde.transmittalDraftHint', selection.length),
      submitLabel: t(locale, 'cde.createDraft'),
      fields: [
        {
          name: 'title',
          label: t(locale, 'cde.title'),
          required: true,
          defaultValue:
            selection.length === 1
              ? t(locale, 'cde.transmittal0', selection[0].name)
              : t(locale, 'cde.transmittal0', t(locale, 'cde.filesCount', selection.length)),
        },
        {
          name: 'type',
          label: t(locale, 'transmittal.type'),
          type: 'select',
          required: true,
          defaultValue: 'document_transmittal',
          options: [
            { value: 'document_transmittal', label: t(locale, 'transmittal.typeDocumentTransmittal') },
            { value: 'shop_drawing', label: t(locale, 'transmittal.typeShopDrawing') },
            { value: 'material_submittal', label: t(locale, 'transmittal.typeMaterialSubmittal') },
            { value: 'rfi', label: t(locale, 'transmittal.typeRfi') },
          ],
        },
        {
          name: 'purpose',
          label: t(locale, 'transmittal.purpose'),
          type: 'select',
          required: true,
          defaultValue: 'for_review',
          options: [
            { value: 'for_review', label: t(locale, 'transmittal.purposeForReview') },
            { value: 'for_approval', label: t(locale, 'transmittal.purposeForApproval') },
            { value: 'for_information', label: t(locale, 'transmittal.responseForInformation') },
            { value: 'for_construction', label: t(locale, 'transmittal.purposeForConstruction') },
            { value: 'for_record', label: t(locale, 'transmittal.purposeForRecord') },
          ],
        },
        {
          name: 'description',
          label: t(locale, 'transmittal.description'),
          type: 'textarea',
          placeholder: t(locale, 'cde.optionalNoteForRecipients'),
        },
      ],
    });
    const title = values?.title.trim();
    if (!title || !values) return;

    setActionError(null);
    try {
      const response = await api.post('/transmittals', {
        workspaceId,
        title,
        type: values.type,
        purpose: values.purpose,
        ...(values.description.trim() ? { description: values.description.trim() } : {}),
      });
      const transmittal = (response.data?.data ?? response.data) as Transmittal;
      if (!transmittal.id) {
        throw new Error(t(locale, 'cde.theDraftTransmittalDidNotReturnAnIdentifier'));
      }

      const documentResults = await Promise.allSettled(
        selection.map((file) =>
          api.post(`/transmittals/${transmittal.id}/documents`, {
            fileId: file.id,
            ...(file.currentVersionId ? { fileVersionId: file.currentVersionId } : {}),
          }),
        ),
      );
      const failedDocuments = documentResults.filter((result) => result.status === 'rejected');
      if (failedDocuments.length > 0) {
        const message = t(locale, 'cde.transmittalPartialFailure', failedDocuments.length);
        setActionError(message);
        showToast({ tone: 'info', title: t(locale, 'cde.draftTransmittalCreated'), message });
      } else {
        showToast({
          tone: 'success',
          title: t(locale, 'cde.draftTransmittalCreated'),
          message: t(locale, 'cde.filesAdded', selection.length),
        });
      }
      onRefresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : t(locale, 'cde.failedToCreateTransmittal');
      setActionError(message);
      showToast({ tone: 'error', title: t(locale, 'cde.transmittalFailed'), message });
    }
  };

  const handleCreateIssue = async (file: FileItem): Promise<void> => {
    const values = await dialog.prompt({
      title: t(locale, 'cde.createIssue'),
      description: t(locale, 'cde.createATrackedIssueFor0', file.name),
      submitLabel: t(locale, 'cde.create'),
      fields: [
        { name: 'title', label: t(locale, 'cde.title'), required: true },
        { name: 'description', label: t(locale, 'transmittal.description'), type: 'textarea', required: true },
      ],
    });
    const title = values?.title.trim();
    const description = values?.description.trim();
    if (!title || !description) return;

    setActionError(null);
    try {
      await api.post('/issues', {
        workspaceId: file.workspaceId,
        targetType: 'file',
        targetId: file.id,
        title,
        description,
      });
      showToast({ tone: 'success', title: t(locale, 'cde.issueCreated'), message: file.name });
      onRefresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : t(locale, 'cde.failedToCreateIssue');
      setActionError(message);
      showToast({ tone: 'error', title: t(locale, 'cde.issueFailed'), message });
    }
  };

  const handleBusinessAction = async (
    actionId: FileManagerBusinessActionId,
    selection: readonly FileItem[],
  ): Promise<void> => {
    if (!isBusinessActionAvailable(actionId, selection)) {
      const message = t(locale, 'cde.businessActionUnavailable');
      setActionError(message);
      return;
    }

    switch (actionId) {
      case 'start-workflow': {
        const file = selection[0];
        if (file?.currentVersionId) {
          await handleStartWorkflow(file, file.currentVersionId);
        }
        return;
      }
      case 'create-transmittal':
        await handleCreateTransmittal(selection);
        return;
      case 'create-issue': {
        const file = selection[0];
        if (file) await handleCreateIssue(file);
        return;
      }
    }
  };

  return { handleStartWorkflow, handleBusinessAction, isBusinessActionAvailable };
}
