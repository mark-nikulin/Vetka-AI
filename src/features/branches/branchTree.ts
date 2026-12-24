import type { Branch } from '../../shared/types';

export function branchSubtree(branches: Branch[], id: string) {
    const ids = new Set([id]);
    const children = new Map<string, string[]>();
    for (const branch of branches) {
        if (branch.parentBranchId === null) continue;
        const siblings = children.get(branch.parentBranchId) ?? [];
        siblings.push(branch.id);
        children.set(branch.parentBranchId, siblings);
    }
    for (const parent of ids) {
        for (const child of children.get(parent) ?? []) ids.add(child);
    }
    return ids;
}
