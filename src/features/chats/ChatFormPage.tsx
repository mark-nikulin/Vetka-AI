import { useLanguage } from '../../app/i18n';
import * as React from 'react';
import { useNavigate, useParams } from 'react-router';
import { NameForm } from '../../shared/ui/NameForm';
import { useNotice } from '../../shared/ui/Notices';
import { PageHeading } from '../../shared/ui/PageHeading';
import { useChatMessages } from '../workspace/WorkspaceProvider';
import { NotFoundPage } from '../../shared/ui/NotFoundPage';
import styles from '../../shared/styles/Page.module.css';

export function ChatFormPage() {
    const { t } = useLanguage();
    const { chats, createChat, updateChat } = useChatMessages();
    const { chatId } = useParams();
    const navigate = useNavigate();
    const notify = useNotice();
    const chat = chatId ? chats.find((item) => item.id === chatId) : undefined;

    if (chatId && !chat) {
        return <NotFoundPage />;
    }

    async function save(title: string) {
        const saved = chat ? await updateChat(chat.id, title) : await createChat(title);
        notify(chat ? t('chat.renamed') : t('chat.createdSuccess'));
        navigate(`/chats/${encodeURIComponent(saved.id)}`, { replace: true });
    }

    return (
        <main className={styles.narrow}>
          <div className={styles.panel}>
            <PageHeading
                title={chat ? t('chat.editTitle') : t('chat.newTitle')}
                fallback={chat ? `/chats/${encodeURIComponent(chat.id)}` : '/'}
            />
            <NameForm key={chat?.id ?? 'new'} initialTitle={chat?.title} label={t('chat.title')}
                legend={t('chat.details')} submitLabel={chat ? t('common.saveChanges') : t('chat.create')} onSave={save} />
          </div>
        </main>
    );
}
