import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CloudDownload, Loader2, RefreshCw, RotateCcw, X } from 'lucide-react';
import { useState } from 'react';

import { api } from '../lib/api';
import type {
  AdminRequestAction,
  MusicRequest,
  QuotaPeriod,
  RequestSettings,
  RequestSettingsResponse,
  RequestState,
} from '../lib/api';
import { formatBytes, formatRelative } from '../lib/format';
import { useI18n } from '../lib/i18n';
import type { MessageKey } from '../lib/i18n';
import { useRefreshRequests, useRequestErrorText } from '../lib/requests';
import { EmptyBlock, ErrorBlock, LoadingBlock } from './Feedback';
import { Field, FormError, Notice, secondaryButtonClass, selectClass } from './Form';
import { RequestBadge } from './RequestControl';
import { RequestRow } from './RequestRow';

const STATES: RequestState[] = [
  'pending_approval',
  'requested',
  'processing',
  'failed',
  'available',
  'rejected',
  'cancelled',
];

const ACTIONS: Partial<Record<RequestState, AdminRequestAction[]>> = {
  pending_approval: ['approve', 'reject'],
  requested: ['cancel'],
  failed: ['retry', 'cancel'],
};

const ACTION_ICONS = { approve: Check, reject: X, retry: RotateCcw, cancel: X };

const actionClass =
  'inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-xs font-medium text-text transition-colors hover:border-border-strong hover:bg-surface-3 disabled:cursor-not-allowed disabled:opacity-40';

export function AdminRequests() {
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <RequestQueue />
      <RequestSettingsPanel />
    </div>
  );
}

function RequestQueue() {
  const { t } = useI18n();
  const errorText = useRequestErrorText();
  const refresh = useRefreshRequests();
  const [filter, setFilter] = useState<RequestState | ''>('');
  const query = useQuery({
    queryKey: ['admin', 'requests', 'list', filter],
    queryFn: () => api.adminRequests(filter),
    refetchInterval: 10_000,
  });
  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: AdminRequestAction }) =>
      api.adminRequestAction(id, action),
    onSettled: refresh,
  });

  const run = (request: MusicRequest, action: AdminRequestAction) => {
    if (
      action === 'cancel' &&
      !window.confirm(t('admin.requests.cancelConfirm', { title: request.title }))
    ) {
      return;
    }
    act.mutate({ id: request.id, action });
  };

  return (
    <section className="space-y-3">
      <select
        aria-label={t('admin.requests.filter')}
        className={`${selectClass} max-w-64`}
        value={filter}
        onChange={(event) => setFilter(event.target.value as RequestState | '')}
      >
        <option value="">{t('admin.requests.all')}</option>
        {STATES.map((state) => (
          <option key={state} value={state}>
            {`${t(`requests.state.${state}` as MessageKey)} (${query.data?.counts[state] ?? 0})`}
          </option>
        ))}
      </select>

      {act.isError ? <Notice variant="error">{errorText(act.error)}</Notice> : null}

      {query.isLoading ? (
        <LoadingBlock label={t('requests.loading')} />
      ) : query.isError ? (
        <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data?.requests.length === 0 ? (
        <EmptyBlock
          title={t('admin.requests.emptyTitle')}
          icon={<CloudDownload className="size-5" />}
        />
      ) : (
        <ul className="space-y-2">
          {query.data?.requests.map((request) => (
            <RequestRow
              key={request.id}
              title={request.title}
              details={[
                request.artist,
                request.year,
                request.release_type,
                formatRelative(request.updated_at),
              ]}
              artworkUrl={request.artwork_url}
              note={
                <>
                  {request.requested_by?.length
                    ? t('admin.requests.by', { names: request.requested_by.join(', ') })
                    : null}
                  {request.error_code ? (
                    <span className="block text-danger">
                      {errorText(request.error_code)}
                      {request.error_detail ? ` (${request.error_detail})` : ''}
                    </span>
                  ) : null}
                </>
              }
            >
              <RequestBadge state={request.state} progress={request.progress} />
              {(ACTIONS[request.state] ?? []).map((action) => {
                const Icon = ACTION_ICONS[action];
                return (
                  <button
                    key={action}
                    type="button"
                    className={actionClass}
                    disabled={act.isPending}
                    onClick={() => run(request, action)}
                  >
                    <Icon className="size-3.5" />
                    {t(`admin.requests.${action}` as MessageKey)}
                  </button>
                );
              })}
            </RequestRow>
          ))}
        </ul>
      )}
    </section>
  );
}

