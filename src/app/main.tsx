import { initializeLanguage } from './i18n';
import { AuthProvider, RequireSession } from '../features/auth/session';
import { ChatMessagesProvider } from '../features/workspace/WorkspaceProvider';
import { Notices } from '../shared/ui/Notices';
import { BranchManagementPage } from '../features/branches/BranchManagementPage';
import { AppHeader } from '../shared/ui/AppHeader';
import * as React from 'react';
import '@mantine/core/styles.css';
import '../shared/styles/global.css';
import { MantineProvider } from '@mantine/core';
import { cssVariablesResolver, theme } from './theme';
import { createRoot } from 'react-dom/client';
import { ChatPage } from '../features/chats/ChatPage';
import { BrowserRouter, Outlet, Route, Routes } from 'react-router';
import { AuthForm } from '../features/auth/AuthForm';
import { NotFoundPage } from '../shared/ui/NotFoundPage';
import { ChatFormPage } from '../features/chats/ChatFormPage';
import { DeleteChatPage } from '../features/chats/DeleteChatPage';
import { ChatListPage } from '../features/chats/ChatListPage';
import { HistoryPage } from '../features/branches/HistoryPage';
import { CreateBranchPage } from '../features/branches/CreateBranchPage';
import { apiMode } from '../shared/api/config';

const rootElement = document.getElementById('root');

if (!rootElement) {
    throw new Error('value not found');
}

const root = createRoot(rootElement);

async function start() {
    await initializeLanguage();
    if (apiMode === 'mock') {
        const { startMocks } = await import('../mocks/browser');
        await startMocks();
    }

    root.render(
        <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver}>
            <BrowserRouter>
                <AuthProvider>
                    <Notices>
                        <Routes>
                            <Route element={<RequireSession />}>
                                <Route element={<ChatMessagesProvider><Outlet /></ChatMessagesProvider>}>
                                    <Route path="/chats/:chatId" element={<ChatPage />} />
                                    <Route path="/chats/:chatId/branches/:branchId" element={<ChatPage />} />
                                    <Route element={<><AppHeader /><Outlet /></>}>
                                        <Route path="/" element={<ChatListPage />} />
                                        <Route path="/chats/:chatId/branches/:branchId/messages/:messageId/fork" element={<CreateBranchPage />} />
                                        <Route path="/chats/:chatId/branches/:branchId/edit" element={<BranchManagementPage />} />
                                        <Route path="/chats/:chatId/branches/:branchId/delete" element={<BranchManagementPage deleting />} />
                                        <Route path="/chats/:chatId/history" element={<HistoryPage />} />
                                        <Route path="/chats/new" element={<ChatFormPage />} />
                                        <Route path="/chats/:chatId/edit" element={<ChatFormPage />} />
                                        <Route path="/chats/:chatId/delete" element={<DeleteChatPage />} />
                                    </Route>
                                </Route>
                            </Route>
                            <Route element={<><AppHeader /><Outlet /></>}>
                                <Route path="/login" element={<AuthForm />} />
                                <Route path="/register" element={<AuthForm register />} />
                                <Route path="*" element={<NotFoundPage />} />
                            </Route>
                        </Routes>
                    </Notices>
                </AuthProvider>
            </BrowserRouter>
        </MantineProvider>
    );
}

void start().catch((error: unknown) => {
    console.error(error);
    root.render(<p role="alert">Не удалось запустить VetkaAI.</p>);
});
