import type {
    GraphEdge,
    GraphNode
} from "../../types/graph.types";

export interface LayoutPosition {
    x: number;
    y: number;
}

export interface GraphLayout {
    /** Position for every node, including nodes without connections. */
    positions: Map<string, LayoutPosition>;
    /** Dependency layer for connected nodes only (0 = no upstream dependency). */
    layers: Map<string, number>;
    /** Edges whose endpoints both exist in the node list (self-loops removed). */
    validEdges: GraphEdge[];
    layerCount: number;
}

export const LAYER_SPACING_X = 340;
export const NODE_SPACING_Y = 130;

const ISOLATED_COLUMNS = 4;
const ISOLATED_GAP = 80;

function compareNodes(a: GraphNode, b: GraphNode): number {
    return (
        a.filePath.localeCompare(b.filePath) ||
        a.startLine - b.startLine ||
        a.name.localeCompare(b.name)
    );
}

function findBackEdges(
    nodes: GraphNode[],
    edges: GraphEdge[],
    outgoing: Map<string, number[]>
): Set<number> {
    const state = new Map<string, 1 | 2>();
    const backEdges = new Set<number>();

    for (const root of nodes) {
        if (state.has(root.id)) continue;

        state.set(root.id, 1);

        const stack: { id: string; next: number }[] = [
            { id: root.id, next: 0 }
        ];

        while (stack.length > 0) {
            const frame = stack[stack.length - 1];

            if (!frame) break;

            const edgeIndices = outgoing.get(frame.id) ?? [];
            const edgeIndex = edgeIndices[frame.next];

            if (edgeIndex === undefined) {
                state.set(frame.id, 2);
                stack.pop();
                continue;
            }

            frame.next += 1;

            const edge = edges[edgeIndex];

            if (!edge) continue;

            const targetState = state.get(edge.target);

            if (targetState === undefined) {
                state.set(edge.target, 1);
                stack.push({ id: edge.target, next: 0 });
            } else if (targetState === 1) {
                backEdges.add(edgeIndex);
            }
        }
    }

    return backEdges;
}

export function computeGraphLayout(
    nodes: GraphNode[],
    edges: GraphEdge[]
): GraphLayout {
    const nodeIds = new Set(nodes.map(node => node.id));

    const validEdges = edges.filter(
        edge =>
            edge.source !== edge.target &&
            nodeIds.has(edge.source) &&
            nodeIds.has(edge.target)
    );

    const outgoing = new Map<string, number[]>();
    const connected = new Set<string>();

    validEdges.forEach((edge, index) => {
        const list = outgoing.get(edge.source);

        if (list) {
            list.push(index);
        } else {
            outgoing.set(edge.source, [index]);
        }

        connected.add(edge.source);
        connected.add(edge.target);
    });

    const backEdges = findBackEdges(nodes, validEdges, outgoing);

    const layers = new Map<string, number>();
    const inDegree = new Map<string, number>();

    connected.forEach(id => {
        layers.set(id, 0);
        inDegree.set(id, 0);
    });

    validEdges.forEach((edge, index) => {
        if (backEdges.has(index)) return;

        inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
    });

    const queue: string[] = [];

    inDegree.forEach((degree, id) => {
        if (degree === 0) queue.push(id);
    });

    for (let head = 0; head < queue.length; head += 1) {
        const id = queue[head];

        if (id === undefined) continue;

        const currentLayer = layers.get(id) ?? 0;

        for (const edgeIndex of outgoing.get(id) ?? []) {
            if (backEdges.has(edgeIndex)) continue;

            const edge = validEdges[edgeIndex];

            if (!edge) continue;

            const targetLayer = layers.get(edge.target) ?? 0;

            layers.set(edge.target, Math.max(targetLayer, currentLayer + 1));

            const remaining = (inDegree.get(edge.target) ?? 1) - 1;

            inDegree.set(edge.target, remaining);

            if (remaining === 0) queue.push(edge.target);
        }
    }

    const nodeById = new Map(nodes.map(node => [node.id, node] as const));
    const byLayer = new Map<number, GraphNode[]>();

    layers.forEach((layer, id) => {
        const node = nodeById.get(id);

        if (!node) return;

        const group = byLayer.get(layer);

        if (group) {
            group.push(node);
        } else {
            byLayer.set(layer, [node]);
        }
    });

    byLayer.forEach(group => group.sort(compareNodes));

    let maxLayer = -1;
    let maxCount = 0;

    byLayer.forEach((group, layer) => {
        maxLayer = Math.max(maxLayer, layer);
        maxCount = Math.max(maxCount, group.length);
    });

    const positions = new Map<string, LayoutPosition>();

    for (let layer = 0; layer <= maxLayer; layer += 1) {
        const group = byLayer.get(layer) ?? [];
        const offset = (maxCount - group.length) / 2;

        group.forEach((node, index) => {
            positions.set(node.id, {
                x: layer * LAYER_SPACING_X,
                y: (index + offset) * NODE_SPACING_Y
            });
        });
    }

    const isolated = nodes
        .filter(node => !connected.has(node.id))
        .sort(compareNodes);

    const isolatedTop =
        maxCount > 0 ? maxCount * NODE_SPACING_Y + ISOLATED_GAP : 0;

    isolated.forEach((node, index) => {
        positions.set(node.id, {
            x: (index % ISOLATED_COLUMNS) * LAYER_SPACING_X,
            y:
                isolatedTop +
                Math.floor(index / ISOLATED_COLUMNS) * NODE_SPACING_Y
        });
    });

    return {
        positions,
        layers,
        validEdges,
        layerCount: maxLayer + 1
    };
}