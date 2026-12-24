import { http, HttpResponse } from 'msw/http';
import { apiUrl } from '../shared/api/config';
import type { ApiErrorStatus, ErrorBody } from '../shared/api/contracts';
import type { Attachment, Branch, Chat, ContextEntry, Message, OutgoingMessage } from '../shared/types';
import { branchSubtree } from '../features/branches/branchTree';
import { getBranchMessages } from '../features/branches/branchMessages';
import { read, write, type Database } from './database';
import { createDemoReply } from './demoReplies';
import { mergeDiscussion, newId, nextMessageTime } from './messages';
import { authenticate, currentUser, providerAccount, registerAccount, setSession } from './session';
import { notifyWorkspaceChanged } from './socket';

class MockError extends Error {
    constructor(readonly status: ApiErrorStatus, message: string) {
        super(message);
    }
}

type RequestInfo = { request: Request; params: Record<string, string | readonly string[] | undefined> };
type Resolver = (info: RequestInfo) => Promise<Response> | Response;

function endpoint(resolve: Resolver) {
    return async (info: RequestInfo) => {
        try {
            return await resolve(info);
        } catch (error) {
            if (error instanceof MockError) {
                return HttpResponse.json<ErrorBody>({ message: error.message }, { status: error.status });
            }
            return HttpResponse.json<ErrorBody>({ message: 'Mock storage is unavailable' }, { status: 500 });
        }
    };
}

function authenticatedUser() {
    const user = currentUser();
    if (!user) throw new MockError(401, 'Authentication required');
    return user;
}

function ownChat(data: Database, id: RequestInfo['params'][string], userId: string) {
    const chat = data.chats.find((item) => item.id === id);
    if (!chat) throw new MockError(404, 'Chat not found');
    if (chat.userId !== userId) throw new MockError(403, 'Access to this chat is denied');
    return chat;
}

function ownBranch(data: Database, id: RequestInfo['params'][string], userId: string) {
    const branch = data.branches.find((item) => item.id === id);
    if (!branch) throw new MockError(404, 'Branch not found');
    ownChat(data, branch.chatId, userId);
    return branch;
}

function visibleWorkspace(data: Database, userId: string): Database {
    const chats = data.chats.filter((item) => item.userId === userId);
    const chatIds = new Set(chats.map((item) => item.id));
    const branches = data.branches.filter((item) => chatIds.has(item.chatId));
    const branchIds = new Set(branches.map((item) => item.id));
    const messages = data.messages.filter((item) => branchIds.has(item.branchId));
    const messageIds = new Set(messages.map((item) => item.id));
    const transfers = data.transfers.filter((item) => messageIds.has(item.resultMessageId) && messageIds.has(item.sourceMessageId));
    return { chats, branches, messages, transfers };
}

function publicMessage(message: Message<Attachment>): Message {
    return {
        ...message,
        attachments: message.attachments?.map(({ id, file }) => ({
            id,
            name: file.name,
            type: file.type,
            path: `messages/${encodeURIComponent(message.id)}/attachments/${id}`,
        })),
    };
}

function parseObject(input: unknown): Record<string, unknown> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new MockError(400, 'Expected an object');
    return input as Record<string, unknown>;
}

async function readJson(request: Request) {
    return parseObject(await request.json().catch(() => null));
}

function requiredString(value: unknown, field: string) {
    if (typeof value !== 'string' || !value.trim()) throw new MockError(400, `${field} is required`);
    return value.trim();
}

function ids(value: unknown): number[] {
    if (!Array.isArray(value) || !value.every((id) => typeof id === 'number' && Number.isSafeInteger(id) && id >= 0)) {
        throw new MockError(400, 'Expected numeric attachment IDs');
    }
    return value;
}

function requestHistory(value: unknown): ContextEntry[] {
    if (!Array.isArray(value)) throw new MockError(400, 'history must be an array');
    return value.map((item) => {
        const entry = parseObject(item);
        return { messageId: requiredString(entry.messageId, 'messageId'), attachmentIds: ids(entry.attachmentIds) };
    });
}

