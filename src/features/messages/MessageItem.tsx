import { useLanguage } from '../../app/i18n';
import * as React from 'react';
import Markdown from 'react-markdown';
import { Loader } from '@mantine/core';
import { Link, useLocation } from 'react-router';
import { useChatMessages } from '../workspace/WorkspaceProvider';
import type { DemoReplyPlayback, Message } from '../../shared/types';
import { ChatIcon } from '../../shared/ui/ChatIcon';
import { LinkWithBack } from '../../shared/ui/PageHeading';
import page from '../../shared/styles/Page.module.css';
import { AttachmentList } from './AttachmentList';
import styles from '../../shared/styles/Chat.module.css';

type MessageItemProps = {
    message: Message;
    chatId: string;
    branchId?: string;
}

function useReplyProgress(playback?: DemoReplyPlayback) {
    const startsAt = playback?.startsAt ?? 0;
    const duration = playback?.durationMs ?? 0;
    const mode = playback?.mode;
    const [now, setNow] = React.useState(Date.now);

    React.useEffect(() => {
        if (!duration) return;
        const endsAt = startsAt + duration;
        let timer: number | undefined;
        function tick() {
            const current = Date.now();
            setNow(current);
            if (current < endsAt) timer = window.setTimeout(tick, mode === 'gradual' ? 65 : endsAt - current);
        }

        tick();
        return () => window.clearTimeout(timer);
    }, [startsAt, duration, mode]);

    return duration > 0 ? Math.min(1, Math.max(0, (now - startsAt) / duration)) : 1;
}

export function MessageItem({ message, chatId, branchId }: MessageItemProps) {
    const { t, language } = useLanguage();
    const { transfers, messages, branches } = useChatMessages();
    const transfer = transfers.find((item) => item.resultMessageId === message.id);
    const original = transfer && messages.find((item) => item.id === transfer.sourceMessageId);
    const source = original && branches.find((branch) => branch.id === original.branchId);
    const { hash, key } = useLocation();
    const articleRef = React.useRef<HTMLElement>(null);
    const isTarget = hash === `#message-${encodeURIComponent(message.id)}`;
    const isUser = message.role === 'user';
    const progress = useReplyProgress(message.demoPlayback);
    const generating = progress < 1;
    const words = React.useMemo(() => message.demoPlayback?.mode === 'gradual'
        ? message.content.match(/\S+\s*/gu) ?? [] : [], [message.content, message.demoPlayback?.mode]);
    const visibleContent = generating ? words.slice(0, Math.floor(words.length * progress)).join('') : message.content;
    const timestamp = new Date(message.createdAt).toLocaleString(language, {
        dateStyle: 'short',
        timeStyle: 'short',
    });

    React.useEffect(() => {
        const article = articleRef.current;
        if (!isTarget || !article) return;
        article.focus({ preventScroll: true });
        article.scrollIntoView({ block: 'center' });
    }, [isTarget, key]);

    return (
        <article
            className={isUser ? `${styles.message} ${styles.userMessage}` : styles.message}
            id={`message-${message.id}`}
            ref={articleRef}
            tabIndex={-1}
            data-history-target={isTarget || undefined}
            data-demo-reply={Boolean(message.demoPlayback) || undefined}
            data-generating={generating || undefined}
        >
            <div className={styles.messageMeta}>
                <span className={styles.messageAuthor}>{isUser ? t('message.you') : t('message.assistant')}</span>
                <time dateTime={message.createdAt}>{timestamp}</time>
            </div>
            {generating && !visibleContent ? (
                <p className={`${styles.messageBubble} ${styles.replyLoading}`} role="status">
                    <Loader size="xs" color="gray" aria-hidden="true" />{t('message.preparing')}
                </p>
            ) : visibleContent && (isUser || generating ? (
                <p className={styles.messageBubble} aria-hidden={generating || undefined}>{visibleContent}</p>
            ) : (
                <div className={styles.markdown}>
                    <Markdown skipHtml disallowedElements={['img']} components={{
                        a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
                    }}>{visibleContent}</Markdown>
                </div>
            ))}
            {!!message.attachments?.length && <AttachmentList attachments={message.attachments} />}
            <div className={styles.messageActions}>
                {source && original && (
                    <Link className={page.messageLink}
                        to={`/chats/${encodeURIComponent(source.chatId)}/branches/${encodeURIComponent(source.id)}#message-${encodeURIComponent(original.id)}`}>
                        <ChatIcon name="source" /><span>{t('transfer.source')} · {source.title}</span>
                    </Link>
                )}
                {branchId && !generating && (
                    <LinkWithBack
                        className={page.messageLink}
                        to={`/chats/${encodeURIComponent(chatId)}/branches/${encodeURIComponent(branchId)}/messages/${encodeURIComponent(message.id)}/fork`}
                        aria-label={t('branch.createFromMessage')}
                    >
                        <ChatIcon name="branch" />{t('branch.create')}
                    </LinkWithBack>
                )}
            </div>
        </article>
    );
}
