import * as React from 'react';
import { ActionIcon, Drawer, Menu } from '@mantine/core';
import { Link, useLocation, useParams } from 'react-router';
import { useLanguage } from '../../app/i18n';
import { api } from '../../shared/api/client';
import { apiMode } from '../../shared/api/config';
import type { MockListErrorStatus } from '../../shared/api/contracts';
import { useApiList } from '../../shared/hooks/useApiList';
import styles from '../../shared/styles/Chat.module.css';
import page from '../../shared/styles/Page.module.css';
import { AppHeader } from '../../shared/ui/AppHeader';
import { ChatIcon } from '../../shared/ui/ChatIcon';
import { LinkWithBack } from '../../shared/ui/PageHeading';
import { NotFoundPage } from '../../shared/ui/NotFoundPage';
import { BranchList } from '../branches/BranchList';
import { TransferDiscussion } from '../branches/TransferDiscussion';
import { MessageForm } from '../messages/MessageForm';
import { MessageList } from '../messages/MessageList';
import { useChatMessages } from '../workspace/WorkspaceProvider';
import { ChatList } from './ChatList';

export function ChatPage() {
    const { t } = useLanguage();
    const { chats, branches, messages, send } = useChatMessages();
    const { chatId, branchId } = useParams();
    const { key: locationKey } = useLocation();
    const [navigationOpened, setNavigationOpened] = React.useState(false);
    const currentChat = chats.find((chat) => chat.id === chatId);
    const branchList = useApiList(currentChat?.id, api.branches, branches);
    const chatBranches = branchList.items ?? branches.filter((branch) => branch.chatId === chatId);
    const currentBranch = branchId
        ? chatBranches.find((branch) => branch.id === branchId)
        : chatBranches.find((branch) => branch.parentBranchId === null) ?? chatBranches[0];
    const parentBranch = chatBranches.find((branch) => branch.id === currentBranch?.parentBranchId);
    const messageList = useApiList(currentBranch?.id, api.messages, messages);

    React.useEffect(() => setNavigationOpened(false), [locationKey]);

    async function testLoadingError(path: string, status: MockListErrorStatus, reload: () => void) {
        const { failNextGet } = await import('../../mocks/browser');
        failNextGet(path, status);
        reload();
    }

    if (!currentChat || (branchId && !currentBranch && branchList.settled && branchList.status === 'success')) {
        return <><AppHeader /><NotFoundPage /></>;
    }

    const chatPath = `/chats/${encodeURIComponent(currentChat.id)}`;
    const branchPath = currentBranch && `${chatPath}/branches/${encodeURIComponent(currentBranch.id)}`;
    const navigation = (
        <>
            <section className={styles.sidebarSection}>
                <div className={styles.sidebarHeading}>
                    <h2>{t('branch.branches')}</h2>
                    <ActionIcon component={LinkWithBack} to={`${chatPath}/history`} variant="subtle" size="lg"
                        aria-label={t('history.title')} title={t('history.title')}>
                        <ChatIcon name="map" />
                    </ActionIcon>
                </div>
                <BranchList branches={branchList.items ?? []} status={branchList.status} errorStatus={branchList.errorStatus}
                    currentBranchId={currentBranch?.id} onRetry={branchList.retry} />
            </section>
            <section className={styles.sidebarSection}>
                <div className={styles.sidebarHeading}>
                    <h2><Link to="/">{t('chat.chats')}</Link></h2>
                    <ActionIcon component={LinkWithBack} to="/chats/new" variant="light" size="lg"
                        aria-label={t('chat.create')} title={t('chat.create')}>
                        <ChatIcon name="add" />
                    </ActionIcon>
                </div>
                <ChatList chats={chats} status="success" currentChatId={currentChat.id} />
            </section>
        </>
    );

    return (
        <div className={styles.shell}>
            <AppHeader title={currentChat.title} mockChecks={apiMode === 'mock' ? {
                branches: (status) => void testLoadingError(`chats/${encodeURIComponent(currentChat.id)}/branches`, status, branchList.retry),
                messages: currentBranch
                    ? (status) => void testLoadingError(`branches/${encodeURIComponent(currentBranch.id)}/messages`, status, messageList.retry)
                    : undefined,
            } : undefined} />
            <Drawer opened={navigationOpened} onClose={() => setNavigationOpened(false)} title={t('chat.navigation')}
                size="min(340px, 90vw)" closeButtonProps={{ 'aria-label': t('common.close') }}>
                {navigation}
            </Drawer>
            <div className={styles.layout}>
                <aside className={styles.sidebar} aria-label={t('chat.navigation')}>{navigation}</aside>
                <main className={styles.main}>
                    <div className={styles.conversationBar}>
                        <div className={styles.conversationBarInner}>
                            <ActionIcon className={styles.navigationToggle} variant="default" size="lg"
                                aria-label={t('chat.navigation')} aria-haspopup="dialog" onClick={() => setNavigationOpened(true)}>
                                <ChatIcon name="sidebar" />
                            </ActionIcon>
                            <div className={styles.conversationTitle}>
                                <h2 title={currentBranch?.title}>
                                    <ChatIcon name="branch" />
                                    <span>{currentBranch?.title ?? t('branch.branches')}</span>
                                </h2>
                                {parentBranch && <p title={parentBranch.title}>{t('branch.forkedFrom', { title: parentBranch.title })}</p>}
                            </div>
                            <div className={styles.chatActions}>
                                {currentBranch && !!messageList.items?.length && branches.length > 1 && <TransferDiscussion key={currentBranch.id} source={currentBranch} />}
                                <Menu position="bottom-end" withinPortal>
                                    <Menu.Target>
                                        <ActionIcon variant="subtle" color="gray" size="lg" aria-label={t('chat.actions')} title={t('chat.actions')}>
                                            <ChatIcon name="more" />
                                        </ActionIcon>
                                    </Menu.Target>
                                    <Menu.Dropdown>
                                        <Menu.Label>{t('chat.actions')}</Menu.Label>
                                        <Menu.Item component={LinkWithBack} to={`${chatPath}/edit`} leftSection={<ChatIcon name="edit" />}>
                                            {t('chat.edit')}
                                        </Menu.Item>
                                        <Menu.Item component={LinkWithBack} to={`${chatPath}/delete`} color="red" leftSection={<ChatIcon name="trash" />}>
                                            {t('chat.delete')}
                                        </Menu.Item>
                                        {branchPath && (
                                            <>
                                                <Menu.Divider />
                                                <Menu.Label>{t('branch.actions')}</Menu.Label>
                                                <Menu.Item component={LinkWithBack} to={`${branchPath}/edit`} leftSection={<ChatIcon name="edit" />}>
                                                    {t('branch.rename')}
                                                </Menu.Item>
                                                {currentBranch?.parentBranchId && (
                                                    <Menu.Item component={LinkWithBack} to={`${branchPath}/delete`} color="red" leftSection={<ChatIcon name="trash" />}>
                                                        {t('branch.delete')}
                                                    </Menu.Item>
                                                )}
                                            </>
                                        )}
                                    </Menu.Dropdown>
                                </Menu>
                            </div>
                        </div>
                    </div>
                    <MessageList messages={messageList.items ?? []}
                        status={currentBranch ? messageList.status : branchList.status} chatId={currentChat.id}
                        errorStatus={currentBranch ? messageList.errorStatus : branchList.errorStatus}
                        branchId={currentBranch?.id} onRetry={currentBranch ? messageList.retry : branchList.retry} />
                    {currentBranch && messageList.items && (
                        <div className={styles.composer}>
                            <MessageForm
                                key={currentBranch.id}
                                branchId={currentBranch.id}
                                history={messageList.items}
                                contextUnavailable={messageList.status !== 'success'}
                                onSend={(draft) => send(currentBranch.id, draft)}
                            />
                        </div>
                    )}
                </main>
            </div>
        </div>
    );
}
