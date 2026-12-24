import * as React from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import type { LinkProps, Path, To } from 'react-router';
import { useLanguage } from '../../app/i18n';
import styles from '../styles/Page.module.css';
import { ChatIcon } from './ChatIcon';

type BackState = { backTo?: Path };

export function LinkWithBack(props: Omit<LinkProps, 'state' | 'replace'>) {
    const { pathname, search, hash } = useLocation();
    return <Link {...props} state={{ backTo: { pathname, search, hash } } satisfies BackState} />;
}

export function PageHeading({ title, fallback }: { title: string; fallback: To }) {
    const { t } = useLanguage();
    const { pathname, state } = useLocation();
    const previous = (state as BackState | null)?.backTo;
    const backTo = previous?.pathname === pathname ? undefined : previous;
    const navigate = useNavigate();

    function goBack(event: React.MouseEvent<HTMLAnchorElement>) {
        if (!backTo || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        navigate(-1);
    }

    return (
        <div className={styles.titleRow}>
            <Link className={styles.backLink} to={backTo ?? fallback} aria-label={t('common.back')} title={t('common.back')} onClick={goBack}>
                <ChatIcon name="back" />
            </Link>
            <h1 className={styles.title}>{title}</h1>
        </div>
    );
}
