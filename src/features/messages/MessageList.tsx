import * as React from 'react';
import { Button, Skeleton } from '@mantine/core';
import { useLocation } from 'react-router';
import { useLanguage } from '../../app/i18n';
import type { Message } from '../../shared/types';
import { ChatIcon } from '../../shared/ui/ChatIcon';
import { ListLoadError } from '../../shared/ui/ListLoadError';
import styles from '../../shared/styles/Chat.module.css';
import { MessageItem } from './MessageItem';

type MessageListProps = {
    messages: Message[];
    status: 'loading' | 'error' | 'success';
    errorStatus?: number;
    chatId: string;
    branchId?: string;
    onRetry: () => void;
};

export function MessageList({ messages, status, chatId, branchId, errorStatus, onRetry }: MessageListProps) {
    const { t } = useLanguage();
    const { hash } = useLocation();
    const viewport = React.useRef<HTMLDivElement>(null);
    const list = React.useRef<HTMLUListElement>(null);
    const following = React.useRef(true);
    const [showLatest, setShowLatest] = React.useState(false);
    const hasHistory = status === 'success' && messages.length > 0;

    function trackPosition() {
        const element = viewport.current;
        if (!element) return;
        following.current = element.scrollHeight - element.scrollTop - element.clientHeight < 64;
        setShowLatest(!following.current);
    }

    React.useLayoutEffect(() => {
        const element = viewport.current;
        const content = list.current;
        setShowLatest(false);
        if (!element || !content || !hasHistory) return;

        following.current = !hash.startsWith('#message-');
        function followIfAtEnd() {
            if (following.current && element) element.scrollTop = element.scrollHeight;
        }

        followIfAtEnd();
        const observer = new ResizeObserver(followIfAtEnd);
        observer.observe(content);
        observer.observe(element);
        return () => observer.disconnect();
    }, [branchId, hasHistory, hash]);

    function jumpToLatest() {
        const element = viewport.current;
        if (!element) return;
        following.current = true;
        element.scrollTop = element.scrollHeight;
        setShowLatest(false);
        element.focus({ preventScroll: true });
    }

    return (
        <section className={styles.timeline} aria-label={t('message.timeline')}>
            <div className={styles.transcript} ref={viewport} tabIndex={0} onScroll={trackPosition}
                aria-busy={status === 'loading'}>
                <div className={styles.timelineInner}>
                    {status === 'loading' ? (
                        <div className={styles.placeholder}>
                            <p role="status">{t('message.loading')}</p>
                            <Skeleton height={44} width="55%" aria-hidden="true" />
                            <Skeleton height={44} width="40%" className={styles.userMessage} aria-hidden="true" />
                        </div>
                    ) : status === 'error' ? (
                        <ListLoadError message={t('message.loadFailed')} errorStatus={errorStatus} onRetry={onRetry} />
                    ) : hasHistory ? (
                        <ul className={styles.messageList} ref={list}>
                            {messages.map((message) => (
                                <li key={message.id}>
                                    <MessageItem message={message} chatId={chatId} branchId={branchId} />
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <div className={styles.emptyConversation}>
                            <ChatIcon name="chats" />
                            <p role="status">{t('message.empty')}</p>
                            <p>{t('message.emptyHint')}</p>
                        </div>
                    )}
                </div>
            </div>
            {hasHistory && showLatest && (
                <Button type="button" className={styles.jumpToLatest} variant="default" size="xs"
                    onClick={jumpToLatest} leftSection={<ChatIcon name="down" />}>
                    {t('message.latest')}
                </Button>
            )}
        </section>
    );
}
