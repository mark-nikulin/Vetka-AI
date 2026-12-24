import { Button, PasswordInput, Textarea, TextInput, createTheme } from '@mantine/core';
import type { CSSVariablesResolver } from '@mantine/core';
import controls from '../shared/styles/Controls.module.css';
import { graphSize } from '../features/branches/historyGraphData';

const layout = {
    contentWidth: '1152px',
    formWidth: '672px',
    chatDetailsWidth: '496px',
    readingWidth: '832px',
    messageWidth: '576px',
    sidebarWidth: '272px',
    borderWidth: '1px',
    focusWidth: '3px',
    focusOffset: '3px',
    controlHeight: '38px',
    brandIconSize: '28px',
    flagSize: '17px',
    chevronSize: '6px',
    chatMinHeight: '85vh',
    shellMinHeight: '100dvh',
    graphHeight: 'clamp(360px, 52vh, 552px)',
    graphGrid: '20px',
};

const fontWeights = {
    semibold: '600',
    card: '650',
    brand: '750',
};

const compactSpacing = {
    tight: '4px',
    small: '8px',
};

export const dangerColor = 'red';

export const theme = createTheme({
    primaryColor: 'blue',
    defaultRadius: 'md',
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    spacing: { xs: '10px', sm: '12px', md: '16px', lg: '20px', xl: '32px' },
    fontSizes: { xs: '12px', sm: '14px', md: '16px', lg: '18px', xl: '20px' },
    radius: { xs: '2px', sm: '4px', md: '8px', lg: '16px', xl: '32px' },
    headings: {
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        sizes: {
            h1: { fontSize: '34px' },
            h2: { fontSize: '26px' },
            h3: { fontSize: '22px' },
            h4: { fontSize: '18px' },
            h5: { fontSize: '16px' },
            h6: { fontSize: '14px' },
        },
    },
    components: {
        Button: Button.extend({ classNames: { root: controls.button } }),
        TextInput: TextInput.extend({ classNames: { input: controls.input } }),
        Textarea: Textarea.extend({ classNames: { input: controls.input } }),
        PasswordInput: PasswordInput.extend({ classNames: { input: controls.input } }),
    },
});

export const cssVariablesResolver: CSSVariablesResolver = () => ({
    variables: {
        '--vetka-content-width': layout.contentWidth,
        '--vetka-form-width': layout.formWidth,
        '--vetka-chat-details-width': layout.chatDetailsWidth,
        '--vetka-reading-width': layout.readingWidth,
        '--vetka-message-width': layout.messageWidth,
        '--vetka-sidebar-width': layout.sidebarWidth,
        '--vetka-border-width': layout.borderWidth,
        '--vetka-focus-width': layout.focusWidth,
        '--vetka-focus-offset': layout.focusOffset,
        '--vetka-control-height': layout.controlHeight,
        '--vetka-brand-icon-size': layout.brandIconSize,
        '--vetka-flag-size': layout.flagSize,
        '--vetka-chevron-size': layout.chevronSize,
        '--vetka-chat-min-height': layout.chatMinHeight,
        '--vetka-shell-min-height': layout.shellMinHeight,
        '--vetka-graph-height': layout.graphHeight,
        '--vetka-graph-grid': layout.graphGrid,
        '--vetka-graph-node-width': `${graphSize.nodeWidth}px`,
        '--vetka-graph-node-height': `${graphSize.nodeHeight}px`,
        '--vetka-spacing-tight': compactSpacing.tight,
        '--vetka-spacing-small': compactSpacing.small,
        '--vetka-font-weight-semibold': fontWeights.semibold,
        '--vetka-font-weight-card': fontWeights.card,
        '--vetka-font-weight-brand': fontWeights.brand,
    },
    light: {},
    dark: {},
});
