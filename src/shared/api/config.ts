const mode = import.meta.env.VITE_API_MODE?.trim() || 'mock';

if (mode !== 'mock' && mode !== 'prod') {
    throw new Error('VITE_API_MODE must be mock or prod');
}

const httpUrl = import.meta.env.VITE_API_URL?.trim();
const wsUrl = import.meta.env.VITE_WS_URL?.trim();

function absoluteUrl(value: string | undefined, variable: string, protocols: string[]) {
    const url = value && URL.canParse(value) ? new URL(value) : undefined;
    if (!url || !protocols.includes(url.protocol) || url.search || url.hash) {
        throw new Error(`Set ${variable} to an absolute URL with protocol ${protocols.join(' or ')}`);
    }
    return url.href;
}

export const apiMode = mode;
const base = mode === 'prod' && httpUrl
    ? absoluteUrl(httpUrl, 'VITE_API_URL', ['http:', 'https:'])
    : new URL('/api/', window.location.origin).href;

export const apiUrl = (path: string) => new URL(path.replace(/^\//, ''), `${base.replace(/\/$/, '')}/`).href;
export const socketUrl = mode === 'prod' && wsUrl
    ? absoluteUrl(wsUrl, 'VITE_WS_URL', ['ws:', 'wss:'])
    : apiUrl('events').replace(/^http/, 'ws');
