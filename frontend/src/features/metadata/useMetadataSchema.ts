import { useCallback, useEffect, useMemo, useState } from 'react';
import { t, getStoredLocale, formatErrorMessage } from '../../lib/i18n';
import { api } from '../../lib/api';
import type { FileMetadataResponse, MetadataField } from '../../lib/types';

type MetadataHookState = {
  fields: MetadataField[];
  values: Record<string, unknown>;
  completeness: FileMetadataResponse['completeness'];
  loading: boolean;
  saving: boolean;
  error: string | null;
  save: (nextValues: Record<string, unknown>) => Promise<FileMetadataResponse | null>;
  reload: () => Promise<void>;
};

function toValueMap(response: FileMetadataResponse): Record<string, unknown> {
  const map: Record<string, unknown> = {};
  for (const entry of response.values ?? []) {
    map[entry.fieldKey] = entry.value;
  }
  return map;
}

export function useMetadataSchema(
  fileId: string | null | undefined,
  workspaceId: string | null | undefined,
): MetadataHookState {
  const [fields, setFields] = useState<MetadataField[]>([]);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [completeness, setCompleteness] = useState<FileMetadataResponse['completeness']>({
    requiredTotal: 0,
    requiredFilled: 0,
  });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!fileId || !workspaceId) {
      setFields([]);
      setValues({});
      setCompleteness({ requiredTotal: 0, requiredFilled: 0 });
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [schemaRes, valuesRes] = await Promise.all([
        api.get(`/workspaces/${workspaceId}/metadata-schema`),
        api.get(`/files/${fileId}/metadata`),
      ]);
      const schemaPayload = schemaRes.data?.data ?? schemaRes.data;
      const valuesPayload = valuesRes.data?.data ?? valuesRes.data;
      const nextFields = (schemaPayload?.fields ?? []) as MetadataField[];
      const nextResponse = valuesPayload as FileMetadataResponse;
      setFields(
        [...nextFields].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)),
      );
      setValues(toValueMap(nextResponse));
      setCompleteness(
        nextResponse?.completeness ?? { requiredTotal: 0, requiredFilled: 0 },
      );
    } catch (err) {
      setError(formatErrorMessage(err, getStoredLocale()) || t(getStoredLocale(), 'presetUi.metadataLoadFailed'));
    } finally {
      setLoading(false);
    }
  }, [fileId, workspaceId]);

  useEffect(() => {
    reload().catch(() => undefined);
  }, [reload]);

  const save = useCallback(
    async (nextValues: Record<string, unknown>) => {
      if (!fileId) return null;
      setSaving(true);
      setError(null);
      try {
        const res = await api.put(`/files/${fileId}/metadata`, { values: nextValues });
        const payload = (res.data?.data ?? res.data) as FileMetadataResponse;
        setValues(toValueMap(payload));
        setCompleteness(
          payload?.completeness ?? { requiredTotal: 0, requiredFilled: 0 },
        );
        return payload;
      } catch (err) {
        setError(formatErrorMessage(err, getStoredLocale()) || t(getStoredLocale(), 'presetUi.metadataSaveFailed'));
        return null;
      } finally {
        setSaving(false);
      }
    },
    [fileId],
  );

  return useMemo(
    () => ({ fields, values, completeness, loading, saving, error, save, reload }),
    [fields, values, completeness, loading, saving, error, save, reload],
  );
}
