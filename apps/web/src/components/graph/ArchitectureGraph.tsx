
import { useMemo } from "react";

import type {
    DependencyGraph as DependencyGraphData,
    GraphNode
} from "../../types/graph.types";

import {
    dependencyTypeStyles,
    symbolKindStyles
} from "./graphTheme";

import { computeGraphLayout } from "./graphLayout";

interface ArchitectureGraphProps {
    graph: DependencyGraphData;
    selectedNodeId?: string | null;
    onNodeSelect: (node: GraphNode | null) => void;
}

const NODE_WIDTH = 220;
const NODE_HEIGHT = 76;
const PADDING = 70;

function ArchitectureGraph({
    graph,
    selectedNodeId,
    onNodeSelect
}: ArchitectureGraphProps) {
    const layout = useMemo(
        () => computeGraphLayout(graph.nodes, graph.edges),
        [graph.nodes, graph.edges]
    );

    const positions = useMemo(() => {
        const result = new Map<
            string,
            { x: number; y: number }
        >();

        layout.positions.forEach((position, id) => {
            result.set(id, {
                x: position.x + PADDING,
                y: position.y + PADDING
            });
        });

        return result;
    }, [layout.positions]);

    const dimensions = useMemo(() => {
        let maxX = 0;
        let maxY = 0;

        positions.forEach(position => {
            maxX = Math.max(maxX, position.x);
            maxY = Math.max(maxY, position.y);
        });

        return {
            width: maxX + NODE_WIDTH + PADDING,
            height: maxY + NODE_HEIGHT + PADDING
        };
    }, [positions]);

    const { connectedNodeIds, connectedEdgeIds } = useMemo(() => {
        const nodeIds = new Set<string>();
        const edgeIds = new Set<string>();

        if (!selectedNodeId) {
            return {
                connectedNodeIds: nodeIds,
                connectedEdgeIds: edgeIds
            };
        }

        nodeIds.add(selectedNodeId);

        for (const edge of layout.validEdges) {
            if (
                edge.source === selectedNodeId ||
                edge.target === selectedNodeId
            ) {
                edgeIds.add(edge.id);
                nodeIds.add(edge.source);
                nodeIds.add(edge.target);
            }
        }

        return {
            connectedNodeIds: nodeIds,
            connectedEdgeIds: edgeIds
        };
    }, [selectedNodeId, layout.validEdges]);

    const edgePaths = useMemo(() => {
        return layout.validEdges.map((edge, index) => {
            const source = positions.get(edge.source);
            const target = positions.get(edge.target);

            if (!source || !target) return null;

            const x1 = source.x + NODE_WIDTH;
            const y1 = source.y + NODE_HEIGHT / 2;

            const x2 = target.x;
            const y2 = target.y + NODE_HEIGHT / 2;

            const distance = Math.abs(x2 - x1);
            const curve = Math.max(65, distance * 0.45);

            const path = `
                M ${x1} ${y1}
                C ${x1 + curve} ${y1},
                  ${x2 - curve} ${y2},
                  ${x2} ${y2}
            `;

            const highlighted = connectedEdgeIds.has(edge.id);

            const dimmed =
                selectedNodeId !== null &&
                selectedNodeId !== undefined &&
                !highlighted;

            return {
                edge,
                index,
                path,
                color: dependencyTypeStyles[edge.type].color,
                highlighted,
                dimmed
            };
        });
    }, [
        layout.validEdges,
        positions,
        connectedEdgeIds,
        selectedNodeId
    ]);

    return (
        <div className="dependency-graph dependency-graph-2d">
            <div className="architecture-hud">
                <div className="architecture-hud-title">
                    <span className="architecture-live-dot" />
                    SOFTWARE ARCHITECTURE MAP
                </div>

                <div className="architecture-hud-stats">
                    <span>{graph.totalNodes} Symbols</span>
                    <span>{graph.totalEdges} Dependencies</span>
                    <span>{layout.layerCount} Layers</span>
                </div>
            </div>

            <div className="architecture-canvas">
                <svg
                    width="100%"
                    height="100%"
                    viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
                    preserveAspectRatio="xMidYMid meet"
                    role="img"
                    aria-label="Software dependency architecture graph"
                    onClick={() => onNodeSelect(null)}
                >
                    <defs>
                        <pattern
                            id="architecture-grid"
                            width="32"
                            height="32"
                            patternUnits="userSpaceOnUse"
                        >
                            <circle
                                cx="1"
                                cy="1"
                                r="1"
                                fill="#64748b"
                                opacity="0.2"
                            />
                        </pattern>
                    </defs>

                    <rect
                        width={dimensions.width}
                        height={dimensions.height}
                        fill="url(#architecture-grid)"
                    />

                    {/* Dependency connections */}
                    {edgePaths.map(item => {
                        if (!item) return null;

                        return (
                            <g key={item.edge.id}>
                                <defs>
                                    <marker
                                        id={`architecture-arrow-${item.index}`}
                                        markerWidth="8"
                                        markerHeight="8"
                                        refX="7"
                                        refY="4"
                                        orient="auto"
                                        markerUnits="userSpaceOnUse"
                                    >
                                        <path
                                            d="M0,0 L8,4 L0,8 Z"
                                            fill={item.color}
                                        />
                                    </marker>
                                </defs>

                                <path
                                    d={item.path}
                                    fill="none"
                                    stroke={item.color}
                                    strokeWidth={
                                        item.highlighted ? 2.8 : 1.5
                                    }
                                    strokeOpacity={
                                        item.dimmed ? 0.08 : 0.65
                                    }
                                    strokeLinecap="round"
                                    markerEnd={`url(#architecture-arrow-${item.index})`}
                                />

                                {item.highlighted && (
                                    <path
                                        d={item.path}
                                        fill="none"
                                        stroke={item.color}
                                        strokeWidth="6"
                                        strokeOpacity="0.12"
                                        strokeLinecap="round"
                                    />
                                )}
                            </g>
                        );
                    })}

                    {/* Dependency nodes */}
                    {graph.nodes.map(node => {
                        const position = positions.get(node.id);

                        if (!position) return null;

                        const style = symbolKindStyles[node.kind];
                        const selected = node.id === selectedNodeId;

                        const dimmed =
                            selectedNodeId !== null &&
                            selectedNodeId !== undefined &&
                            !connectedNodeIds.has(node.id);

                        return (
                            <g
                                key={node.id}
                                transform={`translate(${position.x}, ${position.y})`}
                                className="architecture-node"
                                role="button"
                                tabIndex={0}
                                aria-label={`Select ${node.name}`}
                                onClick={event => {
                                    event.stopPropagation();
                                    onNodeSelect(node);
                                }}
                                onKeyDown={event => {
                                    if (
                                        event.key === "Enter" ||
                                        event.key === " "
                                    ) {
                                        event.preventDefault();
                                        onNodeSelect(node);
                                    }
                                }}
                                opacity={dimmed ? 0.2 : 1}
                            >
                                <title>
                                    {node.name} — {style.label}
                                    {"\n"}
                                    {node.filePath}
                                    {"\n"}
                                    Lines {node.startLine}–{node.endLine}
                                </title>

                                {/* Selection glow */}
                                {selected && (
                                    <rect
                                        x="-5"
                                        y="-5"
                                        width={NODE_WIDTH + 10}
                                        height={NODE_HEIGHT + 10}
                                        rx="13"
                                        fill="none"
                                        stroke={style.color}
                                        strokeWidth="2"
                                        opacity="0.45"
                                    />
                                )}

                                {/* Main node */}
                                <rect
                                    width={NODE_WIDTH}
                                    height={NODE_HEIGHT}
                                    rx="9"
                                    fill="#111c30"
                                    stroke={style.color}
                                    strokeWidth={selected ? 2 : 1.2}
                                />

                                {/* Left color indicator */}
                                <rect
                                    width="4"
                                    height={NODE_HEIGHT - 2}
                                    x="1"
                                    y="1"
                                    rx="2"
                                    fill={style.color}
                                />

                                {/* Symbol type */}
                                <text
                                    x="15"
                                    y="20"
                                    fill={style.color}
                                    fontSize="9"
                                    fontWeight="700"
                                    letterSpacing="0.8"
                                >
                                    {style.label.toUpperCase()}
                                </text>

                                {/* Node name */}
                                <text
                                    x="15"
                                    y="41"
                                    fill="#e2e8f0"
                                    fontSize="12"
                                    fontWeight="650"
                                >
                                    {node.name.length > 27
                                        ? `${node.name.slice(0, 24)}...`
                                        : node.name}
                                </text>

                                {/* File location */}
                                <text
                                    x="15"
                                    y="59"
                                    fill="#8492a8"
                                    fontSize="9"
                                >
                                    {node.filePath.length > 34
                                        ? `...${node.filePath.slice(-31)}`
                                        : node.filePath}
                                </text>

                                {/* Selection indicator */}
                                {selected && (
                                    <circle
                                        cx={NODE_WIDTH - 13}
                                        cy="13"
                                        r="4"
                                        fill="#a78bfa"
                                    />
                                )}
                            </g>
                        );
                    })}
                </svg>
            </div>

            <div className="architecture-legend">
                <span className="architecture-legend-title">
                    SYMBOL TYPES
                </span>

                {Object.entries(symbolKindStyles)
                    .filter(([kind]) =>
                        graph.nodes.some(node => node.kind === kind)
                    )
                    .slice(0, 8)
                    .map(([kind, style]) => (
                        <span
                            key={kind}
                            className="architecture-legend-item"
                        >
                            <span
                                className="architecture-legend-dot"
                                style={{ background: style.color }}
                            />
                            {style.label}
                        </span>
                    ))}
            </div>
        </div>
    );
}

export default ArchitectureGraph;