function RequestSettingsPanel() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const refresh = useRefreshRequests();
  const settingsKey = ['admin', 'requestSettings'];
  const lidarr = useQuery({
    queryKey: ['admin', 'lidarr'],
    queryFn: api.lidarrStatus,
    staleTime: 60_000,
  });
  const query = useQuery({ queryKey: settingsKey, queryFn: api.requestSettings });
  const save = useMutation({
    mutationKey: settingsKey,
    mutationFn: api.putRequestSettings,
    // Chaque envoi contient tous les réglages : ils doivent arriver dans l'ordre.
    scope: { id: 'requestSettings' },
    onSettled: () => {
      // Le dernier envoi relit le serveur : confirme le choix, ou l'annule en cas d'échec.
      if (queryClient.isMutating({ mutationKey: settingsKey }) > 1) return;
      void queryClient.invalidateQueries({ queryKey: settingsKey });
      void refresh();
    },
  });

  const status = lidarr.data;
  const settings = query.data?.settings;
  const forced = query.data?.admin_only_forced ?? false;
  const update = (patch: Partial<RequestSettings>) => {
    // Part du cache et non du rendu : deux changements rapprochés ne s'effacent pas.
    const current = queryClient.getQueryData<RequestSettingsResponse>(settingsKey);
    if (!current) return;
    const next = { ...current.settings, ...patch };
    void queryClient.cancelQueries({ queryKey: settingsKey });
    queryClient.setQueryData<RequestSettingsResponse>(settingsKey, { ...current, settings: next });
    save.mutate(next);
  };

  const profileSelect = (
    key: 'quality_profile_id' | 'metadata_profile_id',
    label: string,
    options: Array<{ id: number; name: string }> = [],
  ) => {
    const value = settings?.[key] ?? null;
    return (
      <Field label={label}>
        <select
          className={selectClass}
          value={value ?? ''}
          onChange={(event) =>
            update({ [key]: event.target.value === '' ? null : Number(event.target.value) })
          }
        >
          <option value="">{t('admin.requests.lidarrDefault')}</option>
          {value !== null && !options.some((option) => option.id === value) ? (
            <option value={value}>{`#${value}`}</option>
          ) : null}
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </select>
      </Field>
    );
  };

  const folders = status?.root_folders ?? [];

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-surface p-4">
      <h2 className="text-base font-semibold tracking-tight">{t('admin.requests.settings')}</h2>

      {lidarr.isFetching ? (
        <p role="status" className="flex items-center gap-2 text-xs text-muted">
          <Loader2 className="size-3.5 animate-spin" />
          {t('admin.requests.testing')}
        </p>
      ) : lidarr.isError ? (
        <FormError error={lidarr.error} />
      ) : status?.ok ? (
        <Notice variant="success">
          {t('admin.requests.connected', {
            version: status.version ?? '',
            count: status.queue_count ?? 0,
          })}
        </Notice>
      ) : status?.configured ? (
        <Notice variant="error">
          {t('admin.requests.connectionFailed', { error: status.error ?? '' })}
        </Notice>
      ) : (
        <Notice>{t('requests.notConfiguredAdmin')}</Notice>
      )}
      <button
        type="button"
        className={secondaryButtonClass}
        disabled={lidarr.isFetching}
        onClick={() => void lidarr.refetch()}
      >
        <RefreshCw className="size-4" />
        {t('admin.requests.test')}
      </button>

      {query.isError ? <FormError error={query.error} /> : null}
      {save.isError ? <FormError error={save.error} /> : null}

      {settings ? (
        <div className="space-y-4 border-t border-border pt-4">
          <Toggle
            label={t('admin.requests.requireApproval')}
            hint={t('admin.requests.requireApprovalHint')}
            checked={settings.require_approval}
            onChange={(require_approval) => update({ require_approval })}
          />
          <Toggle
            label={t('admin.requests.adminOnly')}
            hint={t(forced ? 'admin.requests.adminOnlyForced' : 'admin.requests.adminOnlyHint')}
            checked={settings.admin_only}
            disabled={forced}
            onChange={(admin_only) => update({ admin_only })}
          />
          <Field label={t('admin.requests.quotaPeriod')} hint={t('admin.requests.quotaPeriodHint')}>
            <select
              className={selectClass}
              value={settings.quota_period}
              onChange={(event) => update({ quota_period: event.target.value as QuotaPeriod })}
            >
              {(['active', 'day', 'week'] as const).map((period) => (
                <option key={period} value={period}>
                  {t(`admin.requests.quota.${period}` as MessageKey)}
                </option>
              ))}
            </select>
          </Field>
          {profileSelect('quality_profile_id', t('admin.requests.quality'), status?.quality_profiles)}
          {profileSelect(
            'metadata_profile_id',
            t('admin.requests.metadata'),
            status?.metadata_profiles,
          )}
          <Field label={t('admin.requests.rootFolder')} hint={t('admin.requests.newArtistsOnly')}>
            <select
              className={selectClass}
              value={settings.root_folder ?? ''}
              onChange={(event) => update({ root_folder: event.target.value || null })}
            >
              <option value="">{t('admin.requests.lidarrDefault')}</option>
              {settings.root_folder && !folders.some((item) => item.path === settings.root_folder) ? (
                <option value={settings.root_folder}>{settings.root_folder}</option>
              ) : null}
              {folders.map((folder) => (
                <option key={folder.path} value={folder.path} disabled={!folder.accessible}>
                  {folder.free_space === null
                    ? folder.path
                    : `${folder.path} (${t('admin.requests.freeSpace', { size: formatBytes(folder.free_space) })})`}
                </option>
              ))}
            </select>
          </Field>
        </div>
      ) : null}
    </section>
  );
}

function Toggle({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-start justify-between gap-3">
      <span>
        <span className="block text-sm font-medium text-text">{label}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-muted">{hint}</span>
      </span>
      <input
        type="checkbox"
        className="mt-0.5 size-4 shrink-0 accent-accent"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}
