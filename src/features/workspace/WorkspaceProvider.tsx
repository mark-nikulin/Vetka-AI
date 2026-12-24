import * as React from 'react';
import { api, ApiError, subscribeToWorkspace } from '../../shared/api/client';
import type { Workspace } from './workspace';
import { useLanguage } from '../../app/i18n';
import { useAuth } from '../auth/session';
import { branchSubtree } from '../branches/branchTree';
import type { Branch, Chat, OutgoingMessage } from '../../shared/types';

type ChatMessages = Workspace & {
    createChat: (title: string) => Promise<Chat>;
    updateChat: (chatId: string, title: string) => Promise<Chat>;
    deleteChat: (chatId: string) => Promise<void>;
    send: (branchId: string, draft: OutgoingMessage) => Promise<void>;
    createBranch: (parent: Branch, forkMessageId: string, title: string) => Promise<Branch>;
    renameBranch: (branchId: string, title: string) => Promise<void>;
    deleteBranch: (branchId: string) => Promise<void>;
    transfer: (source: Branch, target: Branch, selected: Set<string>) => Promise<string | undefined>;
};

const ChatMessagesContext = React.createContext<ChatMessages | null>(null);

export function ChatMessagesProvider({ children }: { children: React.ReactNode }) {
    const { t } = useLanguage();
    const { session, reload: reloadSession } = useAuth();
    const userId = session?.user.id;
    const [data, setData] = React.useState<Workspace | null>(null);
    const [loadFailed, setLoadFailed] = React.useState(false);
    const pending = React.useRef<AbortController | null>(null);

    const refresh = React.useCallback(async () => {
        pending.current?.abort();
        const request = new AbortController();
        pending.current = request;

        try {
            const workspace = await api.workspace(request.signal);
            if (request.signal.aborted) return;
            if (workspace.userId && workspace.userId !== userId) {
                setData(null);
                void reloadSession();
                return;
            }
            setData(workspace);
            setLoadFailed(false);
        } catch (error) {
            if (!request.signal.aborted) {
                if (error instanceof ApiError && (error.status === 401 || error.status === 403)) setData(null);
                if (error instanceof ApiError && error.status === 401) void reloadSession();
                setLoadFailed(true);
            }
        }
    }, [reloadSession, userId]);

    React.useEffect(() => {
        const disconnect = subscribeToWorkspace(() => void refresh());
        void refresh();
        return () => {
            disconnect();
            pending.current?.abort();
        };
    }, [refresh]);

    function apply(update: (current: Workspace) => Workspace) {
        setData((current) => current ? update(current) : current);
        void refresh();
    }

    async function createChat(title: string) {
        const { chat, branch } = await api.createChat({ title });
        apply((current) => ({
            ...current,
            chats: [...current.chats.filter(({ id }) => id !== chat.id), chat],
            branches: [...current.branches.filter(({ id }) => id !== branch.id), branch],
        }));
        return chat;
    }

    async function updateChat(chatId: string, title: string) {
        const chat = await api.updateChat(chatId, { title });
        apply((current) => ({
            ...current,
            chats: current.chats.map((item) => item.id === chat.id ? chat : item),
        }));
        return chat;
    }

    function removeBranches(current: Workspace, branchIds: Set<string>) {
        const messages = current.messages.filter(({ branchId }) => !branchIds.has(branchId));
        const messageIds = new Set(messages.map(({ id }) => id));
        return {
            chats: current.chats,
            branches: current.branches.filter(({ id }) => !branchIds.has(id)),
            messages,
            transfers: current.transfers.filter(({ sourceMessageId, resultMessageId }) =>
                messageIds.has(sourceMessageId) && messageIds.has(resultMessageId)),
        };
    }

    async function deleteChat(chatId: string) {
        await api.deleteChat(chatId);
        apply((current) => {
            const ids = new Set(current.branches.filter((branch) => branch.chatId === chatId).map(({ id }) => id));
            return { ...removeBranches(current, ids), chats: current.chats.filter(({ id }) => id !== chatId) };
        });
    }

    async function renameBranch(branchId: string, title: string) {
        const branch = await api.updateBranch(branchId, { title });
        apply((current) => ({ ...current, branches: current.branches.map((item) => item.id === branch.id ? branch : item) }));
    }

    async function deleteBranch(branchId: string) {
        await api.deleteBranch(branchId);
        apply((current) => removeBranches(current, branchSubtree(current.branches, branchId)));
    }

    async function send(branchId: string, draft: OutgoingMessage) {
        const message = await api.send(branchId, draft);
        apply((current) => ({
            ...current, messages: [...current.messages.filter(({ id }) => id !== message.id), message],
        }));
    }

    async function createBranch(parent: Branch, forkMessageId: string, title: string) {
        const branch = await api.createBranch(parent.chatId, { parentBranchId: parent.id, forkMessageId, title });
        apply((current) => ({
            ...current, branches: [...current.branches.filter(({ id }) => id !== branch.id), branch],
        }));
        return branch;
    }

    async function transfer(source: Branch, target: Branch, selected: Set<string>) {
        const result = await api.transfer({ sourceBranchId: source.id, targetBranchId: target.id, messageIds: [...selected] });
        const messages = new Set(result.messages.map(({ id }) => id));
        const transfers = new Set(result.transfers.map(({ id }) => id));
        apply((current) => ({
            ...current,
            messages: [...current.messages.filter(({ id }) => !messages.has(id)), ...result.messages],
            transfers: [...current.transfers.filter(({ id }) => !transfers.has(id)), ...result.transfers],
        }));
        return result.messages[0]?.id;
    }

    const retry = (
        <>
            <p role="alert">{t('chat.workspaceLoadFailed')}</p>
            <button type="button" onClick={() => { setLoadFailed(false); void refresh(); }}>{t('common.retry')}</button>
        </>
    );
    if (!data) {
        return loadFailed ? <main>{retry}</main> : <p role="status">{t('history.loading')}</p>;
    }

    return (
        <ChatMessagesContext.Provider value={{ ...data, createChat, updateChat, deleteChat, send, createBranch, renameBranch, deleteBranch, transfer }}>
            {loadFailed && retry}
            {children}
        </ChatMessagesContext.Provider>
    );
}

export function useChatMessages() {
    const context = React.useContext(ChatMessagesContext);
    if (!context) throw new Error('ChatMessagesProvider is missing');
    return context;
}
