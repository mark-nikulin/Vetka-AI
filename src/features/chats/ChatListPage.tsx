import * as React from 'react';
import { NativeSelect, Pagination, TextInput } from '@mantine/core';
import { useSearchParams } from 'react-router';
import { api } from '../../shared/api/client';
import type { ChatActivity, Page } from '../../shared/api/contracts';
import { useLanguage } from '../../app/i18n';
import type { Chat } from '../../shared/types';
import { ChatList } from './ChatList';
import { ChatDetails } from './ChatDetails';
import { ChatIcon } from '../../shared/ui/ChatIcon';
import { LinkWithBack } from '../../shared/ui/PageHeading';
import { useChatMessages } from '../workspace/WorkspaceProvider';
import styles from '../../shared/styles/Page.module.css';

const pageSize = 10;
export function ChatListPage() {
    const { t, count } = useLanguage();
    const paginationLabels = {
        first: t('pagination.first'),
        previous: t('pagination.previous'),
        next: t('pagination.next'),
        last: t('pagination.last'),
    };
    const { chats, branches, messages } = useChatMessages();
    const [params, setParams] = useSearchParams();
    const q = params.get('q') ?? '';
    const rawActivity = params.get('activity');
    const activity: ChatActivity = rawActivity === 'active' || rawActivity === 'empty' ? rawActivity : 'all';
    const requestedPage = Number(params.get('page'));
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
    const [search, setSearch] = React.useState(q);
    const [result, setResult] = React.useState<Page<Chat>>();
    const [status, setStatus] = React.useState<'loading' | 'error' | 'success'>('loading');
    const [retry, setRetry] = React.useState(0);
    const [details, setDetails] = React.useState<{ chatId: string; opened: boolean }>();
    const detailsChat = chats.find((chat) => chat.id === details?.chatId);

    React.useEffect(() => setSearch(q), [q]);
    React.useEffect(() => {
        if (search.trim() === q) return;
        const timer = window.setTimeout(() => {
            setParams((previous) => {
                const next = new URLSearchParams(previous);
                if (search.trim()) next.set('q', search.trim());
                else next.delete('q');
                next.delete('page');
                return next;
            }, { replace: true });
        }, 300);
        return () => window.clearTimeout(timer);
    }, [q, search, setParams]);

    React.useEffect(() => {
        const request = new AbortController();
        setStatus('loading');
        void api.listChats({ q, activity, page, pageSize }, request.signal).then((data) => {
            if (request.signal.aborted) return;
            const finalPage = Math.max(1, Math.ceil(data.total / pageSize));
            if (page > finalPage) {
                setParams((previous) => {
                    const next = new URLSearchParams(previous);
                    if (finalPage > 1) next.set('page', String(finalPage));
                    else next.delete('page');
                    return next;
                }, { replace: true });
                return;
            }
            setResult(data);
            setStatus('success');
        }).catch(() => {
            if (!request.signal.aborted) setStatus('error');
        });
        return () => request.abort();
    }, [q, activity, page, chats, retry, setParams]);

    const lastMessageDates = React.useMemo(() => {
        const chatByBranch = new Map(branches.map(({ id, chatId }) => [id, chatId]));
        const result: Record<string, string> = {};
        for (const message of messages) {
            const chatId = chatByBranch.get(message.branchId);
            if (chatId && (!result[chatId] || Date.parse(message.createdAt) > Date.parse(result[chatId]))) {
                result[chatId] = message.createdAt;
            }
        }
        return result;
    }, [branches, messages]);
    const filtered = Boolean(q) || activity !== 'all';

    return (
        <main className={styles.page}>
            <div className={styles.directoryHeading}>
                <h1 className={styles.title}>{t('chat.listTitle')}</h1>
                <LinkWithBack className={styles.actionLink} to="/chats/new">
                    <ChatIcon name="add" />{t('chat.create')}
                </LinkWithBack>
            </div>
            {(chats.length > 0 || filtered) && (
                <div className={styles.filters}>
                    <TextInput type="search" aria-label={t('chat.search')} placeholder={t('chat.search')}
                        leftSection={<ChatIcon name="search" />} value={search}
                        onChange={(event) => setSearch(event.currentTarget.value)} />
                    <NativeSelect aria-label={t('chat.filter')} value={activity}
                        data={[
                            { value: 'all', label: t('chat.all') },
                            { value: 'active', label: t('chat.withMessages') },
                            { value: 'empty', label: t('chat.withoutMessages') },
                        ]}
                        onChange={(event) => {
                            const value = event.currentTarget.value;
                            setParams((previous) => {
                                const next = new URLSearchParams(previous);
                                if (value === 'all') next.delete('activity');
                                else next.set('activity', value);
                                next.delete('page');
                                return next;
                            });
                        }} />
                </div>
            )}
            {status === 'success' && Boolean(result?.total) && (
                <p className={styles.resultsCount} role="status">{count('chats', result?.total ?? 0)}</p>
            )}
            <ChatList chats={result?.items ?? []} status={status} lastMessageDates={lastMessageDates} showActions
                filtered={filtered} onRetry={() => setRetry((value) => value + 1)}
                onDetails={(chatId) => setDetails({ chatId, opened: true })} />
            <ChatDetails chat={detailsChat} opened={details?.opened ?? false} branches={branches} messages={messages}
                lastMessageDate={detailsChat && lastMessageDates[detailsChat.id]}
                onClose={() => setDetails((current) => current && { ...current, opened: false })} />
            {status === 'success' && result && result.total > pageSize && (
                <nav aria-label={t('pagination.chatList')}>
                    <Pagination total={Math.ceil(result.total / pageSize)} value={page}
                        getItemProps={(value) => ({ 'aria-label': `${t('pagination.page')} ${value}` })}
                        getControlProps={(control) => ({ 'aria-label': paginationLabels[control] })}
                        onChange={(value) => {
                            setParams((previous) => {
                                const next = new URLSearchParams(previous);
                                if (value > 1) next.set('page', String(value));
                                else next.delete('page');
                                return next;
                            });
                        }} />
                </nav>
            )}
        </main>
    );
}
