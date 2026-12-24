import 'vite/client';

interface ImportMetaEnv {
    readonly VITE_API_MODE?: 'mock' | 'prod';
    readonly VITE_API_URL?: string;
    readonly VITE_WS_URL?: string;
}
