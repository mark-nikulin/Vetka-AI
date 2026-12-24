import * as React from 'react';
import { Button, Drawer } from '@mantine/core';
import { Link } from 'react-router';
import { useLanguage } from '../../app/i18n';
import type { Branch, Chat, Message } from '../../shared/types';
import { getBranchMessages } from '../branches/branchMessages';
import { AttachmentList } from '../messages/AttachmentList';
import { ChatIcon } from '../../shared/ui/ChatIcon';
import styles from './ChatDetails.module.css';

type ChatDetailsProps = {
    chat?: Chat;
    opened: boolean;
    branches: Branch[];
    messages: Message[];
    lastMessageDate?: string;
    onClose: () => void;
};

export function ChatDetails({ chat, opened, onClose, ...details }: ChatDetailsProps) {
    const { t } = useLanguage();
    return (
        <Drawer opened={opened && Boolean(chat)} onClose={onClose} title={chat?.title} position="right"
            size="min(100%, var(--vetka-chat-details-width))" padding="lg"
            classNames={{ title: styles.title }} closeButtonProps={{ 'aria-label': t('common.close') }}>
            {chat && <ChatDetailsContent chat={chat} {...details} />}
        </Drawer>
    );
}

function ChatDetailsContent({ chat, branches, messages, lastMessageDate }:
    Omit<ChatDetailsProps, 'chat' | 'opened' | 'onClose'> & { chat: Chat }) {
    const { t, language, count } = useLanguage();
    const chatPath = `/chats/${encodeURIComponent(chat.id)}`;
    const chatBranches = branches.filter((branch) => branch.chatId === chat.id).sort((a, b) =>
        Number(a.parentBranchId !== null) - Number(b.parentBranchId !== null) || a.title.localeCompare(b.title, language));
    const branchIndex = new Map(chatBranches.map((branch) => [branch.id, branch]));
    const chatMessages = messages.filter((message) => branchIndex.has(message.branchId));
    const attachmentGroups = chatMessages.flatMap((message) => {
        const branch = branchIndex.get(message.branchId);
        return branch && message.attachments?.length ? [{ message, branch, attachments: message.attachments }] : [];
    }).sort((a, b) => Date.parse(b.message.createdAt) - Date.parse(a.message.createdAt));
    const dates = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' });
    const branchPath = (id: string) => `${chatPath}/branches/${encodeURIComponent(id)}`;

    return (
        <>
            <dl className={styles.dates}>
                <div>
                    <dt>{t('chat.createdDate')}</dt>
                    <dd><time dateTime={chat.createdAt}>{dates.format(new Date(chat.createdAt))}</time></dd>
                </div>
                {lastMessageDate && (
                    <div>
                        <dt>{t('chat.lastActivity')}</dt>
                        <dd><time dateTime={lastMessageDate}>{dates.format(new Date(lastMessageDate))}</time></dd>
                    </div>
                )}
            </dl>
            <Button component={Link} to={chatPath} leftSection={<ChatIcon name="chats" />}>
                {t('chat.open')}
            </Button>

            <section className={styles.section} aria-label={t('branch.branches')}>
                <h2>{t('branch.branches')}</h2>
                {chatBranches.length ? (
                    <ul className={styles.list}>
                        {chatBranches.map((branch) => (
                            <li key={branch.id}>
                                <Link className={styles.branchLink} to={branchPath(branch.id)}>
                                    <ChatIcon name="branch" />
                                    <span className={styles.branchTitle}>{branch.title}</span>
                                    <span className={styles.meta}>{count('messages', getBranchMessages(branch, chatBranches, chatMessages).length)}</span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                ) : <p className={styles.meta} role="status">{t('branch.empty')}</p>}
            </section>

            <section className={styles.section} aria-label={t('attachment.list')}>
                <h2>{t('attachment.list')}</h2>
                {attachmentGroups.length ? (
                    <ul className={styles.list}>
                        {attachmentGroups.map(({ message, branch, attachments }) => {
                            const date = dates.format(new Date(message.createdAt));
                            return (
                                <li className={styles.attachmentGroup} key={message.id}>
                                    <AttachmentList attachments={attachments} />
                                    <Link className={styles.sourceLink}
                                        to={`${branchPath(branch.id)}#message-${encodeURIComponent(message.id)}`}
                                        aria-label={`${t('attachment.openMessage')} (${branch.title}, ${date})`}>
                                        <span>{branch.title}</span>
                                        <time dateTime={message.createdAt}>{date}</time>
                                    </Link>
                                </li>
                            );
                        })}
                    </ul>
                ) : <p className={styles.meta} role="status">{t('attachment.empty')}</p>}
            </section>
        </>
    );
}
