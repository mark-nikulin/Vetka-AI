import * as React from 'react';
import { ChatIcon } from '../../shared/ui/ChatIcon';
import { apiUrl } from '../../shared/api/config';
import type { Attachment, SavedAttachment } from '../../shared/types';
import { useLanguage } from '../../app/i18n';
import styles from './AttachmentList.module.css';

type AttachmentListProps = {
    attachments: (Attachment | SavedAttachment)[];
    onRemove?: (id: number) => void;
};

function AttachmentItem({ attachment, remove }: { attachment: Attachment | SavedAttachment; remove?: () => void }) {
    const { t } = useLanguage();
    const [previewUrl, setPreviewUrl] = React.useState('');
    const file = 'file' in attachment ? attachment.file : undefined;
    const name = 'file' in attachment ? attachment.file.name : attachment.name;
    const type = 'file' in attachment ? attachment.file.type : attachment.type;
    const url = 'path' in attachment ? apiUrl(attachment.path) : previewUrl;
    const [previewFailed, setPreviewFailed] = React.useState(false);
    const isImage = ['image/png', 'image/webp', 'image/jpeg'].includes(type);

    React.useEffect(() => {
        if (!file || !isImage) return;
        const objectUrl = URL.createObjectURL(file);
        setPreviewUrl(objectUrl);
        return () => URL.revokeObjectURL(objectUrl);
    }, [file, isImage]);

    const removeLabel = `${t('attachment.remove')} ${name}`;
    return (
        <li className={styles.item}>
            {isImage && url && !previewFailed && (
                <img className={styles.thumbnail} src={url} alt="" onError={() => setPreviewFailed(true)} />
            )}
            {(!isImage || previewFailed) && <ChatIcon name="file" />}
            {!remove && url ? (
                <a className={styles.name} href={url} download={name} title={name}>{name}</a>
            ) : (
                <span className={styles.name} title={name}>{name}</span>
            )}
            {file && <small className={styles.size}>{Math.ceil(file.size / 1024)} {t('attachment.kb')}</small>}
            {remove && (
                <button className={styles.remove} type="button" onClick={remove} aria-label={removeLabel} title={removeLabel}>×</button>
            )}
        </li>
    );
}

export function AttachmentList({ attachments, onRemove }: AttachmentListProps) {
    const { t } = useLanguage();
    return (
        <ul className={styles.list} aria-label={t('attachment.list')}>
            {attachments.map((attachment) => (
                <AttachmentItem key={attachment.id} attachment={attachment} remove={onRemove && (() => onRemove(attachment.id))} />
            ))}
        </ul>
    );
}
