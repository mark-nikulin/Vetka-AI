import * as React from 'react';
import { ChatIcon } from '../../shared/ui/ChatIcon';
import { Link, useLocation } from 'react-router';
import { useLanguage } from '../../app/i18n';
import { connectionPath, graphSize, layoutHistoryGraph } from './historyGraphData';
import type { HistoryGraphData, Point } from './historyGraphData';
import styles from './HistoryGraph.module.css';

type Drag = {
    pointerId: number;
    nodeId?: string;
    start: Point;
    origin: Point;
    moved: boolean;
};

const zero = { x: 0, y: 0 };
const keyboardStep = 24;
const keyOffsets: Record<string, Point | undefined> = {
    ArrowLeft: { x: -keyboardStep, y: 0 },
    ArrowRight: { x: keyboardStep, y: 0 },
    ArrowUp: { x: 0, y: -keyboardStep },
    ArrowDown: { x: 0, y: keyboardStep },
};

export function HistoryGraph({ graph }: { graph: HistoryGraphData }) {
    const { t, count } = useLanguage();
    const location = useLocation();
    const hintId = React.useId();
    const viewportRef = React.useRef<HTMLDivElement>(null);
    const drag = React.useRef<Drag | null>(null);
    const suppressClick = React.useRef<string | undefined>(undefined);
    const [viewport, setViewport] = React.useState({ width: 0, height: 0 });
    const [offsets, setOffsets] = React.useState<Record<string, Point>>({});
    const [pan, setPan] = React.useState(zero);
    const [scale, setScale] = React.useState<number | 'fit' | null>(null);
    const [dragging, setDragging] = React.useState(false);

    React.useLayoutEffect(() => {
        const element = viewportRef.current;
        if (!element) return;
        const measure = () => setViewport({ width: element.clientWidth, height: element.clientHeight });
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    const vertical = viewport.width < graphSize.verticalBelow;
    const layout = React.useMemo(() => layoutHistoryGraph(graph, vertical), [graph, vertical]);
    const fitScale = Math.min(
        1,
        Math.max(1, viewport.width - 2 * graphSize.inset) / layout.width,
        Math.max(1, viewport.height - 2 * graphSize.inset) / layout.height,
    );
    const zoom = scale === 'fit' ? fitScale : scale ?? Math.max(0.84, fitScale);
    const minZoom = Math.min(0.25, fitScale);
    const maxZoom = 2;
    const active = layout.positions.get(graph.current) ?? zero;
    function centerAxis(size: number, space: number, focus: number) {
        if (scale !== null || size * zoom <= space) return size / 2;
        const half = (space / 2 - graphSize.inset) / zoom;
        return Math.max(half, Math.min(size - half, focus));
    }
    const center = {
        x: centerAxis(layout.width, viewport.width, active.x + graphSize.nodeWidth / 2),
        y: centerAxis(layout.height, viewport.height, active.y + graphSize.nodeHeight / 2),
    };
    const stage = {
        x: viewport.width / 2 - center.x * zoom + pan.x,
        y: viewport.height / 2 - center.y * zoom + pan.y,
    };
    const positions = new Map([...layout.positions].map(([id, position]) => {
        const shift = offsets[id] ?? zero;
        return [id, { x: position.x + shift.x, y: position.y + shift.y }];
    }));

    function changeZoom(factor: number) {
        const nextZoom = Math.max(minZoom, Math.min(maxZoom, zoom * factor));
        const ratio = nextZoom / zoom;
        setScale(nextZoom);
        setPan({
            x: pan.x * ratio + (layout.width / 2 - center.x) * nextZoom,
            y: pan.y * ratio + (layout.height / 2 - center.y) * nextZoom,
        });
    }

    function resetView() {
        setPan(zero);
        setScale('fit');
        setOffsets({});
    }

    function beginDrag(event: React.PointerEvent<HTMLElement>, nodeId?: string) {
        if (nodeId) event.stopPropagation();
        if (!event.isPrimary || event.button !== 0 || drag.current) return;
        if (nodeId && (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)) return;
        suppressClick.current = undefined;
        drag.current = {
            pointerId: event.pointerId,
            nodeId,
            start: { x: event.clientX, y: event.clientY },
            origin: nodeId ? offsets[nodeId] ?? zero : pan,
            moved: false,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
    }

    function moveDrag(event: React.PointerEvent<HTMLDivElement>) {
        const active = drag.current;
        if (!active || active.pointerId !== event.pointerId) return;
        const x = event.clientX - active.start.x;
        const y = event.clientY - active.start.y;
        if (!active.moved) {
            if (Math.hypot(x, y) < 5) return;
            active.moved = true;
            setDragging(true);
        }

        const { nodeId, origin } = active;
        if (nodeId) {
            setOffsets((previous) => ({
                ...previous,
                [nodeId]: { x: origin.x + x / zoom, y: origin.y + y / zoom },
            }));
        } else {
            setPan({ x: origin.x + x, y: origin.y + y });
        }
    }

    function finishDrag(event: React.PointerEvent<HTMLDivElement>) {
        const active = drag.current;
        if (active?.pointerId !== event.pointerId) return;
        if (active.moved) suppressClick.current = active.nodeId;
        drag.current = null;
        setDragging(false);
    }

    function keepVisible(position: Point) {
        function displacement(start: number, extent: number, available: number) {
            const inset = graphSize.inset;
            if (start < inset) return inset - start;
            return Math.min(0, available - inset - start - extent);
        }
        const x = displacement(stage.x + position.x * zoom, graphSize.nodeWidth * zoom, viewport.width);
        const y = displacement(stage.y + position.y * zoom, graphSize.nodeHeight * zoom, viewport.height);
        if (x || y) setPan((previous) => ({ x: previous.x + x, y: previous.y + y }));
    }

    function moveWithKeyboard(event: React.KeyboardEvent, nodeId?: string, position?: Point) {
        const delta = keyOffsets[event.key];
        if (!delta || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        if (nodeId && position) {
            event.stopPropagation();
            setOffsets((previous) => {
                const shift = previous[nodeId] ?? zero;
                return { ...previous, [nodeId]: { x: shift.x + delta.x / zoom, y: shift.y + delta.y / zoom } };
            });
            keepVisible({ x: position.x + delta.x / zoom, y: position.y + delta.y / zoom });
        } else {
            setPan((previous) => ({ x: previous.x - delta.x, y: previous.y - delta.y }));
        }
    }

    const labels = {
        root: t('history.chatStart'),
        branch: t('history.branch'),
        assistant: t('message.assistant'),
        user: t('message.you'),
        create: t('history.fromMessage'),
    };
    const hint = graph.single
        ? t(graph.total ? 'history.singleHint' : 'history.emptyHint')
        : t('history.instructions');

    return (
        <div className={styles.graph} data-single={graph.single} data-empty={!graph.total}>
            <div
                className={styles.viewport}
                data-outline={layout.outline}
                ref={viewportRef}
                role="region"
                aria-label={t('history.title')}
                aria-describedby={hintId}
                tabIndex={0}
                data-dragging={dragging || undefined}
                onPointerDown={(event) => beginDrag(event)}
                onPointerMove={moveDrag}
                onPointerUp={finishDrag}
                onPointerCancel={finishDrag}
                onLostPointerCapture={finishDrag}
                onKeyDown={(event) => moveWithKeyboard(event)}
            >
                {viewport.width > 0 && (
                    <div className={styles.stage} style={{ transform: `translate(${stage.x}px, ${stage.y}px) scale(${zoom})` }}>
                        <svg className={styles.edges} aria-hidden="true">
                            <defs>
                                <marker id={hintId + '-tip'} viewBox="0 0 8 8" refX="8" refY="4"
                                    markerWidth="5" markerHeight="5" orient="auto">
                                    <path d="M0 0 8 4 0 8Z" fill="context-stroke" />
                                </marker>
                            </defs>
                            {layout.edges.map(({ from, to }) => {
                                const source = positions.get(from);
                                const target = positions.get(to);
                                if (!source || !target) return null;
                                return <path key={to} d={connectionPath(source, target, vertical, layout.outline)}
                                    className={styles.edge} data-route={graph.route.has(to)} data-preview={to === 'create'}
                                    markerEnd={`url(#${hintId}-tip)`} />;
                            })}
                        </svg>
                        {layout.nodes.map((node) => {
                            const position = positions.get(node.id);
                            if (!position) return null;
                            const isBranch = node.kind === 'branch' || node.kind === 'root';
                            const create = node.kind === 'create';
                            const current = node.id === graph.current;
                            const title = create ? t('branch.create') : node.title || t('history.openMessage');
                            return (
                                <Link
                                    key={node.id}
                                    className={styles.node}
                                    to={node.href}
                                    state={create ? { backTo: { pathname: location.pathname } } : undefined}
                                    title={title}
                                    aria-current={current ? 'location' : undefined}
                                    draggable={false}
                                    data-kind={node.kind}
                                    style={{ transform: `translate(${position.x}px, ${position.y}px)` }}
                                    onPointerDown={(event) => beginDrag(event, node.id)}
                                    onClick={(event) => {
                                        if (event.detail > 0 && suppressClick.current === node.id) {
                                            event.preventDefault();
                                            suppressClick.current = undefined;
                                        }
                                    }}
                                    onFocus={() => {
                                        if (!drag.current) keepVisible(position);
                                    }}
                                    onKeyDown={(event) => moveWithKeyboard(event, node.id, position)}
                                >
                                    <span className={styles.kind}>
                                        <ChatIcon name={isBranch ? 'branch' : create ? 'add' : 'chats'} />
                                        {isBranch || create ? labels[node.kind] :
                                            <>{t(graph.single ? 'history.last' : 'history.fork')} · {labels[node.kind]}</>}
                                        {current && <span className={styles.current}>{t('history.current')}</span>}
                                    </span>
                                    <span className={styles.nodeTitle}>{title}</span>
                                    {isBranch && <span className={styles.count}>{count('messages', node.count)}</span>}
                                </Link>
                            );
                        })}
                    </div>
                )}
            </div>
            <div className={styles.footer}>
                <p className={styles.hint} id={hintId}>{hint}</p>
                <div className={styles.toolbar} role="group" aria-label={t('history.controls')}>
                    <button type="button" aria-label={t('history.zoomOut')} title={t('history.zoomOut')}
                        disabled={zoom <= minZoom} onClick={() => changeZoom(0.8)}><ChatIcon name="minus" /></button>
                    <output className={styles.zoom} aria-label={t('history.zoom')}>{Math.round(zoom * 100)}%</output>
                    <button type="button" aria-label={t('history.zoomIn')} title={t('history.zoomIn')}
                        disabled={zoom >= maxZoom} onClick={() => changeZoom(1.25)}><ChatIcon name="add" /></button>
                    <button type="button" aria-label={t('history.reset')} title={t('history.reset')}
                        onClick={resetView}><ChatIcon name="fit" /></button>
                </div>
            </div>
        </div>
    );
}
