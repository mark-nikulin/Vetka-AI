import { useLanguage } from '../../app/i18n';
import * as React from 'react';
import { Skeleton } from '@mantine/core';
import { Link } from 'react-router';
import type { Branch } from '../../shared/types';
import styles from '../../shared/styles/Chat.module.css';
import { ChatIcon } from '../../shared/ui/ChatIcon';
import { ListLoadError } from '../../shared/ui/ListLoadError';

type BranchListProps = {
    branches: Branch[];
    status: 'loading' | 'error' | 'success';
    errorStatus?: number;
    currentBranchId?: string;
    onRetry: () => void;
};

export function BranchList({ branches, status, currentBranchId, errorStatus, onRetry }: BranchListProps) {
    const { t } = useLanguage();
    if (status === 'loading') {
        return (
            <div className={styles.sideList} aria-busy="true">
                <p role="status">{t('branch.loading')}</p>
                <Skeleton height="var(--vetka-control-height)" aria-hidden="true" />
                <Skeleton height="var(--vetka-control-height)" aria-hidden="true" />
            </div>
        );
    }

    if (status === 'error') {
        return <ListLoadError message={t('branch.loadFailed')} errorStatus={errorStatus} onRetry={onRetry} />;
    }

    if (branches.length === 0) {
        return <p role="status">{t('branch.empty')}</p>;
    }

    return (
        <nav aria-label={t('branch.branches')}>
            <ul className={styles.sideList}>
                {branches.map((branch) => (
                    <li key={branch.id} className={branch.parentBranchId ? styles.childBranch : undefined}>
                        <Link
                            className={styles.sideLink}
                            to={`/chats/${encodeURIComponent(branch.chatId)}/branches/${encodeURIComponent(branch.id)}`}
                            aria-current={branch.id === currentBranchId ? 'page' : undefined}
                        >
                            <ChatIcon name="branch" />
                            <span>{branch.title}</span>
                        </Link>
                    </li>
                ))}
            </ul>
        </nav>
    );
}
