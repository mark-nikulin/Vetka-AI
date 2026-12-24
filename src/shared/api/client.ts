import { apiMode, apiUrl, socketUrl } from './config';
import type { Branch, Chat, Message, OutgoingMessage } from '../types';
import type { Workspace } from '../../features/workspace/workspace';
import type {
    Connections, Provider, BranchInput, ChatCreated, ChatInput, ChatQuery, ErrorBody, LoginInput,
    ModelDownload, Page, Session, TransferInput, TransferResult, WorkspaceEvent, AuthProviderName, RegisterInput, ProviderLogin,
} from './contracts';

export class ApiError extends Error {
    constructor(readonly status: number, message: string) {
        super(message);
        this.name = 'ApiError';
    }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
    const response = await fetch(apiUrl(path), { credentials: 'include', ...options });
    if (!response.ok) {
        const error: Partial<ErrorBody> = await response.json().catch(() => ({}));
        throw new ApiError(response.status, error?.message || response.statusText || 'Request failed');
    }
    return response.status === 204 ? undefined as T : await response.json();
}

function json(method: 'POST' | 'PATCH', value: object): RequestInit {
    return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) };
}

const chatPath = (id: string) => `chats/${encodeURIComponent(id)}`;
const messagePath = (branchId: string) => `branches/${encodeURIComponent(branchId)}/messages`;

export const api = {
    workspace: (signal?: AbortSignal) => request<Workspace & { userId?: string }>('workspace', { signal }),
    models: (signal?: AbortSignal) => request<{ models: string[] }>('models', { signal }),
    connections: (signal: AbortSignal) => request<Connections>('providers', { signal }),
    connect: (endpoint: string, apiKey: string) =>
        request<Provider>('providers', { ...json('POST', { endpoint, apiKey }), redirect: 'error' }),
    disconnect: (id: string) => request<void>(`providers/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    remoteModels: (id: string, signal: AbortSignal) =>
        request<{ models: string[] }>(`providers/${encodeURIComponent(id)}/models`, { signal }),
    transcribe(id: string, model: string, file: Blob, signal: AbortSignal) {
        const body = new FormData();
        body.set('model', model);
        body.set('file', file, 'voice');
        return request<{ text: string }>(`providers/${encodeURIComponent(id)}/transcriptions`,
            { method: 'POST', body, signal, redirect: 'error' });
    },
    searchModels: (q: string, signal: AbortSignal) =>
        request<{ models: string[] }>(`models/search?${new URLSearchParams({ q })}`, { signal }),
    modelVariants: (name: string, signal: AbortSignal) =>
        request<{ models: string[] }>(`models/variants?${new URLSearchParams({ name })}`, { signal }),
    modelDownload: (signal: AbortSignal) => request<{ pull: ModelDownload | null }>('models/pull', { signal }),
    downloadModel: (model: string) => request<{ pull: ModelDownload }>('models/pull', json('POST', { model })),
    listChats(query: ChatQuery = {}, signal?: AbortSignal) {
        const params = new URLSearchParams();
        if (query.q !== undefined) params.set('q', query.q);
        if (query.activity !== undefined) params.set('activity', query.activity);
        if (query.page !== undefined) params.set('page', String(query.page));
        if (query.pageSize !== undefined) params.set('pageSize', String(query.pageSize));
        return request<Page<Chat>>(`chats?${params}`, { signal });
    },
    createChat: (input: ChatInput) => request<ChatCreated>('chats', json('POST', input)),
    updateChat: (id: string, input: ChatInput) => request<Chat>(chatPath(id), json('PATCH', input)),
    deleteChat: (id: string) => request<void>(chatPath(id), { method: 'DELETE' }),
    branches: (chatId: string, signal?: AbortSignal) => request<Branch[]>(`${chatPath(chatId)}/branches`, { signal }),
    createBranch: (chatId: string, input: BranchInput) => request<Branch>(`${chatPath(chatId)}/branches`, json('POST', input)),
    updateBranch: (id: string, input: { title: string }) => request<Branch>(`branches/${encodeURIComponent(id)}`, json('PATCH', input)),
    deleteBranch: (id: string) => request<void>(`branches/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    messages: (branchId: string, signal?: AbortSignal) => request<Message[]>(messagePath(branchId), { signal }),
    send(branchId: string, draft: OutgoingMessage) {
        const { attachments, ...input } = draft;
        const form = new FormData();
        form.set('message', JSON.stringify(input));
        for (const { id, file } of attachments) form.set(`file:${id}`, file);
        return request<Message>(messagePath(branchId), { method: 'POST', body: form });
    },
    transfer: (input: TransferInput) => request<TransferResult>('transfers', json('POST', input)),
    session: () => request<Session>('session'),
    login: (input: LoginInput) => request<Session>('session', json('POST', input)),
    register: (input: RegisterInput) => request<Session>('accounts', json('POST', input)),
    providerLogin: (provider: AuthProviderName) => request<ProviderLogin>(`session/providers/${provider}`, { method: 'POST' }),
    logout: () => request<void>('session', { method: 'DELETE' }),
};

export function subscribeToWorkspace(onChange: () => void) {
    let socket: WebSocket;
    let retry: number | undefined;
    let stopped = false;

    function onMessage(event: MessageEvent) {
        if (typeof event.data !== 'string') return;
        try {
            const payload: Partial<WorkspaceEvent> | null = JSON.parse(event.data);
            if (payload?.type === 'workspace.changed') onChange();
        } catch {
        }
    }

    function connect() {
        socket = new WebSocket(socketUrl);
        socket.addEventListener('message', onMessage);
        if (apiMode === 'prod') {
            socket.addEventListener('open', onChange);
            socket.addEventListener('close', () => {
                if (!stopped && retry === undefined) {
                    retry = window.setTimeout(() => {
                        retry = undefined;
                        connect();
                        onChange();
                    }, 3000);
                }
            });
        }
    }

    connect();
    return () => {
        stopped = true;
        window.clearTimeout(retry);
        socket.removeEventListener('message', onMessage);
        socket.removeEventListener('open', onChange);
        socket.close();
    };
}