async function readDraft(request: Request): Promise<OutgoingMessage> {
    const data = await request.formData().catch(() => null);
    const metadata = data?.get('message');
    if (!data || typeof metadata !== 'string') throw new MockError(400, 'Missing message metadata');
    let input: Record<string, unknown>;
    try {
        input = parseObject(JSON.parse(metadata));
    } catch {
        throw new MockError(400, 'Invalid message metadata');
    }
    if (typeof input.content !== 'string') throw new MockError(400, 'content must be a string');
    if (input.thinking !== undefined && typeof input.thinking !== 'boolean') throw new MockError(400, 'thinking must be a boolean');
    const content = input.content.trim();
    const attachments: Attachment[] = [];
    for (const [key, file] of data) {
        if (key === 'message') continue;
        if (!/^file:(0|[1-9]\d*)$/.test(key) || typeof file === 'string') throw new MockError(400, 'Invalid attachment');
        const id = Number(key.slice(5));
        if (!Number.isSafeInteger(id) || attachments.some((item) => item.id === id)) {
            throw new MockError(400, 'Invalid attachment ID');
        }
        attachments.push({ id, file });
    }
    const includedAttachmentIds = ids(input.includedAttachmentIds);
    if (includedAttachmentIds.some((id) => !attachments.some((item) => item.id === id))) {
        throw new MockError(400, 'Unknown attachment in request context');
    }
    if (!content && !includedAttachmentIds.length) throw new MockError(400, 'Message is empty');
    return { content, attachments, includedAttachmentIds, model: requiredString(input.model, 'model'), history: requestHistory(input.history), thinking: input.thinking };
}

function removedBranches(data: Database, branches: Set<string>) {
    const messages = new Set(data.messages.filter((item) => branches.has(item.branchId)).map((item) => item.id));
    const transfers = data.transfers.filter((item) => messages.has(item.sourceMessageId) || messages.has(item.resultMessageId));
    return { branches: [...branches], messages: [...messages], transfers: transfers.map((item) => item.id) };
}

function readPositiveInteger(value: string | null, fallback: number, max = Number.MAX_SAFE_INTEGER) {
    if (value === null) return fallback;
    const number = Number(value);
    if (!/^\d+$/.test(value) || number < 1 || number > max) throw new MockError(400, 'Invalid pagination parameters');
    return number;
}

function updated<T extends object>(body: T, status = 200) {
    notifyWorkspaceChanged();
    return HttpResponse.json(body, { status });
}

