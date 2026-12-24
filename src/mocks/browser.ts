import { setupWorker } from 'msw/browser';
import { http, HttpResponse } from 'msw/http';
import { apiUrl } from '../shared/api/config';
import type { MockListErrorStatus } from '../shared/api/contracts';
import { handlers } from './handlers';
import { workspaceConnection } from './socket';

const worker = setupWorker(...handlers, workspaceConnection);

export function failNextGet(path: string, status: MockListErrorStatus) {
    worker.use(http.get(apiUrl(path), () => HttpResponse.json(
        { message: `Simulated HTTP ${status}` },
        { status },
    ), { once: true }));
}

export function startMocks() {
    return worker.start({
        onUnhandledFrame: 'bypass',
        serviceWorker: { url: `${import.meta.env.BASE_URL}mockServiceWorker.js` },
    });
}
