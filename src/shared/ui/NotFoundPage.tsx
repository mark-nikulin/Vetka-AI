import { useLanguage } from '../../app/i18n';
import * as React from 'react';
import { PageHeading } from './PageHeading';
import styles from '../styles/Page.module.css';

export function NotFoundPage() {
    const { t } = useLanguage();
    return (
        <main className={styles.narrow}>
          <div className={styles.panel}>
            <PageHeading title={t('common.pageNotFound')} fallback="/" />
            <p>{t('common.pageNotFoundDetails')}</p>
          </div>
        </main>
    );
}
