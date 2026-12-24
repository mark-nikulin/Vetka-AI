import * as React from 'react';
import { Button, Modal } from '@mantine/core';
import { useLanguage } from '../../app/i18n';
import { dangerColor } from '../../app/theme';
import styles from '../styles/Page.module.css';

type DeleteConfirmationProps = {
    title: string;
    details: string;
    onCancel: () => void;
    onConfirm: () => Promise<void>;
};

export function DeleteConfirmation({ title, details, onCancel, onConfirm }: DeleteConfirmationProps) {
    const { t } = useLanguage();
    const [saving, setSaving] = React.useState(false);
    const [failed, setFailed] = React.useState(false);

    async function confirm() {
        if (saving) return;
        setSaving(true);
        setFailed(false);
        try {
            await onConfirm();
        } catch {
            setFailed(true);
        } finally {
            setSaving(false);
        }
    }

    return (
        <Modal opened title={title} onClose={() => { if (!saving) onCancel(); }}
            withCloseButton={!saving} closeButtonProps={{ 'aria-label': t('common.close') }} centered>
            <p>{details}</p>
            {failed && <p role="alert">{t('common.deleteFailed')}</p>}
            <div className={styles.actions}>
                <Button type="button" variant="default" data-autofocus disabled={saving} onClick={onCancel}>{t('common.cancel')}</Button>
                <Button type="button" color={dangerColor} loading={saving} onClick={() => void confirm()}>{t('common.delete')}</Button>
            </div>
        </Modal>
    );
}
