import * as React from 'react';
import { Button, Modal } from '@mantine/core';
import { useLanguage } from '../../app/i18n';
import type { Attachment, Message, SavedAttachment } from '../../shared/types';
import { ChatIcon } from '../../shared/ui/ChatIcon';
import composer from './MessageForm.module.css';
import styles from '../branches/Discussion.module.css';

type RequestContextProps = {
    history: Message[];
    content: string;
    attachments: Attachment[];
    excluded: Set<string>;
    onToggle: (key: string) => void;
    onReset: () => void;
    onExcludeHistory: () => void;
};

export function fileKey(messageId: string, id: number) {
    return `${messageId}/${id}`;
}

export function RequestContext({ history, content, attachments, excluded, onToggle, onReset, onExcludeHistory }: RequestContextProps) {
    const { t } = useLanguage();
    const [opened, setOpened] = React.useState(false);

    function files(items: (Attachment | SavedAttachment)[], messageId: string, disabled = false) {
        return items.map((item) => {
            const { id } = item;
            const key = fileKey(messageId, id);
            return (
                <label className={styles.file} key={key}>
                    <input type="checkbox" checked={!disabled && !excluded.has(key)} disabled={disabled} onChange={() => onToggle(key)} />
                    {'file' in item ? item.file.name : item.name}
                </label>
            );
        });
    }

    return (
        <>
            <button type="button" className={composer.tool} aria-haspopup="dialog" title={t('context.label')}
                data-active={excluded.size > 0} aria-label={t('context.label')} onClick={() => setOpened(true)}>
                <ChatIcon name="context" /><span className={composer.contextLabel}>{t('context.label')}</span>
            </button>
            <Modal opened={opened} onClose={() => setOpened(false)} title={t('context.title')}
                closeButtonProps={{ 'aria-label': t('common.close') }} centered>
                <p className={styles.hint}>{t('context.hint')}</p>
                {!!history.length && <Button type="button" variant="default" size="xs"
                    onClick={onExcludeHistory}>{t('context.excludeHistory')}</Button>}
                <ul className={styles.list}>
                    {history.map((message) => (
                        <li className={styles.row} key={message.id}>
                            <label className={styles.choice}>
                                <input type="checkbox" checked={!excluded.has(message.id)} onChange={() => onToggle(message.id)} />
                                <span>
                                    <strong>{message.role === 'user' ? t('message.you') : t('message.assistant')}</strong>
                                    {message.content && <span className={styles.content}>{message.content}</span>}
                                </span>
                            </label>
                            {files(message.attachments ?? [], message.id, excluded.has(message.id))}
                        </li>
                    ))}
                    <li className={styles.row}>
                        <strong>{t('context.newMessage')}</strong>
                        {content.trim() && <span className={styles.content}>{content.trim()}</span>}
                        {files(attachments, 'draft')}
                    </li>
                </ul>
                <div className={styles.footer}>
                    {excluded.size > 0 && <Button type="button" variant="subtle" onClick={onReset}>{t('context.restore')}</Button>}
                    <Button type="button" onClick={() => setOpened(false)}>{t('common.done')}</Button>
                </div>
            </Modal>
        </>
    );
}
