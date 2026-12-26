import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Ban,
  Check,
  CloudDownload,
  Copy,
  Database,
  FolderInput,
  HardDrive,
  KeyRound,
  Loader2,
  Pencil,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Search,
  Server,
  Shield,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import { AdminImports } from '../components/AdminImports';
import { AdminRequests } from '../components/AdminRequests';
import { EmptyBlock, ErrorBlock, LoadingBlock, PageHeader } from '../components/Feedback';
import {
  Field,
  FormError,
  Notice,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  selectClass,
  errorMessage,
} from '../components/Form';
import { Modal } from '../components/Modal';
import { api } from '../lib/api';
import type {
  AdminSession,
  AdminUser,
  AuditEntry,
  CreateUserResponse,
  SystemInfo,
} from '../lib/api';
import { useAuthUser } from '../lib/auth';
import { cn, formatBytes, formatDate, formatRelative, formatUptime, initials } from '../lib/format';
import { getLanguage, translate, useI18n } from '../lib/i18n';
import type { MessageKey } from '../lib/i18n';

type AdminTab = 'users' | 'requests' | 'imports' | 'sessions' | 'system' | 'audit';

type NoticeState = { variant: 'success' | 'error' | 'info'; text: string } | null;

const smallActionClass =
  'inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-xs font-medium text-text transition-colors hover:border-border-strong hover:bg-surface-3 disabled:cursor-not-allowed disabled:opacity-40';

function useDebouncedValue<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

// ── Boîte de dialogue mot de passe temporaire ──────────────────────────────

function TemporaryPasswordModal({
  username,
  password,
  onClose,
}: {
  username: string | null;
  password: string | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [password]);

  const copy = async () => {
    if (!password) return;
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Modal
      open={Boolean(password)}
      title={t('admin.tempPassword.title')}
      description={t('admin.tempPassword.description')}
      onClose={onClose}
      size="sm"
      footer={
        <button type="button" onClick={onClose} className={primaryButtonClass}>
          {t('admin.tempPassword.shared')}
        </button>
      }
    >
      <div className="space-y-4">
        <Notice variant="info">
          {username
            ? t('admin.tempPassword.accountNotice', { username })
            : t('admin.tempPassword.genericNotice')}
        </Notice>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border-strong bg-bg px-4 py-3">
          <code className="min-w-0 flex-1 break-all font-mono text-sm text-accent select-all">
            {password}
          </code>
          <button
            type="button"
            onClick={() => void copy()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-xs font-medium text-text transition-colors hover:border-border-strong"
          >
            {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
            {copied ? t('admin.tempPassword.copied') : t('admin.tempPassword.copy')}
          </button>
        </div>
      </div>
    </Modal>
  );
}

// ── Création d'utilisateur ──────────────────────────────────────────────────

function CreateUserModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (result: CreateUserResponse) => void;
}) {
  const { t } = useI18n();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('member');
  const [quota, setQuota] = useState('');

  const createMutation = useMutation({
    mutationFn: () =>
      api.admin.createUser({
        username: username.trim(),
        display_name: displayName.trim() || undefined,
        password: password ? password : undefined,
        role,
        request_quota: quota.trim() === '' ? undefined : Number(quota),
      }),
    onSuccess: (result) => {
      onCreated(result);
    },
  });
  const resetCreateMutation = createMutation.reset;

  useEffect(() => {
    if (open) {
      setUsername('');
      setDisplayName('');
      setPassword('');
      setRole('member');
      setQuota('');
      resetCreateMutation();
    }
  }, [open, resetCreateMutation]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (password && password.length < 8) {
      return;
    }
    createMutation.mutate();
  };

  return (
    <Modal
      open={open}
      title={t('admin.createUser.title')}
      description={t('admin.createUser.description')}
      onClose={() => {
        if (!createMutation.isPending) onClose();
      }}
      size="md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={createMutation.isPending}
            className={secondaryButtonClass}
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            form="create-user-form"
            disabled={createMutation.isPending || !username.trim()}
            className={primaryButtonClass}
          >
            {createMutation.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <UserPlus className="size-4" />
            )}
            {t('admin.createUser.submit')}
          </button>
        </>
      }
    >
      <form id="create-user-form" onSubmit={submit} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('auth.username')} hint={t('admin.usernameHint')}>
            <input
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
              minLength={3}
              maxLength={32}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="alice"
              className={inputClass}
            />
          </Field>
          <Field label={t('auth.displayName')} hint={t('auth.optional')}>
            <input
              type="text"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              maxLength={64}
              placeholder="Alice"
              className={inputClass}
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('admin.role')}>
            <select
              value={role}
              onChange={(event) => setRole(event.target.value)}
              className={selectClass}
            >
              <option value="member">{t('admin.member')}</option>
              <option value="admin">{t('admin.administrator')}</option>
            </select>
          </Field>
          <Field label={t('admin.requestQuota')} hint={t('admin.requestQuotaHint')}>
            <input
              type="number"
              min={0}
              value={quota}
              onChange={(event) => setQuota(event.target.value)}
              placeholder={t('admin.unlimited')}
              className={inputClass}
            />
          </Field>
        </div>
        <Field
          label={t('admin.initialPassword')}
          hint={t('admin.initialPasswordHint')}
        >
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            minLength={8}
            autoComplete="new-password"
            placeholder={t('admin.passwordMinPlaceholder')}
            className={inputClass}
          />
        </Field>
        {password && password.length < 8 ? (
          <Notice variant="error">{t('admin.passwordMinNotice')}</Notice>
        ) : null}
        <FormError error={createMutation.error} />
      </form>
    </Modal>
  );
}

