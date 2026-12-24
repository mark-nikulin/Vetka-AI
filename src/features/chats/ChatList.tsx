import { ActionIcon, Button, Menu, Skeleton } from '@mantine/core';
import { Link } from 'react-router';
import { useLanguage } from '../../app/i18n';
import type { Chat } from '../../shared/types';
import styles from '../../shared/styles/Chat.module.css';
import { ChatIcon } from '../../shared/ui/ChatIcon';
import { LinkWithBack } from '../../shared/ui/PageHeading';

type ChatListProps = {
    chats: Chat[];
    status: 'loading' | 'error' | 'success';
    lastMessageDates?: Record<string, string>;
    currentChatId?: string;
    showActions?: boolean;
    filtered?: boolean;
    onRetry?: () => void;
    onDetails?: (chatId: string) => void;
};

export function ChatList({
    chats, status, lastMessageDates, currentChatId, showActions = false, filtered = false, onRetry, onDetails,
}: ChatListProps) {
    const { t, language } = useLanguage();
    if (status === 'loading') {
        return (
            <div aria-busy="true">
                <p role="status">{t('chat.loading')}</p>
                <Skeleton height={72} aria-hidden="true" />
            </div>
        );
    }

    if (status === 'error') {
        return <div><p role="alert">{t('chat.loadFailed')}</p>
            {onRetry && <Button type="button" onClick={onRetry}>{t('common.retry')}</Button>}
        </div>;
    }

    if (chats.length === 0) {
        return (
            <div className={styles.emptyConversation}>
                <ChatIcon name="chats" />
                <p role="status">{t(filtered ? 'chat.noMatches' : 'chat.empty')}</p>
                <p>{t(filtered ? 'chat.noMatchesHint' : 'chat.emptyHint')}</p>
            </div>
        );
    }

    const dateFormat = new Intl.DateTimeFormat(language, { dateStyle: 'short', timeStyle: 'short' });
    return (
        <nav aria-label={t('chat.chats')}>
            <ul className={showActions ? styles.list : styles.sideList}>
                {chats.map((chat) => {
                    const href = `/chats/${encodeURIComponent(chat.id)}`;
                    const lastMessage = lastMessageDates?.[chat.id];
                    return (
                        <li className={showActions ? styles.chatCard : undefined} key={chat.id}>
                            <Link className={showActions ? styles.cardLink : styles.sideLink} to={href}
                                aria-label={chat.title} aria-describedby={showActions ? `meta-${encodeURIComponent(chat.id)}` : undefined}
                                aria-current={chat.id === currentChatId ? 'location' : undefined}>
                                <ChatIcon name="chats" />
                                {showActions ? (
                                    <span>
                                        <span className={styles.cardTitle}>{chat.title}</span>
                                        <span className={styles.cardMeta} id={`meta-${encodeURIComponent(chat.id)}`}>
                                            {lastMessage ? <>{t('chat.lastMessage')} <time dateTime={lastMessage}>{dateFormat.format(new Date(lastMessage))}</time></>
                                                : t('message.empty')}
                                        </span>
                                    </span>
                                ) : <span>{chat.title}</span>}
                            </Link>
                            {showActions && (
                                <Menu position="bottom-end" withinPortal>
                                    <Menu.Target>
                                        <ActionIcon variant="subtle" color="gray" size="lg"
                                            aria-label={t('chat.menuFor', { title: chat.title })}>
                                            <ChatIcon name="more" />
                                        </ActionIcon>
                                    </Menu.Target>
                                    <Menu.Dropdown>
                                        {onDetails && (
                                            <Menu.Item leftSection={<ChatIcon name="info" />} onClick={() => onDetails(chat.id)}>
                                                {t('common.details')}
                                            </Menu.Item>
                                        )}
                                        <Menu.Item component={LinkWithBack} to={`${href}/edit`} leftSection={<ChatIcon name="edit" />}>
                                            {t('common.rename')}
                                        </Menu.Item>
                                        <Menu.Item component={LinkWithBack} to={`${href}/delete`} color="red" leftSection={<ChatIcon name="trash" />}>
                                            {t('common.delete')}
                                        </Menu.Item>
                                    </Menu.Dropdown>
                                </Menu>
                            )}
                        </li>
                    );
                })}
            </ul>
        </nav>
    );
}
