import { useLanguage } from '../../app/i18n';
import * as React from 'react';
import { Button, TextInput } from '@mantine/core';
import styles from '../styles/Page.module.css';

type NameFormProps = {
    initialTitle?: string;
    label: string;
    legend: string;
    submitLabel: string;
    onSave: (title: string) => Promise<void>;
};

export function NameForm({ initialTitle = '', label, legend, submitLabel, onSave }: NameFormProps) {
    const { t } = useLanguage();
    const [title, setTitle] = React.useState(initialTitle);
    const [saving, setSaving] = React.useState(false);
    const [failed, setFailed] = React.useState(false);

    async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const name = title.trim();
        if (!name || saving) return;

        setSaving(true);
        setFailed(false);
        try {
            await onSave(name);
        } catch {
            setFailed(true);
        } finally {
            setSaving(false);
        }
    }

    return (
        <form onSubmit={handleSubmit}>
            <fieldset className={styles.formFields} disabled={saving}>
                <legend>{legend}</legend>
                <TextInput
                    label={label}
                    name="title"
                    value={title}
                    onChange={(event) => setTitle(event.currentTarget.value)}
                    required
                />
                <Button type="submit" loading={saving} disabled={!title.trim()}>
                    {submitLabel}
                </Button>
                {failed && <p role="alert">{t('common.saveFailed')}</p>}
            </fieldset>
        </form>
    );
}
