import type { User } from '../../shared/types';

export const demoAccounts: { user: User; password: string }[] = [
    {
        user: { id: '00000000-0000-4000-8000-000000000001', name: 'Тестовый пользователь', email: 'test@example.com' },
        password: 'test_app',
    },
    {
        user: { id: '00000000-0000-4000-8000-000000000002', name: 'Мария', email: 'maria@example.com' },
        password: 'vetkaai-demo',
    },
];

export const users = demoAccounts.map(({ user }) => user);
