import type { Branch } from '../../shared/types';

export const branches: Branch[] = [
    { id: '20000000-0000-4000-8000-000000000001', chatId: '10000000-0000-4000-8000-000000000001', title: 'Основная', parentBranchId: null, forkMessageId: null },
    { id: '20000000-0000-4000-8000-000000000002', chatId: '10000000-0000-4000-8000-000000000001', title: 'Вопросы по React', parentBranchId: '20000000-0000-4000-8000-000000000001', forkMessageId: '30000000-0000-4000-8000-000000000002' },
    { id: '20000000-0000-4000-8000-000000000003', chatId: '10000000-0000-4000-8000-000000000002', title: 'Основная', parentBranchId: null, forkMessageId: null },
];
