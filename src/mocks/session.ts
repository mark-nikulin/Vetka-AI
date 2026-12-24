import type { AuthProviderName } from '../shared/api/contracts';
import type { User } from '../shared/types';
import { demoAccounts, users } from './fixtures/users';
import { newId } from './messages';

type Account = { user: User; salt: number[]; verifier: string };

const accountKey = 'vetkaai-mock-user';
const accountsKey = 'vetkaai-mock-accounts';
const providerUsers: Record<AuthProviderName, User> = {
    google: { id: 'mock-google', name: 'Google Demo', email: 'google@demo.example' },
    github: { id: 'mock-github', name: 'GitHub Demo', email: 'github@demo.example' },
};

function accounts(): Account[] {
    return JSON.parse(localStorage.getItem(accountsKey) ?? '[]');
}

async function verify(password: string, salt: Uint8Array<ArrayBuffer>) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100_000 }, key, 256);
    return Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function currentUser() {
    const userId = localStorage.getItem(accountKey);
    return users.find((user) => user.id === userId)
        ?? Object.values(providerUsers).find((user) => user.id === userId)
        ?? accounts().find(({ user }) => user.id === userId)?.user;
}

export async function authenticate(email: string, password: string) {
    const address = email.trim().toLowerCase();
    const demo = demoAccounts.find(({ user }) => user.email === address);
    if (demo) return password === demo.password ? demo.user : undefined;

    const account = accounts().find(({ user }) => user.email === address);
    if (account && await verify(password, new Uint8Array(account.salt)) === account.verifier) return account.user;
}

export async function registerAccount(name: string, email: string, password: string) {
    const address = email.trim().toLowerCase();
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const verifier = await verify(password, salt);
    const saved = accounts();
    if ([...users, ...Object.values(providerUsers)].some((user) => user.email === address)
        || saved.some(({ user }) => user.email === address)) return undefined;

    const user = { id: newId(), name, email: address };
    localStorage.setItem(accountsKey, JSON.stringify([...saved, { user, salt: [...salt], verifier }]));
    return user;
}

export function providerAccount(provider: string | readonly string[] | undefined) {
    return provider === 'google' || provider === 'github' ? providerUsers[provider] : undefined;
}

export function setSession(user?: User) {
    if (user) localStorage.setItem(accountKey, user.id);
    else localStorage.removeItem(accountKey);
}
