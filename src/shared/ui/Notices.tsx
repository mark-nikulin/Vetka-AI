import * as React from 'react';
import { Notification, Portal } from '@mantine/core';
import { useLanguage } from '../../app/i18n';
import styles from '../styles/Page.module.css';

const NoticeContext = React.createContext<(message: string) => void>(() => {});

export function Notices({ children }: { children: React.ReactNode }) {
    const { t } = useLanguage();
    const [notice, setNotice] = React.useState<{ message: string } | null>(null);
    React.useEffect(() => {
        if (!notice) return;
        const id = window.setTimeout(() => setNotice(null), 5000);
        return () => window.clearTimeout(id);
    }, [notice]);

    return (
        <NoticeContext.Provider value={(message) => setNotice({ message })}>
            {children}
            {notice && <Portal>
                <Notification className={styles.notice} role="status" onClose={() => setNotice(null)}
                    closeButtonProps={{ 'aria-label': t('common.close') }}>{notice.message}</Notification>
            </Portal>}
        </NoticeContext.Provider>
    );
}

export function useNotice() {
    return React.useContext(NoticeContext);
}
