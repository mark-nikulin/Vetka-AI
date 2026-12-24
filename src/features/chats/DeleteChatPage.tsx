import * as React from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { useLanguage } from '../../app/i18n';
import { useChatMessages } from '../workspace/WorkspaceProvider';
import { DeleteConfirmation } from '../../shared/ui/DeleteConfirmation';
import { useNotice } from '../../shared/ui/Notices';
import { NotFoundPage } from '../../shared/ui/NotFoundPage';

export function DeleteChatPage() {
    const { t } = useLanguage();
    const { chats, deleteChat } = useChatMessages();
    const { chatId } = useParams();
    const chat = chats.find((item) => item.id === chatId);
    const navigate = useNavigate();
    const { state } = useLocation();
    const notify = useNotice();

    if (!chat) return <NotFoundPage />;

    return (
        <DeleteConfirmation title={t('chat.deleteTitle')} details={t('chat.deleteQuestion', { title: chat.title })}
            onCancel={() => state?.backTo ? navigate(-1) : navigate(`/chats/${encodeURIComponent(chat.id)}`, { replace: true })}
            onConfirm={async () => {
                await deleteChat(chat.id);
                notify(t('chat.deleted'));
                navigate(state?.backTo?.pathname === '/' ? state.backTo : '/', { replace: true });
            }} />
    );
}