export const handlers = [
    http.get(apiUrl('session'), endpoint(() => HttpResponse.json({ user: authenticatedUser() }))),
    http.post(apiUrl('session'), endpoint(async ({ request }) => {
        const body = await readJson(request);
        if (typeof body.password !== 'string' || !body.password) throw new MockError(400, 'password is required');
        const user = await authenticate(requiredString(body.email, 'email'), body.password);
        if (!user) throw new MockError(401, 'Invalid credentials');
        setSession(user);
        return updated({ user });
    })),
    http.post(apiUrl('accounts'), endpoint(async ({ request }) => {
        const body = await readJson(request);
        const name = requiredString(body.name, 'name');
        const email = requiredString(body.email, 'email');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof body.password !== 'string' || body.password.length < 8) {
            throw new MockError(400, 'Enter a valid email address and a password with at least 8 characters');
        }
        const user = await registerAccount(name, email, body.password);
        if (!user) throw new MockError(400, 'An account with this email already exists');
        setSession(user);
        return updated({ user }, 201);
    })),
    http.post(apiUrl('session/providers/:provider'), endpoint(({ params }) => {
        const user = providerAccount(params.provider);
        if (!user) throw new MockError(404, 'Provider not found');
        setSession(user);
        return updated({ user });
    })),
    http.delete(apiUrl('session'), endpoint(() => {
        setSession();
        notifyWorkspaceChanged();
        return new HttpResponse(null, { status: 204 });
    })),
    http.get(apiUrl('workspace'), endpoint(async () => {
        const { id } = authenticatedUser();
        const data = await read((data) => visibleWorkspace(data, id));
        return HttpResponse.json({ ...data, messages: data.messages.map(publicMessage) });
    })),
    http.get(apiUrl('chats'), endpoint(async ({ request }) => {
        const user = authenticatedUser();
        const params = new URL(request.url).searchParams;
        const page = readPositiveInteger(params.get('page'), 1);
        const pageSize = readPositiveInteger(params.get('pageSize'), 20, 100);
        const q = params.get('q')?.trim().toLowerCase() ?? '';
        const activity = params.get('activity') ?? 'all';
        if (activity !== 'all' && activity !== 'active' && activity !== 'empty') throw new MockError(400, 'Invalid chat filter');
        const items = await read(({ chats, branches, messages }) => {
            const activeBranches = new Set(messages.map(({ branchId }) => branchId));
            const activeChats = new Set(branches.filter(({ id }) => activeBranches.has(id)).map(({ chatId }) => chatId));
            return chats.filter((chat) => chat.userId === user.id && chat.title.toLowerCase().includes(q)
                && (activity === 'all' || activeChats.has(chat.id) === (activity === 'active')))
                .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
        });
        const start = (page - 1) * pageSize;
        return HttpResponse.json({ items: items.slice(start, start + pageSize), page, pageSize, total: items.length });
    })),
    http.get(apiUrl('chats/:chatId'), endpoint(async ({ params }) => {
        const { id } = authenticatedUser();
        return HttpResponse.json(await read((data) => ownChat(data, params.chatId, id)));
    })),
    http.post(apiUrl('chats'), endpoint(async ({ request }) => {
        const user = authenticatedUser();
        const title = requiredString((await readJson(request)).title, 'title');
        const chat: Chat = { id: newId(), userId: user.id, title, createdAt: new Date().toISOString() };
        const branch: Branch = { id: newId(), chatId: chat.id, parentBranchId: null, forkMessageId: null, title: 'Основная' };
        return updated(await write(() => ({ result: { chat, branch }, put: { chats: [chat], branches: [branch] } })), 201);
    })),
    http.patch(apiUrl('chats/:chatId'), endpoint(async ({ request, params }) => {
        const { id } = authenticatedUser();
        const title = requiredString((await readJson(request)).title, 'title');
        return updated(await write((data) => {
            const chat = { ...ownChat(data, params.chatId, id), title };
            return { result: chat, put: { chats: [chat] } };
        }));
    })),
    http.delete(apiUrl('chats/:chatId'), endpoint(async ({ params }) => {
        const { id } = authenticatedUser();
        await write((data) => {
            const chat = ownChat(data, params.chatId, id);
            const branches = new Set(data.branches.filter((item) => item.chatId === chat.id).map((item) => item.id));
            return { result: null, remove: { chats: [chat.id], ...removedBranches(data, branches) } };
        });
        notifyWorkspaceChanged();
        return new HttpResponse(null, { status: 204 });
    })),
    http.get(apiUrl('chats/:chatId/branches'), endpoint(async ({ params }) => {
        const { id } = authenticatedUser();
        return HttpResponse.json(await read((data) => {
            const chat = ownChat(data, params.chatId, id);
            return data.branches.filter((item) => item.chatId === chat.id);
        }));
    })),
    http.post(apiUrl('chats/:chatId/branches'), endpoint(async ({ request, params }) => {
        const { id } = authenticatedUser();
        const body = await readJson(request);
        const title = requiredString(body.title, 'title');
        const parentBranchId = requiredString(body.parentBranchId, 'parentBranchId');
        const forkMessageId = requiredString(body.forkMessageId, 'forkMessageId');
        return updated(await write((data) => {
            const chat = ownChat(data, params.chatId, id);
            const parent = ownBranch(data, parentBranchId, id);
            if (parent.chatId !== chat.id) throw new MockError(400, 'Parent branch belongs to another chat');
            const fork = getBranchMessages(parent, data.branches, data.messages).find((item) => item.id === forkMessageId);
            if (!fork) throw new MockError(404, 'Fork message not found in the parent history');
            const branch = { id: newId(), chatId: chat.id, parentBranchId, forkMessageId, title };
            return { result: branch, put: { branches: [branch] } };
        }), 201);
    })),
    http.patch(apiUrl('branches/:branchId'), endpoint(async ({ request, params }) => {
        const { id } = authenticatedUser();
        const title = requiredString((await readJson(request)).title, 'title');
        return updated(await write((data) => {
            const branch = { ...ownBranch(data, params.branchId, id), title };
            return { result: branch, put: { branches: [branch] } };
        }));
    })),
    http.delete(apiUrl('branches/:branchId'), endpoint(async ({ params }) => {
        const { id } = authenticatedUser();
        await write((data) => {
            const branch = ownBranch(data, params.branchId, id);
            if (!branch.parentBranchId) throw new MockError(400, 'Delete the chat to remove its main branch');
            return { result: null, remove: removedBranches(data, branchSubtree(data.branches, branch.id)) };
        });
        notifyWorkspaceChanged();
        return new HttpResponse(null, { status: 204 });
    })),
    http.get(apiUrl('branches/:branchId/messages'), endpoint(async ({ params }) => {
        const { id } = authenticatedUser();
        const history = await read((data) => getBranchMessages(ownBranch(data, params.branchId, id), data.branches, data.messages));
        return HttpResponse.json(history.map(publicMessage));
    })),
    http.post(apiUrl('branches/:branchId/messages'), endpoint(async ({ request, params }) => {
        const { id } = authenticatedUser();
        const draft = await readDraft(request);
        const saved = await write((data) => {
            const branch = ownBranch(data, params.branchId, id);
            const history = new Map(getBranchMessages(branch, data.branches, data.messages).map((item) => [item.id, item]));
            for (const entry of draft.history) {
                const item = history.get(entry.messageId);
                if (!item || entry.attachmentIds.some((id) => !item.attachments?.some((file) => file.id === id))) {
                    throw new MockError(400, 'Invalid history selection');
                }
            }
            const messageId = newId();
            const result: Message<Attachment> = {
                id: messageId, branchId: branch.id, role: 'user', content: draft.content,
                attachments: draft.attachments, model: draft.model,
                createdAt: new Date(nextMessageTime(data.messages, branch.id)).toISOString(),
                requestContext: [...draft.history, { messageId, attachmentIds: draft.includedAttachmentIds }],
            };
            const reply = createDemoReply(branch.chatId, result, draft.thinking);
            return { result, put: { messages: reply ? [result, reply] : [result] } };
        });
        return updated(publicMessage(saved), 201);
    })),
    http.get(apiUrl('messages/:messageId/attachments/:attachmentId'), endpoint(async ({ params }) => {
        const { id } = authenticatedUser();
        const { file } = await read((data) => {
            const message = data.messages.find((item) => item.id === params.messageId);
            if (!message) throw new MockError(404, 'Message not found');
            ownBranch(data, message.branchId, id);
            const attachment = message.attachments?.find((item) => String(item.id) === params.attachmentId);
            if (!attachment) throw new MockError(404, 'Attachment not found');
            return attachment;
        });
        const filename = encodeURIComponent(file.name).replace(/['()*]/g, (char) => '%' + char.charCodeAt(0).toString(16));
        return new HttpResponse(file, {
            headers: {
                'Content-Type': file.type || 'application/octet-stream',
                'Content-Disposition': `attachment; filename*=UTF-8''${filename}`,
                'X-Content-Type-Options': 'nosniff',
            },
        });
    })),
    http.get(apiUrl('chats/:chatId/transfers'), endpoint(async ({ params }) => {
        const { id } = authenticatedUser();
        return HttpResponse.json(await read((data) => {
            const chat = ownChat(data, params.chatId, id);
            const visible = visibleWorkspace(data, id);
            const branches = new Set(visible.branches.filter((item) => item.chatId === chat.id).map((item) => item.id));
            const messages = new Set(visible.messages.filter((item) => branches.has(item.branchId)).map((item) => item.id));
            return visible.transfers.filter((item) => messages.has(item.sourceMessageId) || messages.has(item.resultMessageId));
        }));
    })),
    http.post(apiUrl('transfers'), endpoint(async ({ request }) => {
        const { id } = authenticatedUser();
        const body = await readJson(request);
        const sourceId = requiredString(body.sourceBranchId, 'sourceBranchId');
        const targetId = requiredString(body.targetBranchId, 'targetBranchId');
        const { messageIds } = body;
        if (sourceId === targetId || !Array.isArray(messageIds) || !messageIds.length || !messageIds.every((item) => typeof item === 'string' && item)) {
            throw new MockError(400, 'Choose messages and a different destination branch');
        }
        const result = await write((data) => {
            const source = ownBranch(data, sourceId, id);
            const target = ownBranch(data, targetId, id);
            const sourceMessages = new Set(getBranchMessages(source, data.branches, data.messages).map((item) => item.id));
            if (messageIds.some((item) => !sourceMessages.has(item))) throw new MockError(400, 'Message is outside the source history');
            const additions = mergeDiscussion(data, source, target, new Set(messageIds));
            return { result: additions, put: additions };
        });
        return updated({ ...result, messages: result.messages.map(publicMessage) }, result.messages.length ? 201 : 200);
    })),
    http.all(apiUrl('*'), () => HttpResponse.json<ErrorBody>({ message: 'API route not found' }, { status: 404 })),
];
