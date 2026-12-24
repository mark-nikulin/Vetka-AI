import * as React from 'react';
import { ActionIcon, Button, Menu, Modal, Stack } from '@mantine/core';
import { Link, useNavigate } from 'react-router';
import { api } from '../api/client';
import { apiErrorStatuses } from '../api/contracts';
import type { MockListErrorStatus } from '../api/contracts';
import { useAuth } from '../../features/auth/session';
import { useLanguage } from '../../app/i18n';
import logo from '../../assets/vetkaai.png';
import styles from '../styles/Page.module.css';
import { LanguageSwitcher } from './LanguageSwitcher';
import { LinkWithBack } from './PageHeading';
import { ChatIcon } from './ChatIcon';

type MockChecks = { branches: (status: MockListErrorStatus) => void; messages?: (status: MockListErrorStatus) => void };

type AppHeaderProps = {
    title?: string;
    mockChecks?: MockChecks;
};

const checkStatuses = [...apiErrorStatuses, 500] as const;

export function AppHeader({ title, mockChecks }: AppHeaderProps) {
    const { t, formatHttpError } = useLanguage();
    const { session, setSession } = useAuth();
    const navigate = useNavigate();
    const [signingOut, setSigningOut] = React.useState(false);
    const [failed, setFailed] = React.useState(false);
    const [checkTarget, setCheckTarget] = React.useState<keyof MockChecks | null>(null);
    const runCheck = checkTarget && mockChecks?.[checkTarget];
    const checkTitles = { branches: t('debug.branchLoadError'), messages: t('debug.messageLoadError') };

    async function logout() {
        setSigningOut(true);
        setFailed(false);
        try {
            await api.logout();
            setSession(null);
            navigate('/login', { replace: true });
        } catch {
            setFailed(true);
        } finally {
            setSigningOut(false);
        }
    }

    return (
        <header className={styles.header}>
            <Link className={styles.brand} to="/">
                <img className={styles.brandIcon} src={logo} alt="" />
                <span>VetkaAI</span>
            </Link>
            {title && <h1 className={styles.headerTitle} title={title}>{title}</h1>}
            <div className={styles.headerActions}>
                <LanguageSwitcher />
                {session ? (
                    <Menu position="bottom-end" withArrow>
                        <Menu.Target>
                            <ActionIcon variant="default" radius="xl" size="var(--vetka-control-height)"
                                aria-label={t('auth.account')} title={t('auth.account')}><ChatIcon name="account" /></ActionIcon>
                        </Menu.Target>
                        <Menu.Dropdown>
                            <Menu.Label>{session.user.name}</Menu.Label>
                            <Menu.Label>{session.user.email}</Menu.Label>
                            {mockChecks && (
                                <>
                                    <Menu.Divider />
                                    <Menu.Label>{t('debug.testErrors')}</Menu.Label>
                                    <Menu.Item onClick={() => setCheckTarget('branches')}>{checkTitles.branches}</Menu.Item>
                                    {mockChecks.messages && (
                                        <Menu.Item onClick={() => setCheckTarget('messages')}>{checkTitles.messages}</Menu.Item>
                                    )}
                                    <Menu.Divider />
                                </>
                            )}
                            <Menu.Item closeMenuOnClick={false} disabled={signingOut} onClick={() => void logout()}>{t('auth.signOut')}</Menu.Item>
                            {failed && <Menu.Label><span role="alert">{t('auth.signOutFailed')}</span></Menu.Label>}
                        </Menu.Dropdown>
                    </Menu>
                ) : <LinkWithBack className={styles.link} to="/login">{t('auth.signIn')}</LinkWithBack>}
            </div>
            {checkTarget && runCheck && (
                <Modal opened onClose={() => setCheckTarget(null)} title={checkTitles[checkTarget]}
                    closeButtonProps={{ 'aria-label': t('common.close') }} centered>
                    <Stack gap="xs">
                        {checkStatuses.map((status) => (
                            <Button key={status} type="button" variant="default" onClick={() => {
                                setCheckTarget(null);
                                runCheck(status);
                            }}>{formatHttpError(status)}</Button>
                        ))}
                    </Stack>
                </Modal>
            )}
        </header>
    );
}
