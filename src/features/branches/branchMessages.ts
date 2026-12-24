import type { Branch, Message } from '../../shared/types';

export function getBranchMessages<T>(branch: Branch, branches: Branch[], messages: Message<T>[]): Message<T>[] {
    const byId = new Map(branches.map((item) => [item.id, item]));
    const lineage = new Map<string, Branch>();
    let current: Branch | undefined = branch;

    while (current?.chatId === branch.chatId && !lineage.has(current.id)) {
        lineage.set(current.id, current);
        current = current.parentBranchId && current.forkMessageId ? byId.get(current.parentBranchId) : undefined;
    }

    const ownMessages = new Map<string, Message<T>[]>();
    for (const message of messages) {
        if (!lineage.has(message.branchId)) continue;
        const list = ownMessages.get(message.branchId);
        if (list) list.push(message);
        else ownMessages.set(message.branchId, [message]);
    }

    const history: Message<T>[] = [];
    for (const current of [...lineage.values()].reverse()) {
        if (current.forkMessageId) {
            const cutoff = history.findIndex((message) => message.id === current.forkMessageId);
            history.length = cutoff + 1;
        }
        const own = ownMessages.get(current.id) ?? [];
        own.sort((first, second) => Date.parse(first.createdAt) - Date.parse(second.createdAt));
        for (const message of own) history.push(message);
    }
    return history;
}
