import type { Branch, Chat, Message, MessageTransfer, User } from '../types';

export const apiErrorStatuses = [400, 401, 403, 404] as const;
export type ApiErrorStatus = (typeof apiErrorStatuses)[number];
export type MockListErrorStatus = ApiErrorStatus | 500;
export type ErrorBody = { message: string };

export type Page<T> = { items: T[]; page: number; pageSize: number; total: number };
export type ChatActivity = 'all' | 'active' | 'empty';
export type ChatQuery = { q?: string; activity?: ChatActivity; page?: number; pageSize?: number };
export type ChatInput = { title: string };
export type BranchInput = { title: string; parentBranchId: string; forkMessageId: string };
export type TransferInput = { sourceBranchId: string; targetBranchId: string; messageIds: string[] };
export type TransferResult = { messages: Message[]; transfers: MessageTransfer[] };
export type LoginInput = { email: string; password: string };
export type RegisterInput = LoginInput & { name: string };
export type AuthProviderName = 'google' | 'github';
export type Session = { user: User };
export type ProviderLogin = Session | { redirectUrl: string };
export type ChatCreated = { chat: Chat; branch: Branch };
export type WorkspaceEvent = { type: 'workspace.changed' };

export type ModelDownload = {
    model: string;
    status: 'downloading' | 'ready' | 'failed';
    phase: string | null;
    completed: number | null;
    total: number | null;
    error: string | null;
};

export type Provider = { id: string; endpoint: string };
export type Connections = { endpoints: string[]; providers: Provider[] };
