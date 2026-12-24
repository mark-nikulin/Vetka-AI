export type User = {
    id: string;
    name: string;
    email: string;
};

export type Chat = {
    id: string;
    userId: string;
    title: string;
    createdAt: string;
};

export type DemoReplyPlayback = {
    mode: 'gradual' | 'instant';
    startsAt: number;
    durationMs: number;
};

export type Message<TAttachment = SavedAttachment> = {
    id: string;
    branchId: string;
    role: 'user' | 'assistant';
    content: string;
    createdAt: string;
    attachments?: TAttachment[];
    model?: string;
    originId?: string;
    requestContext?: ContextEntry[];
    demoPlayback?: DemoReplyPlayback;
};

export type Attachment = {
    id: number;
    file: File;
};

export type SavedAttachment = {
    id: number;
    name: string;
    type: string;
    path: string;
};

export type ContextEntry = {
    messageId: string;
    attachmentIds: number[];
};

export type OutgoingMessage = {
    content: string;
    attachments: Attachment[];
    model: string;
    providerId?: string;
    thinking?: boolean;
    history: ContextEntry[];
    includedAttachmentIds: number[];
};

export type Branch = {
    id: string;
    chatId: string;
    parentBranchId: string | null;
    forkMessageId: string | null;
    title: string;
};

export type MessageTransfer = {
    id: string;
    sourceMessageId: string;
    resultMessageId: string;
};
