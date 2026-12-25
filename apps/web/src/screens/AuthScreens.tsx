import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Check,
  KeyRound,
  Loader2,
  LockKeyhole,
  LogOut,
  Radio,
  Shield,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import { FormError, Field, Notice, inputClass, primaryButtonClass } from '../components/Form';
import { ApiError, api } from '../lib/api';
import type { PublicConfig, User } from '../lib/api';
import { clearUserCache } from '../lib/cache';
import { useI18n } from '../lib/i18n';
import { useLogout } from '../lib/logout';

type AuthMode = 'setup' | 'login' | 'password';

function AuthShell({
  config,
  mode,
  title,
  subtitle,
  children,
  footer,
}: {
  config?: PublicConfig;
  mode: AuthMode;
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { language, setLanguage, t } = useI18n();
  const copy = {
    setup: {
      kicker: t('auth.modeSetupKicker'),
      title: t('auth.modeSetupTitle'),
      text: t('auth.modeSetupText'),
    },
    login: {
      kicker: t('auth.modeLoginKicker'),
      title: t('auth.modeLoginTitle'),
      text: t('auth.modeLoginText'),
    },
    password: {
      kicker: t('auth.modePasswordKicker'),
      title: t('auth.modePasswordTitle'),
      text: t('auth.modePasswordText'),
    },
  }[mode];
  const statusLabel =
    mode === 'setup'
      ? t('auth.statusInstall')
      : mode === 'login'
        ? t('auth.statusLocked')
        : t('auth.statusUpdate');

  return (
    <div className="relative min-h-screen overflow-hidden bg-bg text-text">
      <div className="bg-grid pointer-events-none absolute inset-0 opacity-30" />
      <div className="pointer-events-none absolute -top-48 left-1/2 h-[30rem] w-[52rem] -translate-x-1/2 rounded-full bg-accent/10 blur-3xl" />

      <div className="relative mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 py-6 sm:px-6 md:px-8">
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl border border-border-strong bg-surface">
              <span className="font-mono text-lg font-bold text-accent">7</span>
            </span>
            <span>
              <span className="block text-sm font-semibold tracking-tight">7MI</span>
              <span className="block text-xs text-faint">{t('auth.tagline')}</span>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div
              className="flex items-center rounded-full border border-border bg-surface p-0.5 font-mono text-[10px] uppercase tracking-wider"
              role="group"
              aria-label={t('settings.languageLabel')}
            >
              {(['en', 'fr'] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setLanguage(lang)}
                  aria-pressed={language === lang}
                  className={
                    language === lang
                      ? 'rounded-full bg-surface-3 px-2 py-1 text-accent'
                      : 'rounded-full px-2 py-1 text-muted transition-colors hover:text-text'
                  }
                >
                  {lang}
                </button>
              ))}
            </div>
            <span className="hidden rounded-full border border-border bg-surface px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider text-muted sm:inline">
              {config?.environment ?? 'core'} · v{config?.version ?? '0.1.0'}
            </span>
          </div>
        </header>

        <main className="grid flex-1 items-center gap-10 py-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
          <section className="hidden lg:block">
            <div className="inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent/10 px-3 py-1 font-mono text-[11px] tracking-wide text-accent">
              <Radio className="size-3.5" />
              {t('auth.phaseOne')}
            </div>
            <h1 className="text-balance mt-5 text-4xl font-semibold tracking-tight text-text">
              {copy.title}
            </h1>
            <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-muted">{copy.text}</p>

            <div className="mt-8 rounded-3xl border border-border-strong bg-surface/80 p-4 shadow-2xl">
              <div className="bg-grid rounded-2xl border border-border bg-bg/80 p-4">
                <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-faint">
                  <span>{t('auth.headUnit')}</span>
                  <span className="text-accent">{statusLabel}</span>
                </div>
                <div className="mt-5 flex items-center gap-4">
                  <div className="grid size-20 shrink-0 place-items-center rounded-2xl border border-border-strong bg-surface-2">
                    <span className="font-mono text-3xl font-bold text-accent">7</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-lg font-semibold tracking-tight">
                      {mode === 'setup'
                        ? t('auth.noAccount')
                        : mode === 'login'
                          ? t('auth.sessionRequired')
                          : t('auth.tempPassword')}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      {config?.features.library_backend === 'navidrome_service_account'
                        ? t('auth.navidromeService')
                        : 'Core Rust/Axum'}
                    </p>
                    <div className="mt-3 flex h-1.5 gap-1 overflow-hidden rounded-full">
                      <span className="h-full flex-1 rounded-full bg-accent" />
                      <span className="h-full flex-1 rounded-full bg-accent/45" />
                      <span className="h-full flex-1 rounded-full bg-surface-3" />
                    </div>
                  </div>
                </div>
                <div className="mt-5 grid grid-cols-4 gap-2">
                  {['AUTH', 'SYNC', 'PWA', 'CORE'].map((label, index) => (
                    <div
                      key={label}
                      className={[
                        'rounded-lg border px-2 py-2 text-center font-mono text-[10px] tracking-wider',
                        index === 3
                          ? 'border-success/25 bg-success/10 text-success'
                          : 'border-border bg-surface-2 text-faint',
                      ].join(' ')}
                    >
                      {label}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <ul className="mt-7 grid gap-3 text-sm text-muted">
              {[
                [t('auth.featureLocalAccounts'), t('auth.featureLocalAccountsDetail')],
                [t('auth.featureNavidrome'), t('auth.featureNavidromeDetail')],
                [t('auth.featureIsolation'), t('auth.featureIsolationDetail')],
              ].map(([title, detail]) => (
                <li key={title} className="flex gap-3">
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border border-accent/25 bg-accent/10 text-accent">
                    <Check className="size-3" />
                  </span>
                  <span>
                    <span className="block font-medium text-text">{title}</span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-faint">{detail}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className="mx-auto w-full max-w-md rounded-3xl border border-border bg-surface p-6 shadow-2xl sm:p-8">
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
              <span className="size-1.5 rounded-full bg-accent" />
              {copy.kicker}
            </div>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-text">{title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">{subtitle}</p>
            <div className="mt-6">{children}</div>
            {footer ? <div className="mt-5 border-t border-border pt-4">{footer}</div> : null}
          </section>
        </main>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-[11px] text-faint">
          <span className="inline-flex items-center gap-1.5">
            <Shield className="size-3.5 text-accent" />
            Core Rust/Axum · SQLite · React 19
          </span>
          <span className="font-mono">{t('auth.footerPhase')}</span>
        </footer>
      </div>
    </div>
  );
}

export function SetupScreen({ config }: { config?: PublicConfig }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [setupToken, setSetupToken] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError(t('auth.passwordMinError'));
      return;
    }
    if (password !== confirm) {
      setError(t('auth.passwordMismatch'));
      return;
    }
    setPending(true);
    let created = false;
    try {
      await api.setup({
        setup_token: setupToken.trim(),
        username: username.trim(),
        display_name: displayName.trim() || undefined,
        password,
      });
      created = true;
      const login = await api.login(username.trim(), password);
      clearUserCache(queryClient);
      queryClient.setQueryData(['auth', 'me'], login.user);
      void queryClient.invalidateQueries({ queryKey: ['app', 'config'] });
    } catch (submitError) {
      if (created) {
        void queryClient.invalidateQueries({ queryKey: ['app', 'config'] });
        setError(t('auth.setupCreatedLoginFailed'));
      } else {
        setError(submitError);
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthShell
      config={config}
      mode="setup"
      title={t('auth.setupTitle')}
      subtitle={t('auth.setupSubtitle')}
      footer={
        <p className="text-xs leading-relaxed text-faint">{t('auth.setupFooter')}</p>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label={t('auth.setupTokenLabel')} hint={t('auth.setupTokenHint')}>
          <div className="relative">
            <KeyRound className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
            <input
              type="password"
              value={setupToken}
              onChange={(event) => setSetupToken(event.target.value)}
              required
              autoComplete="off"
              placeholder={t('auth.secretTokenPlaceholder')}
              className={`${inputClass} pl-9`}
            />
          </div>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('auth.username')}>
            <input
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
              minLength={3}
              maxLength={32}
              autoComplete="username"
              placeholder="admin"
              pattern="[A-Za-z0-9._\-]+"
              className={inputClass}
            />
          </Field>
          <Field label={t('auth.displayName')} hint={t('auth.optional')}>
            <input
              type="text"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              maxLength={64}
              autoComplete="name"
              placeholder={t('auth.adminPlaceholder')}
              className={inputClass}
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('auth.password')} hint={t('auth.passwordHint')}>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="••••••••"
              className={inputClass}
            />
          </Field>
          <Field label={t('auth.confirm')}>
            <input
              type="password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="••••••••"
              className={inputClass}
            />
          </Field>
        </div>
        <FormError error={error} />
        <button type="submit" disabled={pending} className={`${primaryButtonClass} w-full`}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />}
          {t('auth.createAccount')}
          {!pending ? <ArrowRight className="size-4" /> : null}
        </button>
      </form>
    </AuthShell>
  );
}

export function LoginScreen({ config }: { config?: PublicConfig }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const response = await api.login(username.trim(), password);
      clearUserCache(queryClient);
      queryClient.setQueryData(['auth', 'me'], response.user);
      void queryClient.invalidateQueries({ queryKey: ['app', 'config'] });
    } catch (submitError) {
      setError(
        submitError instanceof ApiError && submitError.status === 401
          ? t('auth.invalidCredentials')
          : submitError,
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthShell
      config={config}
      mode="login"
      title={t('auth.loginTitle')}
      subtitle={t('auth.loginSubtitle')}
      footer={
        <div className="space-y-2 text-xs leading-relaxed text-faint">
          <p className="flex items-center gap-2">
            <LockKeyhole className="size-3.5 text-accent" />
            {t('auth.secureSession')}
          </p>
          {!config?.registration_enabled ? (
            <p>{t('auth.accountsByAdmin')}</p>
          ) : null}
        </div>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label={t('auth.username')}>
          <input
            type="text"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            required
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={t('auth.usernamePlaceholder')}
            className={inputClass}
          />
        </Field>
        <Field label={t('auth.password')}>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            autoComplete="current-password"
            placeholder="••••••••"
            className={inputClass}
          />
        </Field>
        <FormError error={error} />
        <button type="submit" disabled={pending} className={`${primaryButtonClass} w-full`}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          {t('auth.signIn')}
        </button>
      </form>
    </AuthShell>
  );
}

export function ChangePasswordScreen({ user }: { user: User }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const logout = useLogout();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (newPassword.length < 8) {
      setError(t('auth.passwordMinNewError'));
      return;
    }
    if (newPassword !== confirm) {
      setError(t('auth.passwordMismatch'));
      return;
    }
    if (newPassword === currentPassword) {
      setError(t('auth.passwordSameAsCurrent'));
      return;
    }
    setPending(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      queryClient.setQueryData<User>(['auth', 'me'], {
        ...user,
        must_change_password: false,
      });
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
    } catch (submitError) {
      setError(submitError);
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthShell
      config={undefined}
      mode="password"
      title={t('auth.changePasswordTitle')}
      subtitle={t('auth.changePasswordSubtitle', { username: user.username })}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-xs text-faint">
            <Shield className="size-3.5 text-accent" />
            {t('auth.otherSessionsRevoked')}
          </p>
          <button
            type="button"
            disabled={loggingOut}
            onClick={() => {
              setLoggingOut(true);
              void logout().finally(() => setLoggingOut(false));
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted transition-colors hover:text-danger"
          >
            <LogOut className="size-3.5" />
            {t('sidebar.logout')}
          </button>
        </div>
      }
    >
      <div className="mb-4 flex items-center gap-3 rounded-2xl border border-border bg-bg/60 p-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full border border-border-strong bg-surface-2 font-mono text-sm font-semibold text-accent">
          {(user.display_name || user.username).slice(0, 2).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-text">{user.display_name || user.username}</p>
          <p className="flex items-center gap-1.5 font-mono text-[10px] text-faint">
            <Users className="size-3" /> @{user.username} · {user.role}
          </p>
        </div>
      </div>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label={t('auth.currentTempPassword')}>
          <input
            type="password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            required
            autoComplete="current-password"
            placeholder="••••••••"
            className={inputClass}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('auth.newPassword')}>
            <input
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
              placeholder={t('auth.newPasswordPlaceholder')}
              className={inputClass}
            />
          </Field>
          <Field label={t('auth.confirm')}>
            <input
              type="password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="••••••••"
              className={inputClass}
            />
          </Field>
        </div>
        <FormError error={error} />
        <Notice variant="info">{t('auth.passwordHashedNotice')}</Notice>
        <button type="submit" disabled={pending} className={`${primaryButtonClass} w-full`}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : <LockKeyhole className="size-4" />}
          {t('auth.savePassword')}
        </button>
      </form>
    </AuthShell>
  );
}
