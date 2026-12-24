import type { Branch, Message } from '../../shared/types';
import { getBranchMessages } from './branchMessages';

export type Point = { x: number; y: number };

type GraphNode = {
    id: string;
    title: string;
    href: string;
    kind: 'branch' | 'root' | 'create' | Message['role'];
    count: number;
};

type GraphEdge = { from: string; to: string };

export const graphSize = {
    nodeWidth: 208,
    nodeHeight: 94,
    columnGap: 54,
    rowGap: 40,
    inset: 20,
    verticalBelow: 690,
};

export function buildHistoryGraph(chatId: string, branches: Branch[], messages: Message[], previous?: string) {
    const nodes = new Map<string, GraphNode>();
    const edges: GraphEdge[] = [];
    const branchIndex = new Map(branches.map((branch) => [branch.id, branch]));
    const own = messages.filter((message) => branchIndex.has(message.branchId));
    const messageIndex = new Map(own.map((message) => [message.id, message]));
    const path = (id: string) => `/chats/${encodeURIComponent(chatId)}/branches/${encodeURIComponent(id)}`;
    const active = branches.find((branch) => path(branch.id) === previous)
        ?? branches.find((branch) => !branch.parentBranchId) ?? branches[0];
    const current = `branch:${active.id}`;
    const single = branches.length === 1;

    function messageNode(parent: Branch, message: Message) {
        const id = `fork:${parent.id}:${message.id}`;
        const existing = nodes.get(id);
        if (existing) return existing;
        const node = {
            id, kind: message.role, count: 0,
            title: message.content.trim() || message.attachments?.map((item) => item.name).join(', ') || '',
            href: `${path(parent.id)}#message-${encodeURIComponent(message.id)}`,
        };
        nodes.set(id, node);
        edges.push({ from: `branch:${parent.id}`, to: id });
        return node;
    }

    const directory = branches.map((branch) => {
        const parent = branch.parentBranchId ? branchIndex.get(branch.parentBranchId) : undefined;
        const history = getBranchMessages(branch, branches, own);
        const node: GraphNode = {
            id: `branch:${branch.id}`, title: branch.title, href: path(branch.id),
            kind: parent ? 'branch' : 'root', count: history.length,
        };
        nodes.set(node.id, node);
        const message = branch.forkMessageId ? messageIndex.get(branch.forkMessageId) : undefined;
        const fork = parent && message ? messageNode(parent, message) : undefined;
        if (parent && parent.id !== branch.id) {
            edges.push({ from: fork?.id ?? `branch:${parent.id}`, to: node.id });
        }
        const last = history.at(-1);
        if (single && last) {
            const preview = messageNode(branch, last);
            const href = `${node.href}/messages/${encodeURIComponent(last.id)}/fork`;
            nodes.set('create', { id: 'create', kind: 'create', href, title: '', count: 0 });
            edges.push({ from: preview.id, to: 'create' });
        }
        return { node, parent, fork };
    });

    const ancestors = new Map(edges.map(({ from, to }) => [to, from]));
    const route = new Set<string>();
    for (let id: string | undefined = current; id && !route.has(id); id = ancestors.get(id)) route.add(id);
    return { nodes: [...nodes.values()], edges, branches: directory, current, route, single, total: own.length };
}

export type HistoryGraphData = ReturnType<typeof buildHistoryGraph>;

export function layoutHistoryGraph({ nodes, edges, route }: HistoryGraphData, vertical: boolean) {
    const children = new Map<string, string[]>();
    const linked = new Set<string>();
    for (const { from, to } of edges) {
        const siblings = children.get(from) ?? [];
        siblings.push(to);
        children.set(from, siblings);
        linked.add(to);
    }

    const positions = new Map<string, Point>();
    const visited = new Set<string>();
    const outline = vertical && [...children.values()].some((items) => items.length > 1);
    const indent = 24;
    const step = graphSize.nodeHeight + 22;
    let lanes = 0;
    let levels = 0;

    function place(id: string, depth: number): number {
        const index = visited.size;
        visited.add(id);
        const childLanes: number[] = [];
        for (const child of children.get(id) ?? []) {
            if (!visited.has(child)) childLanes.push(place(child, depth + 1));
        }
        const lane = childLanes.length > 0
            ? (childLanes[0] + childLanes[childLanes.length - 1]) / 2
            : lanes++;
        const column = vertical ? lane : depth;
        const row = vertical ? depth : lane;
        positions.set(id, outline ? { x: depth * indent, y: index * step } : {
            x: column * (graphSize.nodeWidth + graphSize.columnGap),
            y: row * (graphSize.nodeHeight + graphSize.rowGap),
        });
        levels = Math.max(levels, depth + 1);
        return lane;
    }

    for (const { id } of nodes) {
        if (!linked.has(id)) place(id, 0);
    }
    for (const { id } of nodes) {
        if (!visited.has(id)) place(id, 0);
    }

    const columns = vertical ? lanes : levels;
    const rows = vertical ? levels : lanes;
    const order = new Map([...visited].map((id, index) => [id, index]));
    return {
        nodes: [...nodes].sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)),
        positions,
        edges: [...edges].sort((a, b) => Number(route.has(a.to)) - Number(route.has(b.to))),
        outline,
        width: outline ? graphSize.nodeWidth + (levels - 1) * indent
            : columns * (graphSize.nodeWidth + graphSize.columnGap) - graphSize.columnGap,
        height: outline ? (nodes.length - 1) * step + graphSize.nodeHeight
            : rows * (graphSize.nodeHeight + graphSize.rowGap) - graphSize.rowGap,
    };
}

export function connectionPath(from: Point, to: Point, vertical: boolean, outline: boolean) {
    const { nodeWidth: w, nodeHeight: h } = graphSize;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    if (outline && dx >= 20 && dy >= h) {
        const x = from.x + 8;
        const y = to.y + h / 2;
        return `M${x},${from.y + h} V${y - 8} Q${x},${y} ${x + 8},${y} H${to.x}`;
    }
    const down = Math.abs(dx) < w || (vertical && Math.abs(dy) >= h);
    const x = down ? w / 2 : dx > 0 ? w : 0;
    const y = down ? (dy > 0 ? h : 0) : h / 2;
    const x1 = from.x + x;
    const y1 = from.y + y;
    const x2 = to.x + w - x;
    const y2 = to.y + h - y;
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;
    return down
        ? `M${x1},${y1} C${x1},${midY} ${x2},${midY} ${x2},${y2}`
        : `M${x1},${y1} C${midX},${y1} ${midX},${y2} ${x2},${y2}`;
}
