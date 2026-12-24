import { useLanguage } from '../../app/i18n';
import * as React from 'react';
import { NameForm } from '../../shared/ui/NameForm';
import { useNotice } from '../../shared/ui/Notices';
import { useNavigate, useParams } from 'react-router';
import { PageHeading } from '../../shared/ui/PageHeading';
import { useChatMessages } from '../workspace/WorkspaceProvider';
import { getBranchMessages } from './branchMessages';
import { NotFoundPage } from '../../shared/ui/NotFoundPage';
import styles from '../../shared/styles/Page.module.css';

export function CreateBranchPage() {
    const { t } = useLanguage();
    const { chats, branches, messages, createBranch } = useChatMessages();
    const navigate = useNavigate();
    const notify = useNotice();
    const { chatId, branchId, messageId } = useParams();
    const chat = chats.find((item) => item.id === chatId);
    const branch = branches.find((item) => item.id === branchId && item.chatId === chatId);
    if (!chat || !branch) return <NotFoundPage />;
    const message = getBranchMessages(branch, branches, messages).find((item) => item.id === messageId);
    if (!message) return <NotFoundPage />;

    return (
        <main className={styles.narrow}>
          <div className={styles.panel}>
            <PageHeading
                title={t('branch.create')}
                fallback={`/chats/${encodeURIComponent(chat.id)}/branches/${encodeURIComponent(branch.id)}`}
            />
            <p>{t('branch.forkHint')}</p>
            <blockquote>{message.content || message.attachments?.map(({ name }) => name).join(', ')}</blockquote>
            <NameForm label={t('branch.title')} legend={t('branch.details')} submitLabel={t('branch.create')}
                onSave={async (title) => {
                    const created = await createBranch(branch, message.id, title);
                    notify(t('branch.created'));
                    navigate(`/chats/${encodeURIComponent(created.chatId)}/branches/${encodeURIComponent(created.id)}`);
                }} />
          </div>
        </main>
    );
}
