import * as React from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { useLanguage } from '../../app/i18n';
import { useChatMessages } from '../workspace/WorkspaceProvider';
import { DeleteConfirmation } from '../../shared/ui/DeleteConfirmation';
import { NameForm } from '../../shared/ui/NameForm';
import { useNotice } from '../../shared/ui/Notices';
import { PageHeading } from '../../shared/ui/PageHeading';
import { NotFoundPage } from '../../shared/ui/NotFoundPage';
import styles from '../../shared/styles/Page.module.css';
import { branchSubtree } from './branchTree';

export function BranchManagementPage({ deleting = false }: { deleting?: boolean }) {
    const { t, count } = useLanguage();
    const { branches, renameBranch, deleteBranch } = useChatMessages();
    const { chatId, branchId } = useParams();
    const branch = branches.find((item) => item.chatId === chatId && item.id === branchId);
    const navigate = useNavigate();
    const { state } = useLocation();
    const notify = useNotice();

    if (!branch || (deleting && !branch.parentBranchId)) return <NotFoundPage />;
    const chatPath = `/chats/${encodeURIComponent(branch.chatId)}`;
    const branchPath = `${chatPath}/branches/${encodeURIComponent(branch.id)}`;

    if (deleting) {
        const children = branchSubtree(branches, branch.id).size - 1;
        const question = t('branch.deleteQuestion', { title: branch.title });
        const details = children
            ? `${question} ${t('branch.deleteSubtree')} (${count('branches', children)}).`
            : `${question} ${t('branch.deleteMessages')}`;
        return <DeleteConfirmation title={t('branch.deleteTitle')} details={details}
            onCancel={() => state?.backTo ? navigate(-1) : navigate(branchPath, { replace: true })}
            onConfirm={async () => {
                await deleteBranch(branch.id);
                notify(t('branch.deleted'));
                const parent = branch.parentBranchId;
                navigate(parent ? `${chatPath}/branches/${encodeURIComponent(parent)}` : chatPath, { replace: true });
            }} />;
    }

    return (
        <main className={styles.narrow}>
            <div className={styles.panel}>
                <PageHeading title={t('branch.rename')} fallback={branchPath} />
                <NameForm key={branch.id} initialTitle={branch.title} label={t('branch.title')} legend={t('branch.details')}
                    submitLabel={t('common.saveChanges')} onSave={async (title) => {
                        await renameBranch(branch.id, title);
                        notify(t('branch.renamed'));
                        navigate(branchPath, { replace: true });
                    }} />
            </div>
        </main>
    );
}
