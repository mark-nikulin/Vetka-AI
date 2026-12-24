import * as React from 'react';

const paths = {
    account: 'M20 21H4v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5z M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
    back: 'M19 12H5 M12 5l-7 7 7 7',
    send: 'M12 20V4 M5 11l7-7 7 7',
    add: 'M12 5v14 M5 12h14',
    chats: 'M20 5H4v12h4v4l5-4h7z M8 9h8 M8 13h5',
    info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 11v5 M12 8h.01',
    list: 'M8 6h13 M8 12h13 M8 18h13 M3 6h.5 M3 12h.5 M3 18h.5',
    fit: 'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5',
    minus: 'M5 12h14',
    map: 'M3 3h6v5H3z M15 3h6v5h-6z M9 16h6v5H9z M6 8v4h12V8 M12 12v4',
    edit: 'M14 6l4 4 M4 20l4.5-1 12-12a2.8 2.8 0 0 0-4-4l-12 12z',
    trash: 'M4 6h16 M9 6V3h6v3 M6 6l1 14h10l1-14 M10 10v6 M14 10v6',
    transfer: 'M3 7h16l-4-4 M21 17H5l4 4',
    branch: 'M6 8v8 M6 15c8 0 12-3 12-7 M6 3a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z M6 16a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z M18 3a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
    more: 'M5 11a1 1 0 1 1 0 2 1 1 0 0 1 0-2 M12 11a1 1 0 1 1 0 2 1 1 0 0 1 0-2 M19 11a1 1 0 1 1 0 2 1 1 0 0 1 0-2',
    sidebar: 'M3 4h18v16H3z M9 4v16 M5.8 8h.4 M5.8 12h.4',
    down: 'M12 4v16 M6 14l6 6 6-6',
    search: 'M16 16l4 4 M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0z',
    context: 'M3 8l9-5 9 5-9 5z M3 12l9 5 9-5 M3 16l9 5 9-5',
    thinking: 'M9 17c0-3-4-4-4-8a7 7 0 0 1 14 0c0 4-4 5-4 8z M10 21h4',
    mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 11v1a7 7 0 0 0 14 0v-1 M12 19v3 M9 22h6',
    file: 'M14 3H5v18h14V8z M14 3v5h5 M8 12h8 M8 16h5',
    attach: 'M8 13l6-6a3 3 0 0 1 4 4l-8 8a5 5 0 0 1-7-7l9-9 M8 13a1 1 0 0 0 2 2l7-7',
    chevron: 'M6 9l6 6 6-6',
    source: 'M10 6l-5 5 5 5 M5 11h9a5 5 0 0 1 5 5v3',
};

export function ChatIcon({ name }: { name: keyof typeof paths }) {
    return (
        <svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d={paths[name]} />
        </svg>
    );
}