// ── Édition d'utilisateur ───────────────────────────────────────────────────

function EditUserModal({
  target,
  onClose,
  onSaved,
}: {
  target: AdminUser | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { t } = useI18n();
  const me = useAuthUser();
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState('member');
  const [quota, setQuota] = useState('');
  const [active, setActive] = useState(true);

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!target) throw new Error(t('admin.missingUser'));
      return api.admin.updateUser(target.id, {
        display_name: displayName.trim(),
        role,
        is_active: active,
        request_quota: quota.trim() === '' ? null : Number(quota),
      });
    },
    onSuccess: () => {
      if (target) onSaved(t('admin.accountUpdated', { username: target.username }));
    },
  });
  const resetUpdateMutation = updateMutation.reset;
  const targetId = target?.id;

  useEffect(() => {
    if (target) {
      setDisplayName(target.display_name ?? '');
      setRole(target.role);
      setQuota(target.request_quota === null ? '' : String(target.request_quota));
      setActive(target.is_active);
      resetUpdateMutation();
    }
    // On ne réinitialise que lorsque l'utilisateur ciblé change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetId]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    updateMutation.mutate();
  };

  const isSelf = target?.id === me.id;

  return (
    <Modal
      open={Boolean(target)}
      title={
        target
          ? t('admin.editUserTitle', { username: target.username })
          : t('admin.editUserFallbackTitle')
      }
      onClose={() => {
        if (!updateMutation.isPending) onClose();
      }}
      size="md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={updateMutation.isPending}
            className={secondaryButtonClass}
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            form="edit-user-form"
            disabled={updateMutation.isPending}
            className={primaryButtonClass}
          >
            {updateMutation.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Pencil className="size-4" />
            )}
            {t('common.save')}
          </button>
        </>
      }
    >
      <form id="edit-user-form" onSubmit={submit} className="space-y-4">
        <Field label={t('auth.displayName')} hint={t('admin.displayNameHintEdit')}>
          <input
            type="text"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            maxLength={64}
            className={inputClass}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('admin.role')}>
            <select
              value={role}
              onChange={(event) => setRole(event.target.value)}
              className={selectClass}
            >
              <option value="member">{t('admin.member')}</option>
              <option value="admin">{t('admin.administrator')}</option>
            </select>
          </Field>
          <Field label={t('admin.requestQuota')} hint={t('admin.requestQuotaHintEdit')}>
            <input
              type="number"
              min={0}
              value={quota}
              onChange={(event) => setQuota(event.target.value)}
              placeholder={t('admin.unlimited')}
              className={inputClass}
            />
          </Field>
        </div>
        <label className="flex items-start justify-between gap-4 rounded-xl border border-border bg-bg/60 p-3.5">
          <span>
            <span className="block text-sm font-medium text-text">{t('admin.accountActive')}</span>
            <span className="mt-0.5 block text-xs text-muted">
              {isSelf
                ? t('admin.accountActiveSelf')
                : t('admin.accountActiveOther')}
            </span>
          </span>
          <input
            type="checkbox"
            checked={active}
            disabled={isSelf}
            onChange={(event) => setActive(event.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-[#c4a7ff] disabled:opacity-40"
          />
        </label>
        <FormError error={updateMutation.error} />
      </form>
    </Modal>
  );
}

// ── Onglet Utilisateurs ─────────────────────────────────────────────────────

function UsersTab() {
  const { t } = useI18n();
  const me = useAuthUser();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<AdminUser | null>(null);
  const [tempPassword, setTempPassword] = useState<{ username: string; password: string } | null>(
    null,
  );
  const [notice, setNotice] = useState<NoticeState>(null);

  const debouncedSearch = useDebouncedValue(search.trim(), 250);

  const query = useQuery({
    queryKey: ['admin', 'users', debouncedSearch, roleFilter, statusFilter],
    queryFn: () =>
      api.admin.users({
        search: debouncedSearch || undefined,
        role: roleFilter || undefined,
        status: statusFilter || undefined,
      }),
    staleTime: 10_000,
  });

  const refreshAdmin = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin'] });
  };

  const resetMutation = useMutation({
    mutationFn: (target: AdminUser) => api.admin.resetPassword(target.id),
    onSuccess: (result, target) => {
      refreshAdmin();
      if (result.temporary_password) {
        setTempPassword({ username: target.username, password: result.temporary_password });
      } else {
        setNotice({
          variant: 'success',
          text: t('admin.resetPasswordSuccess', { username: target.username }),
        });
      }
    },
    onError: (error) => setNotice({ variant: 'error', text: errorMessage(error) }),
  });

  const revokeMutation = useMutation({
    mutationFn: (target: AdminUser) => api.admin.revokeUserSessions(target.id),
    onSuccess: (result, target) => {
      refreshAdmin();
      setNotice({
        variant: 'success',
        text: t(result.revoked === 1 ? 'admin.revokeSessionsSuccess.other' : 'admin.revokeSessionsSuccess.one', {
          count: result.revoked,
          username: target.username,
        }),
      });
    },
    onError: (error) => setNotice({ variant: 'error', text: errorMessage(error) }),
  });

  const toggleActiveMutation = useMutation({
    mutationFn: (target: AdminUser) =>
      api.admin.updateUser(target.id, { is_active: !target.is_active }),
    onSuccess: (_user, target) => {
      refreshAdmin();
      if (target.id === me.id) {
        void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
      }
      setNotice({
        variant: 'success',
        text: t(target.is_active ? 'admin.accountDeactivated' : 'admin.accountReactivated', {
          username: target.username,
        }),
      });
    },
    onError: (error) => setNotice({ variant: 'error', text: errorMessage(error) }),
  });

  const deleteMutation = useMutation({
    mutationFn: (target: AdminUser) => api.admin.deleteUser(target.id),
    onSuccess: (_result, target) => {
      refreshAdmin();
      setNotice({
        variant: 'success',
        text: t('admin.accountDeleted', { username: target.username }),
      });
    },
    onError: (error) => setNotice({ variant: 'error', text: errorMessage(error) }),
  });

  const users = query.data?.users ?? [];
  const busy =
    resetMutation.isPending ||
    revokeMutation.isPending ||
    toggleActiveMutation.isPending ||
    deleteMutation.isPending;

  const handleCreated = (result: CreateUserResponse) => {
    setCreateOpen(false);
    refreshAdmin();
    if (result.temporary_password) {
      setTempPassword({ username: result.user.username, password: result.temporary_password });
    } else {
      setNotice({
        variant: 'success',
        text: t('admin.accountCreated', { username: result.user.username }),
      });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('admin.users.searchPlaceholder')}
            aria-label={t('admin.users.searchAria')}
            className={`${inputClass} py-2 pl-9`}
          />
        </div>
        <select
          value={roleFilter}
          onChange={(event) => setRoleFilter(event.target.value)}
          aria-label={t('admin.users.filterRole')}
          className={`${selectClass} w-auto py-2`}
        >
          <option value="">{t('admin.users.allRoles')}</option>
          <option value="admin">{t('admin.users.administrators')}</option>
          <option value="member">{t('admin.users.members')}</option>
        </select>
        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          aria-label={t('admin.users.filterStatus')}
          className={`${selectClass} w-auto py-2`}
        >
          <option value="">{t('admin.users.allStatuses')}</option>
          <option value="active">{t('admin.users.activeStatus')}</option>
          <option value="inactive">{t('admin.users.inactiveStatus')}</option>
        </select>
        <button
          type="button"
          onClick={() => void query.refetch()}
          disabled={query.isFetching}
          aria-label={t('admin.users.refreshAria')}
          title={t('admin.users.refreshTitle')}
          className={`${smallActionClass} px-2.5 py-2.5`}
        >
          <RefreshCw className={cn('size-4', query.isFetching && 'animate-spin')} />
        </button>
        <button type="button" onClick={() => setCreateOpen(true)} className={primaryButtonClass}>
          <UserPlus className="size-4" />
          {t('admin.users.new')}
        </button>
      </div>

      {notice ? (
        <Notice variant={notice.variant}>
          <div className="flex items-start justify-between gap-3">
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="shrink-0 text-[11px] underline"
            >
              {t('admin.users.closeNotice')}
            </button>
          </div>
        </Notice>
      ) : null}

      {query.isLoading ? <LoadingBlock label={t('admin.users.loading')} /> : null}

      {query.isError ? (
        <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
      ) : null}

      {query.data && users.length === 0 ? (
        <EmptyBlock
          title={t('admin.users.emptyTitle')}
          description={t('admin.users.emptyDescription')}
          icon={<Users className="size-5" />}
        />
      ) : null}

      {users.length > 0 ? (
        <div className="space-y-3">
          {users.map((user) => {
            const isSelf = user.id === me.id;
            const displayName = user.display_name || user.username;
            return (
              <div key={user.id} className="rounded-2xl border border-border bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full border border-border-strong bg-surface-2 font-mono text-xs font-semibold text-accent">
                      {initials(displayName)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="truncate text-sm font-semibold text-text">{displayName}</p>
                        <p className="font-mono text-[11px] text-faint">@{user.username}</p>
                        {isSelf ? (
                          <span className="rounded-md border border-cyan/25 bg-cyan/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-cyan">
                            {t('admin.users.you')}
                          </span>
                        ) : null}
                        <span
                          className={cn(
                            'rounded-md border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider',
                            user.role === 'admin'
                              ? 'border-accent/25 bg-accent/10 text-accent'
                              : 'border-border bg-surface-2 text-muted',
                          )}
                        >
                          {user.role === 'admin' ? t('admin.users.adminBadge') : t('admin.users.memberBadge')}
                        </span>
                        <span
                          className={cn(
                            'rounded-md border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider',
                            user.is_active
                              ? 'border-success/25 bg-success/10 text-success'
                              : 'border-danger/25 bg-danger/10 text-danger',
                          )}
                        >
                          {user.is_active ? t('admin.users.activeBadge') : t('admin.users.inactiveBadge')}
                        </span>
                        {user.must_change_password ? (
                          <span className="rounded-md border border-cyan/25 bg-cyan/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-cyan">
                            {t('admin.users.mustChangePassword')}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1.5 font-mono text-[10px] text-faint">
                        {user.request_quota !== null
                          ? t('admin.users.meta', {
                              created: formatDate(user.created_at),
                              lastLogin: user.last_login_at
                                ? formatDate(user.last_login_at)
                                : t('admin.users.never'),
                              sessions: t(
                                user.session_count === 1
                                  ? 'admin.users.sessionCount.other'
                                  : 'admin.users.sessionCount.one',
                                { count: user.session_count },
                              ),
                              quota: t('admin.users.quota', { quota: user.request_quota }),
                            })
                          : t('admin.users.metaNoQuota', {
                              created: formatDate(user.created_at),
                              lastLogin: user.last_login_at
                                ? formatDate(user.last_login_at)
                                : t('admin.users.never'),
                              sessions: t(
                                user.session_count === 1
                                  ? 'admin.users.sessionCount.other'
                                  : 'admin.users.sessionCount.one',
                                { count: user.session_count },
                              ),
                            })}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditTarget(user)}
                      className={smallActionClass}
                    >
                      <Pencil className="size-3.5" />
                      {t('admin.users.edit')}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            t('admin.users.resetPasswordConfirm', { username: user.username }),
                          )
                        ) {
                          resetMutation.mutate(user);
                        }
                      }}
                      className={smallActionClass}
                    >
                      <KeyRound className="size-3.5 text-accent" />
                      {t('admin.users.resetPassword')}
                    </button>
                    <button
                      type="button"
                      disabled={busy || user.session_count === 0}
                      onClick={() => {
                        if (
                          window.confirm(
                            t('admin.users.revokeSessionsConfirm', { username: user.username }),
                          )
                        ) {
                          revokeMutation.mutate(user);
                        }
                      }}
                      className={smallActionClass}
                    >
                      <RotateCcw className="size-3.5" />
                      {t('admin.users.revokeSessions')}
                    </button>
                    {user.is_active ? (
                      <button
                        type="button"
                        disabled={busy || isSelf}
                        title={isSelf ? t('admin.users.deactivateTitleSelf') : undefined}
                        onClick={() => {
                          if (
                            window.confirm(t('admin.users.deactivateConfirm', { username: user.username }))
                          ) {
                            toggleActiveMutation.mutate(user);
                          }
                        }}
                        className={smallActionClass}
                      >
                        <UserX className="size-3.5" />
                        {t('admin.users.deactivate')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => toggleActiveMutation.mutate(user)}
                        className={smallActionClass}
                      >
                        <UserCheck className="size-3.5 text-success" />
                        {t('admin.users.reactivate')}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy || isSelf}
                      title={isSelf ? t('admin.users.deleteTitleSelf') : undefined}
                      onClick={() => {
                        if (
                          window.confirm(t('admin.users.deleteConfirm', { username: user.username }))
                        ) {
                          deleteMutation.mutate(user);
                        }
                      }}
                      className={`${smallActionClass} hover:border-danger/40 hover:bg-danger/10 hover:text-danger`}
                    >
                      <Trash2 className="size-3.5" />
                      {t('admin.users.delete')}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      <CreateUserModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={handleCreated}
      />

      <EditUserModal
        target={editTarget}
        onClose={() => setEditTarget(null)}
        onSaved={(message) => {
          setEditTarget(null);
          refreshAdmin();
          void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
          setNotice({ variant: 'success', text: message });
        }}
      />

      <TemporaryPasswordModal
        username={tempPassword?.username ?? null}
        password={tempPassword?.password ?? null}
        onClose={() => setTempPassword(null)}
      />
    </div>
  );
}

// ── Onglet Sessions ─────────────────────────────────────────────────────────

function SessionsTab() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<NoticeState>(null);

  const query = useQuery({
    queryKey: ['admin', 'sessions'],
    queryFn: () => api.admin.sessions(),
    staleTime: 10_000,
  });

  const revokeMutation = useMutation({
    mutationFn: (session: AdminSession) => api.admin.revokeSession(session.id),
    onSuccess: (_result, session) => {
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
      setNotice({
        variant: 'success',
        text: t('admin.sessions.revokedNotice', { username: session.username }),
      });
    },
    onError: (error) => setNotice({ variant: 'error', text: errorMessage(error) }),
  });

  const sessions = query.data?.sessions ?? [];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted">
          {t(sessions.length === 1 ? 'admin.sessions.count.other' : 'admin.sessions.count.one', {
            count: sessions.length,
          })}
        </p>
        <button
          type="button"
          onClick={() => void query.refetch()}
          disabled={query.isFetching}
          className={secondaryButtonClass}
        >
          <RefreshCw className={cn('size-4', query.isFetching && 'animate-spin')} />
          {t('common.refresh')}
        </button>
      </div>

      {notice ? <Notice variant={notice.variant}>{notice.text}</Notice> : null}

      {query.isLoading ? <LoadingBlock label={t('admin.sessions.loading')} /> : null}

      {query.isError ? (
        <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
      ) : null}

      {query.data && sessions.length === 0 ? (
        <EmptyBlock
          title={t('admin.sessions.emptyTitle')}
          description={t('admin.sessions.emptyDescription')}
          icon={<Activity className="size-5" />}
        />
      ) : null}

      {sessions.length > 0 ? (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface">
          {sessions.map((session) => (
            <div
              key={session.id}
              className="flex flex-wrap items-center gap-3 border-b border-border/70 px-4 py-3 last:border-b-0"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-text">@{session.username}</p>
                <p className="mt-0.5 font-mono text-[10px] text-faint">
                  {t('admin.sessions.meta', {
                    created: formatDate(session.created_at),
                    lastSeen: formatRelative(session.last_seen_at),
                    expires: formatDate(session.expires_at),
                  })}
                </p>
                <p className="mt-0.5 font-mono text-[10px] text-faint">
                  {session.ip ?? t('admin.sessions.unknownIp')} · {session.user_agent ?? t('admin.sessions.unknownClient')}
                </p>
              </div>
              <button
                type="button"
                disabled={revokeMutation.isPending}
                onClick={() => {
                  if (
                    window.confirm(t('admin.sessions.revokeConfirm', { username: session.username }))
                  ) {
                    revokeMutation.mutate(session);
                  }
                }}
                className={`${smallActionClass} hover:border-danger/40 hover:bg-danger/10 hover:text-danger`}
              >
                <Ban className="size-3.5" />
                {t('admin.sessions.revoke')}
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

// ── Onglet Système ──────────────────────────────────────────────────────────

const CONFIG_ROWS: Array<[key: string, labelKey: MessageKey]> = [
  ['environment', 'admin.system.config.environment'],
  ['bind', 'admin.system.config.bind'],
  ['base_url', 'admin.system.config.base_url'],
  ['database_url', 'admin.system.config.database_url'],
  ['cache_dir', 'admin.system.config.cache_dir'],
  ['secure_cookies', 'admin.system.config.secure_cookies'],
  ['allowed_origins', 'admin.system.config.allowed_origins'],
  ['session_ttl_days', 'admin.system.config.session_ttl_days'],
  ['setup_token_configured', 'admin.system.config.setup_token_configured'],
  ['registration_enabled', 'admin.system.config.registration_enabled'],
  ['requests_admin_only', 'admin.system.config.requests_admin_only'],
  ['navidrome_url', 'admin.system.config.navidrome_url'],
  ['navidrome_service_username', 'admin.system.config.navidrome_service_username'],
  ['navidrome_service_password_configured', 'admin.system.config.navidrome_service_password_configured'],
  ['navidrome_client_name', 'admin.system.config.navidrome_client_name'],
  ['lidarr_url', 'admin.system.config.lidarr_url'],
  ['lidarr_api_key_configured', 'admin.system.config.lidarr_api_key_configured'],
  ['musicbrainz_url', 'admin.system.config.musicbrainz_url'],
  ['musicbrainz_user_agent', 'admin.system.config.musicbrainz_user_agent'],
  ['lrclib_url', 'admin.system.config.lrclib_url'],
  ['staging_dir', 'admin.system.config.staging_dir'],
  ['music_dir', 'admin.system.config.music_dir'],
  ['beets_configured', 'admin.system.config.beets_configured'],
  ['beets_config_configured', 'admin.system.config.beets_config_configured'],
  ['import_max_file_mb', 'admin.system.config.import_max_file_mb'],
];

function renderConfigValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') {
    return translate(getLanguage(), value ? 'admin.system.yes' : 'admin.system.no');
  }
  if (Array.isArray(value)) return value.length > 0 ? value.join(', ') : '—';
  return String(value);
}

function CheckPill({ label, status, detail }: { label: string; status: string; detail?: string | null }) {
  const tone =
    status === 'ok' || status === 'configured'
      ? 'border-success/25 bg-success/10 text-success'
      : status === 'error'
        ? 'border-danger/25 bg-danger/10 text-danger'
        : 'border-border bg-surface-2 text-muted';
  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-text">{label}</p>
        <span
          className={cn(
            'rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider',
            tone,
          )}
        >
          {status}
        </span>
      </div>
      {detail ? <p className="mt-2 break-words font-mono text-[10px] text-faint">{detail}</p> : null}
    </div>
  );
}

function SystemStat({ label, value, icon }: { label: string; value: ReactNode; icon: ReactNode }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <div className="flex items-center gap-2 text-faint">
        {icon}
        <p className="font-mono text-[10px] uppercase tracking-wider">{label}</p>
      </div>
      <p className="mt-2 text-lg font-semibold tracking-tight text-text">{value}</p>
    </div>
  );
}

function SystemTab() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<NoticeState>(null);

  const query = useQuery({
    queryKey: ['admin', 'system'],
    queryFn: api.admin.system,
    staleTime: 5_000,
    refetchInterval: 30_000,
  });

  const clearCacheMutation = useMutation({
    mutationFn: api.admin.clearCache,
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'system'] });
      setNotice({
        variant: 'success',
        text: t('admin.system.cacheCleared', {
          files: result.removed_files,
          size: formatBytes(result.freed_bytes),
        }),
      });
    },
    onError: (error) => setNotice({ variant: 'error', text: errorMessage(error) }),
  });

  const scanMutation = useMutation({
    mutationFn: api.admin.scan,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'system'] });
      setNotice({ variant: 'success', text: t('admin.system.scanRequested') });
    },
    onError: (error) => setNotice({ variant: 'error', text: errorMessage(error) }),
  });

  const reindexMutation = useMutation({
    mutationFn: api.admin.reindexSearch,
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'system'] });
      setNotice({
        variant: 'success',
        text: t('admin.system.searchReindexed', { items: result.stats.items }),
      });
    },
    onError: (error) => setNotice({ variant: 'error', text: errorMessage(error) }),
  });

  if (query.isLoading) return <LoadingBlock label={t('admin.system.loading')} />;

  if (query.isError) {
    return <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />;
  }

  const system: SystemInfo | undefined = query.data;
  if (!system) return null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-xs text-muted">
          <Activity className={cn('size-4', system.status === 'ok' ? 'text-success' : 'text-danger')} />
          {t('admin.system.overallStatus')}{' '}
          <span className="font-medium text-text">{system.status}</span> · {t('admin.system.phase')}{' '}
          {system.phase} · v{system.version}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
            className={secondaryButtonClass}
          >
            <RefreshCw className={cn('size-4', query.isFetching && 'animate-spin')} />
            {t('common.refresh')}
          </button>
          <button
            type="button"
            disabled={clearCacheMutation.isPending}
            onClick={() => {
              if (window.confirm(t('admin.system.clearCacheConfirm'))) {
                clearCacheMutation.mutate();
              }
            }}
            className={secondaryButtonClass}
          >
            {clearCacheMutation.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Trash2 className="size-4 text-accent" />
            )}
            {t('admin.system.clearCache')}
          </button>
          <button
            type="button"
            disabled={reindexMutation.isPending}
            onClick={() => {
              if (window.confirm(t('admin.system.searchReindexConfirm'))) {
                reindexMutation.mutate();
              }
            }}
            className={secondaryButtonClass}
            title={
              system.search
                ? t('admin.system.searchIndexed', { count: system.search.items })
                : undefined
            }
          >
            {reindexMutation.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Search className="size-4 text-accent" />
            )}
            {t('admin.system.searchReindex')}
          </button>
          <button
            type="button"
            disabled={scanMutation.isPending}
            onClick={() => {
              if (window.confirm(t('admin.system.scanConfirm'))) {
                scanMutation.mutate();
              }
            }}
            className={secondaryButtonClass}
          >
            {scanMutation.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4 text-accent" />
            )}
            {t('admin.system.scan')}
          </button>
        </div>
      </div>

      {notice ? <Notice variant={notice.variant}>{notice.text}</Notice> : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SystemStat
          label={t('admin.system.stat.uptime')}
          value={formatUptime(system.uptime_seconds)}
          icon={<Activity className="size-3.5" />}
        />
        <SystemStat
          label={t('admin.system.stat.users')}
          value={`${system.auth.users_count} (${t('admin.system.adminCount', { count: system.auth.active_admins })})`}
          icon={<Users className="size-3.5" />}
        />
        <SystemStat
          label={t('admin.system.stat.activeSessions')}
          value={system.auth.active_sessions}
          icon={<Shield className="size-3.5" />}
        />
        <SystemStat
          label={t('admin.system.stat.cache')}
          value={t(system.cache.files === 1 ? 'admin.system.cacheFiles.other' : 'admin.system.cacheFiles.one', {
            count: system.cache.files,
            size: formatBytes(system.cache.size_bytes),
          })}
          icon={<HardDrive className="size-3.5" />}
        />
      </div>

      <section>
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold tracking-tight text-text">
          <Server className="size-4 text-accent" />
          {t('admin.system.integrationChecks')}
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <CheckPill label={t('admin.system.sqlite')} status={system.checks.database} />
          <CheckPill
            label="Navidrome"
            status={system.checks.navidrome.status}
            detail={
              system.checks.navidrome.configured
                ? system.checks.navidrome.detail
                : t('admin.system.notConfigured')
            }
          />
          <CheckPill
            label="Lidarr"
            status={system.checks.lidarr.status}
            detail={
              system.checks.lidarr.configured
                ? system.checks.lidarr.detail
                : t('admin.system.notConfigured')
            }
          />
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-surface p-5">
        <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold tracking-tight text-text">
          <Database className="size-4 text-accent" />
          {t('admin.system.effectiveConfig')}
        </h2>
        <dl className="grid gap-x-8 gap-y-2.5 sm:grid-cols-2">
          {CONFIG_ROWS.map(([key, labelKey]) => (
            <div
              key={key}
              className="flex items-baseline justify-between gap-4 border-b border-border/60 pb-2 text-xs last:border-b-0"
            >
              <dt className="shrink-0 text-muted">{t(labelKey)}</dt>
              <dd className="min-w-0 break-all text-right font-mono text-[11px] text-text">
                {renderConfigValue(system.config[key])}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}

// ── Onglet Audit ────────────────────────────────────────────────────────────

function prettyDetails(details: unknown): string | null {
  if (details === null || details === undefined) return null;
  if (typeof details === 'string') return details;
  try {
    return JSON.stringify(details, null, 2);
  } catch {
    return String(details);
  }
}

function AuditTab() {
  const { t } = useI18n();
  const [offset, setOffset] = useState(0);
  const limit = 50;

  const query = useQuery({
    queryKey: ['admin', 'audit', offset],
    queryFn: () => api.admin.audit(limit, offset),
    staleTime: 5_000,
  });

  const entries: AuditEntry[] = query.data?.entries ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-xs text-muted">
          <ScrollText className="size-4 text-accent" />
          {t('admin.audit.range', {
            from: offset + (entries.length > 0 ? 1 : 0),
            to: offset + entries.length,
          })}
        </p>
        <button
          type="button"
          onClick={() => void query.refetch()}
          disabled={query.isFetching}
          className={secondaryButtonClass}
        >
          <RefreshCw className={cn('size-4', query.isFetching && 'animate-spin')} />
          {t('common.refresh')}
        </button>
      </div>

      {query.isLoading ? <LoadingBlock label={t('admin.audit.loading')} /> : null}

      {query.isError ? (
        <ErrorBlock error={query.error} onRetry={() => void query.refetch()} />
      ) : null}

      {query.data && entries.length === 0 ? (
        <EmptyBlock
          title={t('admin.audit.emptyTitle')}
          description={t('admin.audit.emptyDescription')}
          icon={<ScrollText className="size-5" />}
        />
      ) : null}

      {entries.length > 0 ? (
        <div className="space-y-2.5">
          {entries.map((entry) => {
            const details = prettyDetails(entry.details);
            const danger =
              entry.action.includes('failed') ||
              entry.action.includes('invalid') ||
              entry.action.includes('delete') ||
              entry.action.includes('disable');
            return (
              <div key={entry.id} className="rounded-2xl border border-border bg-surface p-4">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                  <span
                    className={cn(
                      'rounded-md border px-2 py-0.5 font-mono text-[10px] tracking-wide',
                      danger
                        ? 'border-danger/25 bg-danger/10 text-danger'
                        : 'border-border bg-surface-2 text-text',
                    )}
                  >
                    {entry.action}
                  </span>
                  <span className="text-xs font-medium text-text">
                    {entry.actor_username ? `@${entry.actor_username}` : t('admin.audit.systemActor')}
                  </span>
                  {entry.target ? (
                    <span className="truncate font-mono text-[10px] text-muted">
                      → {entry.target}
                    </span>
                  ) : null}
                  <span className="ml-auto font-mono text-[10px] text-faint">
                    {formatDate(entry.created_at)}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-faint">
                  <span>#{entry.id}</span>
                  {entry.ip ? <span>{entry.ip}</span> : null}
                </div>
                {details ? (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-[11px] text-muted hover:text-text">
                      {t('admin.audit.details')}
                    </summary>
                    <pre className="mt-2 max-h-48 overflow-auto rounded-xl border border-border bg-bg p-3 font-mono text-[10px] leading-relaxed text-muted">
                      {details}
                    </pre>
                  </details>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          disabled={offset === 0}
          onClick={() => setOffset((value) => Math.max(0, value - limit))}
          className={secondaryButtonClass}
        >
          {t('common.previous')}
        </button>
        <span className="font-mono text-[11px] text-faint">{t('admin.audit.offset', { offset })}</span>
        <button
          type="button"
          disabled={entries.length < limit}
          onClick={() => setOffset((value) => value + limit)}
          className={secondaryButtonClass}
        >
          {t('common.next')}
        </button>
      </div>
    </div>
  );
}

// ── Écran Admin ─────────────────────────────────────────────────────────────

export function AdminScreen() {
  const { t } = useI18n();
  const user = useAuthUser();
  const [tab, setTab] = useState<AdminTab>('users');

  if (user.role !== 'admin') {
    return (
      <div>
        <PageHeader eyebrow={t('admin.eyebrow')} title={t('admin.accessDenied')} />
        <Notice variant="error">{t('admin.restricted')}</Notice>
      </div>
    );
  }

  const tabs: Array<{ id: AdminTab; label: string; icon: typeof Users }> = [
    { id: 'users', label: t('admin.tab.users'), icon: Users },
    { id: 'requests', label: t('admin.tab.requests'), icon: CloudDownload },
    { id: 'imports', label: t('admin.tab.imports'), icon: FolderInput },
    { id: 'sessions', label: t('admin.tab.sessions'), icon: Activity },
    { id: 'system', label: t('admin.tab.system'), icon: Server },
    { id: 'audit', label: t('admin.tab.audit'), icon: ScrollText },
  ];

  return (
    <div>
      <PageHeader
        eyebrow={t('admin.eyebrow')}
        title={t('admin.title')}
        subtitle={t('admin.subtitle')}
        actions={
          <span className="inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent/10 px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider text-accent">
            <ShieldAlert className="size-3.5" />
            Admin
          </span>
        }
      />

      <div className="mb-6 flex flex-wrap gap-1.5 rounded-2xl border border-border bg-surface p-1.5">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            aria-pressed={tab === id}
            className={cn(
              'inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors sm:flex-none',
              tab === id
                ? 'bg-surface-3 text-text ring-1 ring-border-strong'
                : 'text-muted hover:bg-surface-2 hover:text-text',
            )}
          >
            <Icon className={cn('size-4', tab === id ? 'text-accent' : 'text-faint')} />
            {label}
          </button>
        ))}
      </div>

      {tab === 'users' ? <UsersTab /> : null}
      {tab === 'requests' ? <AdminRequests /> : null}
      {tab === 'imports' ? <AdminImports /> : null}
      {tab === 'sessions' ? <SessionsTab /> : null}
      {tab === 'system' ? <SystemTab /> : null}
      {tab === 'audit' ? <AuditTab /> : null}
    </div>
  );
}
