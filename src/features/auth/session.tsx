import * as React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { api, ApiError } from '../../shared/api/client';
import type { Session } from '../../shared/api/contracts';
import { useLanguage } from '../../app/i18n';

type SessionState = Session | null | undefined;
type AuthState = {
    session: SessionState;
    failed: boolean;
    setSession: (session: Session | null) => void;
    reload: () => Promise<void>;
};

const AuthContext = React.createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [session, setSession] = React.useState<SessionState>(undefined);
    const [failed, setFailed] = React.useState(false);
    const reload = React.useCallback(async () => {
        setFailed(false);
        try {
            setSession(await api.session());
        } catch (error) {
            if (error instanceof ApiError && error.status === 401) setSession(null);
            else setFailed(true);
        }
    }, []);

    React.useEffect(() => { void reload(); }, [reload]);

    return <AuthContext.Provider value={{ session, failed, setSession, reload }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
    const auth = React.useContext(AuthContext);
    if (!auth) throw new Error('AuthProvider is missing');
    return auth;
}

export function RequireSession() {
    const { session, failed, reload } = useAuth();
    const { t } = useLanguage();
    const from = useLocation();
    if (failed) return <main><p role="alert">{t('auth.sessionCheckFailed')}</p>
        <button type="button" onClick={() => void reload()}>{t('common.retry')}</button>
    </main>;
    if (session === undefined) return <p role="status">{t('auth.checkingSession')}</p>;
    if (!session) return <Navigate to="/login" replace state={{ from: from.pathname + from.search + from.hash }} />;
    return <Outlet key={session.user.id} />;
}
