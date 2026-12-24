import type { Branch, Chat, Message, MessageTransfer, SavedAttachment } from '../../shared/types';
import { getBranchMessages } from '../branches/branchMessages';

export type Workspace<T = SavedAttachment> = {
    chats: Chat[];
    branches: Branch[];
    messages: Message<T>[];
    transfers: MessageTransfer[];
};

export function transferableMessages<T>(data: Workspace<T>, source: Branch, target: Branch) {
    const originals = new Map(data.transfers.map((link) => [link.resultMessageId, link.sourceMessageId]));
    const originalId = (message: Message<T>) => message.originId ?? originals.get(message.id) ?? message.id;
    const seen = new Set(getBranchMessages(target, data.branches, data.messages).map(originalId));
    return getBranchMessages(source, data.branches, data.messages).filter((message) => {
        const id = originalId(message);
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
    });
}
