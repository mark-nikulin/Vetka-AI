import { useLayoutEffect, useRef } from 'react';
import { Menu } from '@mantine/core';
import { useLanguage } from '../../app/i18n';
import { ChatIcon } from '../../shared/ui/ChatIcon';
import styles from './ModelButton.module.css';

type Props = {
    model: string;
    onOpen: () => void;
    demoModels?: string[];
    onSelect: (name: string) => void;
};

export function ModelButton({ model, onOpen, demoModels, onSelect }: Props) {
    const { t } = useLanguage();
    const label = useRef<HTMLSpanElement>(null);
    const drag = useRef({ start: 0, offset: 0, moved: false });
    const title = model || t('models.choose');
    useLayoutEffect(() => {
        const el = label.current;
        if (!el) return;
        function updateEdges() {
            if (!el) return;
            el.toggleAttribute('data-left', el.scrollLeft > 1);
            el.toggleAttribute('data-right', el.scrollWidth - el.clientWidth - el.scrollLeft > 1);
        }
        const observer = new ResizeObserver(updateEdges);
        observer.observe(el);
        el.addEventListener('scroll', updateEdges);
        return () => {
            observer.disconnect();
            el.removeEventListener('scroll', updateEdges);
        };
    }, [title]);

    const trigger = (
        <button type="button" className={styles.trigger} title={title}
            aria-label={model ? t('models.change', { model }) : title}
            aria-haspopup={demoModels ? 'menu' : 'dialog'}
            onClick={demoModels ? undefined : onOpen}
            onClickCapture={(event) => {
                if (event.detail && drag.current.moved) event.stopPropagation();
            }}
            onKeyDown={(event) => {
                const el = label.current;
                if (!el || el.scrollWidth <= el.clientWidth) return;
                if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                    event.preventDefault();
                    el.scrollLeft += event.key === 'ArrowRight' ? 40 : -40;
                }
            }}
            onPointerDown={(event) => {
                const el = label.current;
                drag.current.moved = false;
                if (event.pointerType !== 'mouse' || event.button !== 0 || !el || el.scrollWidth <= el.clientWidth) return;
                drag.current = { start: event.clientX, offset: el.scrollLeft, moved: false };
                event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
                if (event.pointerType !== 'mouse' || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
                const distance = drag.current.start - event.clientX;
                if (Math.abs(distance) > 4) drag.current.moved = true;
                if (label.current && drag.current.moved) label.current.scrollLeft = drag.current.offset + distance;
            }}>
            <span className={styles.name} key={title} ref={label}>{title}</span>
            <ChatIcon name="chevron" />
        </button>
    );
    if (!demoModels) return trigger;
    return (
        <Menu position="top-end">
            <Menu.Target>{trigger}</Menu.Target>
            <Menu.Dropdown>
                {demoModels.map((name) => <Menu.Item key={name} onClick={() => onSelect(name)}>{name}</Menu.Item>)}
            </Menu.Dropdown>
        </Menu>
    );
}
