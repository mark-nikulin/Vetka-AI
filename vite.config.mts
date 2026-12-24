import { defineConfig } from 'vite';

export default defineConfig({
    server: {
        strictPort: true,
        fs: {
            deny: [
                '.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**',
                '**/data/**', '**/.vetka/**', '**/*.sqlite*', '**/*.db', '**/*.db-*',
            ],
        },
        proxy: {
            '/api': {
                target: 'http://127.0.0.1:3000',
                ws: true,
            },
        },
    },
});
