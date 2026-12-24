import { useCallback, useEffect, useState } from 'react';
import { api } from '../../shared/api/client';
import { apiMode } from '../../shared/api/config';
import type { Connections } from '../../shared/api/contracts';

const demoModels = ['DeepSeek V4', 'Claude Opus 5.5', 'ChatGPT Astra 6.2'];
const preferenceKey = `vetkaai:model:${apiMode}`;

function preference(key: string) {
    try {
        return localStorage.getItem(key) ?? '';
    } catch {
        return '';
    }
}

export function useModelChoices(branchId: string) {
    const remoteKey = `vetkaai:provider:${branchId}`;
    const [remote, setRemote] = useState(() => apiMode === 'prod' ? preference(remoteKey) : '');
    const [providerId, remoteModel] = remote.split('\n');
    const [connections, setConnections] = useState<Connections>();
    const [connectionError, setConnectionError] = useState(false);
    const [models, setModels] = useState<string[] | undefined>(apiMode === 'mock' ? demoModels : undefined);
    const [error, setError] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [preferred, setPreferred] = useState(() => preference(preferenceKey));
    const provider = connections?.providers.find(({ id }) => id === providerId);

    useEffect(() => {
        if (apiMode === 'mock') return;
        const controller = new AbortController();
        void api.models(controller.signal).then(({ models }) => {
            if (!controller.signal.aborted) setModels(models);
        }).catch(() => {
            if (!controller.signal.aborted) setError(true);
        });
        void api.connections(controller.signal).then((data) => {
            if (!controller.signal.aborted) setConnections(data);
        }).catch(() => {
            if (!controller.signal.aborted) setConnectionError(true);
        });
        return () => controller.abort();
    }, [attempt]);

    const select = useCallback((name: string, id?: string) => {
        const choice = id ? `${id}\n${name}` : '';
        setRemote(choice);
        if (!id) setPreferred(name);
        try {
            if (id) localStorage.setItem(remoteKey, choice);
            else {
                localStorage.removeItem(remoteKey);
                localStorage.setItem(preferenceKey, name);
            }
        } catch {
        }
    }, [remoteKey]);

    const reload = useCallback(() => {
        setError(false);
        setConnectionError(false);
        setAttempt((current) => current + 1);
    }, []);

    return {
        models, error, select, reload, provider, connections, connectionError, setConnections,
        remoteMissing: Boolean(remote && !provider && (connections || connectionError)),
        model: remote ? (provider ? remoteModel : '') : models?.includes(preferred) ? preferred : models?.[0] ?? '',
    };
}
