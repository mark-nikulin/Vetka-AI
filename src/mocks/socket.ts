import { ws } from 'msw/ws';
import { socketUrl } from '../shared/api/config';
import type { WorkspaceEvent } from '../shared/api/contracts';
import { currentUser } from './session';

const socket = ws.link(socketUrl);

export const workspaceConnection = socket.addEventListener('connection', ({ client }) => {
    if (!currentUser()) client.close(4401, 'Authentication required');
});

export function notifyWorkspaceChanged() {
    const event: WorkspaceEvent = { type: 'workspace.changed' };
    socket.broadcast(JSON.stringify(event));
}
