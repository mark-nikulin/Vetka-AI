import * as React from 'react';
import { Button, PasswordInput, TextInput } from '@mantine/core';
import { Link, useLocation, useNavigate } from 'react-router';
import { api, ApiError } from '../../shared/api/client';
import { apiMode } from '../../shared/api/config';
import type { AuthProviderName, ProviderLogin } from '../../shared/api/contracts';
import { useAuth } from './session';
import { useLanguage } from '../../app/i18n';
import styles from '../../shared/styles/Page.module.css';

export function AuthForm({ register = false }: { register?: boolean }) {
    const { t } = useLanguage();
    const { setSession } = useAuth();
    const navigate = useNavigate();
    const { state } = useLocation();
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState<number | null>(null);
    const from: unknown = state?.from;
    const destination = typeof from === 'string' && /^\/(?![/\\])/.test(from) ? from : '/';

    async function run(action: () => Promise<ProviderLogin>) {
        if (busy) return;
        setBusy(true);
        setError(null);
        try {
            const result = await action();
            if ('redirectUrl' in result) {
                const redirect = new URL(result.redirectUrl, window.location.origin);
                if (redirect.protocol !== 'https:' && redirect.protocol !== 'http:') throw new Error('Invalid provider URL');
                window.location.assign(redirect.href);
                return;
            }
            setSession(result);
            navigate(register ? '/' : destination, { replace: true });
        } catch (error) {
            setError(error instanceof ApiError ? error.status : 500);
        } finally {
            setBusy(false);
        }
    }

    function submit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const email = String(data.get('email') ?? '').trim();
        const password = String(data.get('password') ?? '');
        const name = String(data.get('name') ?? '').trim();
        if (register && !name) {
            setError(400);
            return;
        }
        void run(() => register ? api.register({ name, email, password }) : api.login({ email, password }));
    }

    function signInWith(provider: AuthProviderName) {
        void run(() => api.providerLogin(provider));
    }

    return (
        <main className={styles.narrow}>
            <div className={styles.panel}>
                <h1 className={styles.title}>{register ? t('auth.signUpTitle') : t('auth.signInTitle')}</h1>
                <form onSubmit={submit}>
                    <fieldset className={styles.formFields} disabled={busy}>
                        <legend>{register ? t('auth.signUpDetails') : t('auth.signInDetails')}</legend>
                        {register && <TextInput label={t('auth.name')} name="name" autoComplete="name" required />}
                        <TextInput label={t('auth.email')} name="email" type="email" autoComplete="email" required />
                        <PasswordInput label={t('auth.password')} name="password" autoComplete={register ? 'new-password' : 'current-password'}
                            minLength={register ? 8 : undefined} required />
                        <Button type="submit" loading={busy}>{register ? t('auth.signUp') : t('auth.signIn')}</Button>
                    </fieldset>
                </form>
                {error !== null && <p role="alert">{error === 401 ? t('auth.incorrectCredentials')
                    : error === 400 ? t('auth.invalidForm')
                    : t('auth.signInFailed')}</p>}
                {!register && apiMode === 'mock' && (
                    <>
                        <h2 className={styles.subtitle}>{t('auth.providerSignIn')}</h2>
                        <div className={styles.actions}>
                            <Button variant="default" type="button" disabled={busy} onClick={() => signInWith('google')}>{t('auth.google')}</Button>
                            <Button variant="default" type="button" disabled={busy} onClick={() => signInWith('github')}>{t('auth.github')}</Button>
                        </div>
                    </>
                )}
                <p><Link className={styles.link} to={register ? '/login' : '/register'} state={{ from: destination }}>
                    {register ? t('auth.alreadyHaveAccount') : t('auth.createAccount')}
                </Link></p>
            </div>
        </main>
    );
}
