import * as React from 'react';
import { ChatIcon } from '../../shared/ui/ChatIcon';
import { Button, Modal } from '@mantine/core';
import { useNavigate } from 'react-router';
import { useNotice } from '../../shared/ui/Notices';
import { useChatMessages } from '../workspace/WorkspaceProvider';
import { transferableMessages } from '../workspace/workspace';
import { useLanguage } from '../../app/i18n';
import type { Branch } from '../../shared/types';
import styles from './Discussion.module.css';

export function TransferDiscussion({ source }: { source: Branch }) {
    const { t, count: formatCount } = useLanguage();
    const notify = useNotice();
    const workspace = useChatMessages();
    const navigate = useNavigate();
    const targets = workspace.branches.filter((branch) => branch.id !== source.id);
    const defaultTarget = targets.find((branch) => branch.chatId === source.chatId && !branch.parentBranchId)
        ?? targets.find((branch) => branch.chatId === source.chatId) ?? targets[0];
    const [targetId, setTargetId] = React.useState(defaultTarget?.id);
    const [opened, setOpened] = React.useState(false);
    const [selected, setSelected] = React.useState(new Set<string>());
    const [saving, setSaving] = React.useState(false);
    const [failed, setFailed] = React.useState(false);
    const target = targets.find((branch) => branch.id === targetId);
    const available = opened && target ? transferableMessages(workspace, source, target) : [];
    const count = available.filter((message) => selected.has(message.id)).length;

    function open() {
        setTargetId(defaultTarget?.id);
        setSelected(new Set());
        setFailed(false);
        setOpened(true);
    }

    async function confirm() {
        if (!target || !count || saving) return;
        setSaving(true);
        setFailed(false);
        try {
            const firstId = await workspace.transfer(source, target, selected);
            const path = `/chats/${encodeURIComponent(target.chatId)}/branches/${encodeURIComponent(target.id)}`;
            setOpened(false);
            notify(t('transfer.completed'));
            navigate(firstId ? `${path}#message-${encodeURIComponent(firstId)}` : path);
        } catch {
            setFailed(true);
        } finally {
            setSaving(false);
        }
    }

    return (
        <>
            <Button className={styles.transfer} type="button" size="xs" variant="subtle"
                disabled={!targets.length} onClick={open} aria-label={t('transfer.title')} title={t('transfer.title')}>
                <ChatIcon name="transfer" />
                <span className={styles.transferLabel}>{t('transfer.action')}</span>
            </Button>
            <Modal opened={opened} onClose={() => { if (!saving) setOpened(false); }} title={t('transfer.title')}
                closeButtonProps={{ 'aria-label': t('common.close') }} centered>
                <label className={styles.target}>
                    {t('transfer.destination')}
                    <select value={targetId} disabled={saving} onChange={(event) => {
                        setTargetId(event.currentTarget.value);
                        setSelected(new Set());
                        setFailed(false);
                    }}>
                        {workspace.chats.map((chat) => (
                            <optgroup key={chat.id} label={chat.title}>
                                {targets.filter((branch) => branch.chatId === chat.id).map((branch) => (
                                    <option key={branch.id} value={branch.id}>{branch.title}</option>
                                ))}
                            </optgroup>
                        ))}
                    </select>
                </label>
                {available.length > 0 ? (
                    <>
                        <p className={styles.instructions}>{t('transfer.instructions')}</p>
                        <ul className={styles.list}>
                            {available.map((message) => (
                                <li className={styles.row} key={message.id}>
                                    <label className={styles.choice}>
                                        <input type="checkbox" checked={selected.has(message.id)} disabled={saving} onChange={(event) => {
                                            const next = new Set(selected);
                                            if (event.currentTarget.checked) next.add(message.id);
                                            else next.delete(message.id);
                                            setSelected(next);
                                        }} />
                                        <span>
                                            <strong>{message.role === 'user' ? t('message.you') : t('message.assistant')}</strong>
                                            <span className={styles.content}>{message.content}</span>
                                            {message.attachments?.map(({ id, name }) => (
                                                <span className={styles.content} key={id}>{name}</span>
                                            ))}
                                        </span>
                                    </label>
                                </li>
                            ))}
                        </ul>
                    </>
                ) : <p role="status">{t('transfer.alreadyPresent')}</p>}
                {failed && <p role="alert">{t('common.saveFailed')}</p>}
                <div className={styles.footer}>
                    <Button variant="default" disabled={saving} onClick={() => setOpened(false)}>{t('common.cancel')}</Button>
                    <Button disabled={!count || saving} onClick={confirm}>{t('transfer.confirm')}{count > 0 && ` (${formatCount('messages', count)})`}</Button>
                </div>
            </Modal>
        </>
    );
}
