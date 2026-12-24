import type { Attachment, Message } from '../../shared/types';

export const messages: Message<Attachment>[] = [
    { id: '30000000-0000-4000-8000-000000000001', branchId: '20000000-0000-4000-8000-000000000001', role: 'user', content: 'Как начать работу с React?', createdAt: '2026-11-24T10:05:00Z' },
    { id: '30000000-0000-4000-8000-000000000002', branchId: '20000000-0000-4000-8000-000000000001', role: 'assistant', content: 'Ты можешь начать с создания компонентов.', createdAt: '2026-11-24T10:06:00Z' },
    { id: '30000000-0000-4000-8000-000000000003', branchId: '20000000-0000-4000-8000-000000000002', role: 'user', content: 'Какие инструменты понадобятся для проекта?', createdAt: '2026-11-24T10:10:00Z' },
    { id: '30000000-0000-4000-8000-000000000004', branchId: '20000000-0000-4000-8000-000000000002', role: 'assistant', content: 'Для проекта понадобятся React, TypeScript и Vite.', createdAt: '2026-11-24T10:11:00Z' },
];
