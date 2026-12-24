import * as React from 'react';
import { ApiError } from '../api/client';

type ListResult<T> = {
    id: string;
    snapshot: T[];
    attempt: number;
    status: 'success' | 'error';
    items?: T[];
    errorStatus?: number;
};

export function useApiList<T>(
    id: string | undefined,
    load: (id: string, signal: AbortSignal) => Promise<T[]>,
    snapshot: T[],
) {
    const [result, setResult] = React.useState<ListResult<T>>();
    const [attempt, setAttempt] = React.useState(0);

    React.useEffect(() => {
        if (!id) return;
        const request = new AbortController();

        void load(id, request.signal).then((items) => {
            if (!request.signal.aborted) setResult({ id, snapshot, attempt, status: 'success', items });
        }).catch((error: unknown) => {
            if (!request.signal.aborted) {
                setResult((previous) => ({
                    id, snapshot, attempt, status: 'error',
                    items: previous?.id === id ? previous.items : undefined,
                    errorStatus: error instanceof ApiError ? error.status : undefined,
                }));
            }
        });

        return () => request.abort();
    }, [id, load, snapshot, attempt]);

    const current = result?.id === id ? result : undefined;
    const retried = current?.attempt === attempt;
    const settled = retried && current?.snapshot === snapshot;
    const status: 'loading' | 'error' | 'success' = (settled || (retried && current?.status === 'success'))
        ? current?.status ?? 'loading'
        : 'loading';

    return {
        status,
        settled,
        items: current?.items,
        errorStatus: status === 'error' ? current?.errorStatus : undefined,
        retry: () => setAttempt((value) => value + 1),
    };
}
