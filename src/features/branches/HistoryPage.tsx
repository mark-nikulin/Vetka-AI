import * as React from 'react';
import { Skeleton } from '@mantine/core';
import { Link, useLocation, useParams } from 'react-router';
import { useLanguage } from '../../app/i18n';
import { api } from '../../shared/api/client';
import { useChatMessages } from '../workspace/WorkspaceProvider';
import { HistoryGraph } from './HistoryGraph';
import { ListLoadError } from '../../shared/ui/ListLoadError';
import { PageHeading } from '../../shared/ui/PageHeading';
import { ChatIcon } from '../../shared/ui/ChatIcon';
import { useApiList } from '../../shared/hooks/useApiList';
import { NotFoundPage } from '../../shared/ui/NotFoundPage';
import { buildHistoryGraph, type HistoryGraphData } from './historyGraphData';
import page from '../../shared/styles/Page.module.css';
import styles from './HistoryGraph.module.css';

export function HistoryPage() {
    const { t, count } = useLanguage();
    const { chats, branches, messages } = useChatMessages();
    const { chatId } = useParams();
    const { state } = useLocation();
    const chat = chats.find((item) => item.id === chatId);
    const { items, status, errorStatus, retry } = useApiList(chat?.id, api.branches, branches);
    const [list, setList] = React.useState(false);
    const previous = state?.backTo?.pathname;
    const graph = React.useMemo(() => chatId && items?.length
        ? buildHistoryGraph(chatId, items, messages, previous) : null, [chatId, items, messages, previous]);
    if (!chat) return <NotFoundPage />;

    return (
        <main className={`${page.page} ${styles.page}`}>
            <PageHeading title={t('history.title')} fallback={`/chats/${encodeURIComponent(chat.id)}`} />
            {status === 'loading' ? (
                <div aria-busy="true">
                    <p role="status">{t('history.loading')}</p>
                    <Skeleton height="var(--vetka-control-height)" width="60%" aria-hidden="true" />
                </div>
            ) : status === 'error' ? (
                <ListLoadError message={t('history.loadFailed')} errorStatus={errorStatus} onRetry={retry} />
            ) : !graph ? (
                <p role="status">{t('branch.empty')}</p>
            ) : (
                <section className={styles.panel} aria-label={chat.title}>
                    <div className={styles.header}>
                        <div className={styles.summary}>
                            <ChatIcon name="chats" />
                            <div>
                                <h2 title={chat.title}>{chat.title}</h2>
                                <span>{count('branches', graph.branches.length)} · {count('messages', graph.total)}</span>
                            </div>
                        </div>
                        <div className={styles.views} role="group" aria-label={t('history.view')}>
                            <button type="button" aria-pressed={!list} onClick={() => setList(false)}>
                                <ChatIcon name="map" />{t('history.map')}
                            </button>
                            <button type="button" aria-pressed={list} onClick={() => setList(true)}>
                                <ChatIcon name="list" />{t('history.list')}
                            </button>
                        </div>
                    </div>
                    {list ? <BranchDirectory graph={graph} /> : <HistoryGraph key={chat.id} graph={graph} />}
                </section>
            )}
        </main>
    );
}

function BranchDirectory({ graph }: { graph: HistoryGraphData }) {
    const { t, count } = useLanguage();
    return (
        <ul className={styles.directory}>
            {graph.branches.map(({ node, parent, fork }) => (
                <li key={node.id}>
                    <Link to={node.href} className={styles.entry} aria-current={graph.current === node.id ? 'location' : undefined}>
                        <ChatIcon name="branch" />
                        <strong>{node.title}</strong>
                        <span>{count('messages', node.count)}</span>
                        <ChatIcon name="chevron" />
                    </Link>
                    {parent && <div className={styles.source}>
                        {t('branch.forkedFrom', { title: parent.title })}
                        {fork && <Link to={fork.href} title={fork.title}>{fork.title || t('history.openMessage')}</Link>}
                    </div>}
                </li>
            ))}
        </ul>
    );
}
