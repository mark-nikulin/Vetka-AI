import type { Attachment } from '../shared/types';
import type { Workspace } from '../features/workspace/workspace';
import { branches } from './fixtures/branches';
import { chats } from './fixtures/chats';
import { messages } from './fixtures/messages';

export type Database = Workspace<Attachment>;

const initial: Database = { chats, branches, messages, transfers: [] };
const stores = ['chats', 'branches', 'messages', 'transfers'] as const;
type Changes<T> = {
    result: T;
    put?: Partial<Database>;
    remove?: Partial<Record<keyof Database, string[]>>;
};

function openDatabase(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('vetkaai-workspace', 2);
        request.onupgradeneeded = () => {
            for (const name of stores) {
                if (request.result.objectStoreNames.contains(name)) continue;
                const store = request.result.createObjectStore(name, { keyPath: 'id' });
                for (const row of initial[name]) store.add(row);
            }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function transaction<T>(mode: IDBTransactionMode, operation: (data: Database) => Changes<T>): Promise<T> {
    const db = await openDatabase();
    try {
        return await new Promise<T>((resolve, reject) => {
            const tx = db.transaction([...stores], mode);
            const chats = tx.objectStore('chats').getAll();
            const branches = tx.objectStore('branches').getAll();
            const messages = tx.objectStore('messages').getAll();
            const transfers = tx.objectStore('transfers').getAll();
            let result: T;
            let failure: unknown;

            transfers.onsuccess = () => {
                try {
                    const changes = operation({ chats: chats.result, branches: branches.result, messages: messages.result, transfers: transfers.result });
                    if (mode === 'readwrite') {
                        for (const name of stores) {
                            const store = tx.objectStore(name);
                            for (const id of changes.remove?.[name] ?? []) store.delete(id);
                            for (const row of changes.put?.[name] ?? []) store.put(row);
                        }
                    }
                    result = changes.result;
                } catch (error) {
                    failure = error;
                    tx.abort();
                }
            };
            tx.oncomplete = () => resolve(result);
            tx.onabort = () => reject(failure ?? tx.error);
        });
    } finally {
        db.close();
    }
}

export function read<T>(select: (data: Database) => T) {
    return transaction('readonly', (data) => ({ result: select(data) }));
}

export function write<T>(mutate: (data: Database) => Changes<T>) {
    return transaction('readwrite', mutate);
}
