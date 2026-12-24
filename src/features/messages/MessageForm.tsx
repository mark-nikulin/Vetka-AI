import { useLanguage } from '../../app/i18n';
import * as React from 'react';
import { ActionIcon, FileButton, Loader, Textarea } from '@mantine/core';
import { ApiError } from '../../shared/api/client';
import { apiMode } from '../../shared/api/config';
import type { Attachment, Message, OutgoingMessage } from '../../shared/types';
import { VoiceInput } from './VoiceInput';
import { AttachmentList } from './AttachmentList';
import { ChatIcon } from '../../shared/ui/ChatIcon';
import { RequestContext, fileKey } from './RequestContext';
import { ModelButton } from '../models/ModelButton';
import { ModelBrowser } from '../models/ModelBrowser';
import { useModelChoices } from '../models/useModelChoices';
import styles from './MessageForm.module.css';

type MessageFormProps = {
    branchId: string;
    history: Message[];
    contextUnavailable: boolean;
    onSend: (draft: OutgoingMessage) => Promise<void>;
};

export function MessageForm({ branchId, history, contextUnavailable, onSend }: MessageFormProps) {
    const { t } = useLanguage();
    const draftKey = `vetkaai:draft:${branchId}`;
    const [message, setMessage] = React.useState(() => {
        try {
            return localStorage.getItem(draftKey) ?? '';
        } catch {
            return '';
        }
    });
    const { models, error: modelError, model, select, reload, connections, provider, setConnections,
        connectionError, remoteMissing } = useModelChoices(branchId);
    const [fileError, setFileError] = React.useState('');
    const [dragging, setDragging] = React.useState(false);
    const destination = provider && new URL(provider.endpoint).host;
    const [libraryOpened, setLibraryOpened] = React.useState(false);
    const onInstalled = React.useCallback((name: string) => {
        select(name);
        reload();
    }, [select, reload]);
    const [thinking, setThinking] = React.useState(false);
    const [attachments, setAttachments] = React.useState<Attachment[]>([]);
    const nextAttachmentId = React.useRef(0);
    const resetPicker = React.useRef<() => void>(null);
    const [excluded, setExcluded] = React.useState(new Set<string>());
    const [sending, setSending] = React.useState(false);
    const [sendError, setSendError] = React.useState('');
    const includedAttachmentIds = attachments
        .filter(({ id }) => !excluded.has(fileKey('draft', id)))
        .map(({ id }) => id);
    const canSend = !contextUnavailable && !sending && Boolean(model) && Boolean(message.trim() || includedAttachmentIds.length);

    function updateMessage(value: string) {
        setMessage(value);
        try {
            if (value) localStorage.setItem(draftKey, value);
            else localStorage.removeItem(draftKey);
        } catch {
        }
    }

    function toggle(key: string) {
        setExcluded((previous) => {
            const next = new Set(previous);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });
    }

    function addFiles(files: File[]) {
        resetPicker.current?.();
        if (sending || !files.length) return;
        const bytes = [...files, ...attachments.map(({ file }) => file)].reduce((sum, file) => sum + file.size, 0);
        if (files.length + attachments.length > 8 || files.some((f) => f.size > 5 * 1024 ** 2) || bytes > 20 * 1024 ** 2) {
            setFileError(t('attachment.limit'));
            return;
        }
        setFileError('');
        const added = files.map((file) => ({ id: nextAttachmentId.current++, file }));
        setAttachments((previous) => [...previous, ...added]);
    }

    function removeFile(id: number) {
        setFileError('');
        setAttachments((previous) => previous.filter((item) => item.id !== id));
        if (excluded.has(fileKey('draft', id))) toggle(fileKey('draft', id));
    }

    function handleMessageKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
        if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
        if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;

        event.preventDefault();
        if (!event.repeat && canSend) event.currentTarget.form?.requestSubmit();
    }

    async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!canSend) return;
        setSending(true);
        setSendError('');
        try {
            await onSend({
                content: message.trim(), attachments, includedAttachmentIds, model, providerId: provider?.id, thinking: !provider && thinking,
                history: history.flatMap((item) => {
                    if (excluded.has(item.id)) return [];
                    const attachmentIds = (item.attachments ?? [])
                        .filter(({ id }) => !excluded.has(fileKey(item.id, id)))
                        .map(({ id }) => id);
                    return item.content || attachmentIds.length ? [{ messageId: item.id, attachmentIds }] : [];
                }),
            });
            setMessage('');
            try {
                if (localStorage.getItem(draftKey) === message) localStorage.removeItem(draftKey);
            } catch {
            }
            setAttachments([]);
            setFileError('');
            setExcluded(new Set());
        } catch (error) {
            if (error instanceof ApiError && error.status === 409) {
                setSendError(t('message.conflict'));
            } else if (error instanceof ApiError && error.status === 413) {
                setSendError(t('attachment.tooLarge'));
            } else if (provider && error instanceof ApiError && error.status === 403) {
                setSendError(t('provider.denied'));
            } else if (provider && error instanceof ApiError && error.status === 429) {
                setSendError(t('provider.quota'));
            } else if (provider && error instanceof ApiError && error.status === 404) {
                setSendError(t('provider.missing'));
                reload();
            } else if (!provider && error instanceof ApiError && (error.status === 502 || error.status === 503 || error.status === 504)) {
                setSendError(t(error.status === 504 ? 'message.ollamaTimeout' : 'message.ollamaUnavailable'));
            } else {
                setSendError(apiMode === 'prod' && error instanceof ApiError ? error.message : t('message.sendFailed'));
            }
        } finally {
            setSending(false);
        }
    }

    return (
        <>
            <form className={styles.form} onSubmit={handleSubmit} data-dragging={dragging}
                onDragOver={(event) => {
                    if (!event.dataTransfer.types.includes('Files')) return;
                    event.preventDefault();
                    setDragging(true);
                }}
                onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
                }}
                onDrop={(event) => {
                    event.preventDefault();
                    setDragging(false);
                    addFiles(Array.from(event.dataTransfer.files));
                }}
                onPaste={(event) => {
                    if (!event.clipboardData.files.length) return;
                    event.preventDefault();
                    addFiles(Array.from(event.clipboardData.files));
                }}>
                <fieldset disabled={sending} className={styles.fields}>
                    {attachments.length > 0 && (
                        <div className={styles.attachments}>
                            <AttachmentList
                                attachments={attachments}
                                onRemove={removeFile}
                            />
                        </div>
                    )}
                    {fileError && <p role="alert" className={styles.sendError}>{fileError}</p>}
                    <Textarea
                        id="message"
                        name="message"
                        aria-label={t('message.label')}
                        placeholder={t('message.placeholder')}
                        variant="unstyled" classNames={{ input: styles.editor }}
                        autosize minRows={1} maxRows={6}
                        value={message}
                        onChange={(event) => updateMessage(event.currentTarget.value)}
                        onKeyDown={handleMessageKeyDown}
                    />

                    <div className={styles.actions}>
                        <FileButton multiple onChange={addFiles} resetRef={resetPicker}>
                            {({ onClick }) => (
                                <button type="button" className={styles.tool} aria-label={t('attachment.attach')}
                                    title={t('attachment.attach')} onClick={onClick}>
                                    <ChatIcon name="attach" />
                                </button>
                            )}
                        </FileButton>
                        <VoiceInput providers={connections?.providers ?? []} active={provider}
                            onText={(text) => updateMessage(message ? message.trimEnd() + ' ' + text : text)} />
                        <span aria-hidden="true" className={styles.divider} />
                        <RequestContext history={history} content={message} attachments={attachments} excluded={excluded}
                            onExcludeHistory={() => setExcluded(new Set([...excluded, ...history.map(({ id }) => id)]))}
                            onToggle={toggle} onReset={() => setExcluded(new Set())} />
                        {!provider && (
                            <button type="button" className={styles.tool} aria-pressed={thinking} title={t('message.thinking')}
                                aria-label={t('message.thinking')} onClick={() => setThinking(!thinking)}>
                                <ChatIcon name="thinking" /><span className={styles.thinkingLabel}>{t('message.thinking')}</span>
                            </button>
                        )}
                        <ModelButton model={model} onOpen={() => setLibraryOpened(true)}
                            demoModels={apiMode === 'mock' ? models : undefined} onSelect={select} />
                        <ActionIcon className={styles.sendButton} type="submit" size="var(--tool-size)"
                            radius="xl" aria-label={t('message.send')} title={t('message.send')} disabled={!canSend}>
                            {sending && apiMode === 'prod' ? <Loader size="xs" aria-hidden="true" /> : <ChatIcon name="send" />}
                        </ActionIcon>
                    </div>
                    {destination && <p className={styles.modelHint}>{t('provider.destination', { destination })}</p>}
                    {remoteMissing ? <p role="alert" className={styles.sendError}>{t('provider.missing')}</p> :
                        apiMode === 'prod' && !model && (
                        modelError || models?.length === 0 ? (
                            <p role="alert" className={styles.modelHint}>
                                {t(modelError ? 'message.modelsFailed' : 'message.modelsEmpty')}{' '}
                                {modelError && <button type="button" onClick={reload}>{t('common.retry')}</button>}
                            </p>
                        ) : <p role="status" className={styles.modelHint}>{t('message.modelsLoading')}</p>
                    )}
                    {sending && apiMode === 'prod' && <p role="status" className={styles.modelHint}>{t('message.preparing')}</p>}
                    {sendError && <p role="alert" className={styles.sendError}>{sendError}</p>}
                </fieldset>
            </form>
            {apiMode === 'prod' && (
                <ModelBrowser opened={libraryOpened} activeModel={model} installed={models ?? []} onClose={() => setLibraryOpened(false)}
                    provider={provider} connections={connections} connectionError={connectionError} onChange={setConnections}
                    reload={reload} onSelect={(name, id) => { setSendError(''); select(name, id); }} onInstalled={onInstalled} />
            )}
        </>
    );
}
