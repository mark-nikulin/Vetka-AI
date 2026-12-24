import type { Attachment, Branch, Message, MessageTransfer } from '../shared/types';
import { transferableMessages, type Workspace } from '../features/workspace/workspace';

export function newId() {
    return crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-');
}

export function nextMessageTime(messages: Message<Attachment>[], branchId: string) {
    return messages.reduce((time, message) => message.branchId === branchId
        ? Math.max(time, Date.parse(message.createdAt) + 1)
        : time, Date.now());
}

export function mergeDiscussion(data: Workspace<Attachment>, source: Branch, target: Branch, selected: Set<string>) {
    const messages: Message<Attachment>[] = [];
    const transfers: MessageTransfer[] = [];
    const start = nextMessageTime(data.messages, target.id);
    const originals = new Map(data.transfers.map((link) => [link.resultMessageId, link.sourceMessageId]));
    for (const message of transferableMessages(data, source, target)) {
        if (!selected.has(message.id)) continue;
        const id = newId();
        const originId = message.originId ?? originals.get(message.id) ?? message.id;
        const sourceMessageId = data.messages.some((item) => item.id === originId) ? originId : message.id;
        transfers.push({ id: newId(), sourceMessageId, resultMessageId: id });
        messages.push({
            id, branchId: target.id, role: message.role, content: message.content,
            attachments: message.attachments, model: message.model, originId,
            createdAt: new Date(start + messages.length).toISOString(),
        });
    }
    return { messages, transfers };
}
