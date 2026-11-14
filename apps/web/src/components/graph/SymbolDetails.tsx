import { useMemo } from "react";
import {
    X,
    Box,
    FileCode,
    Hash,
    Layers
} from "lucide-react";

import type {
    DependencyGraph,
    GraphEdge,
    GraphNode
} from "../../types/graph.types";

import { dependencyTypeStyles, symbolKindStyles } from "./graphTheme";

interface SymbolDetailsProps {
    node: GraphNode | null;
    onClose: () => void;
    /** Nodes and edges currently shown. Enables the relationships section. */
    graph?: Pick<DependencyGraph, "nodes" | "edges">;
    /** Called when a related symbol is clicked. */
    onSelectNode?: (node: GraphNode) => void;
}

interface Relation {
    edge: GraphEdge;
    other: GraphNode;
}

const MAX_RELATIONS_SHOWN = 20;

interface RelationGroupProps {
    title: string;
    relations: Relation[];
    onSelectNode?: (node: GraphNode) => void;
}

function RelationGroup({
    title,
    relations,
    onSelectNode
}: RelationGroupProps) {
    const shown = relations.slice(0, MAX_RELATIONS_SHOWN);
    const hiddenCount = relations.length - shown.length;

    return (
        <div className="details-section">
            <span className="details-section-title">
                {title} ({relations.length})
            </span>

            {relations.length === 0 ? (
                <p className="details-relation-empty">
                    None in this view.
                </p>
            ) : (
                <ul className="details-relation-list">
                    {shown.map(({ edge, other }) => {
                        const typeStyle = dependencyTypeStyles[edge.type];
                        const kindStyle = symbolKindStyles[other.kind];

                        const content = (
                            <>
                                <span className="details-relation-main">
                                    <strong title={other.name}>
                                        {other.name}
                                    </strong>

                                    <small title={other.filePath}>
                                        {kindStyle.label} · {other.filePath}
                                    </small>
                                </span>

                                <span
                                    className="details-relation-type"
                                    style={{
                                        ["--type-color" as string]:
                                            typeStyle.color
                                    }}
                                >
                                    {typeStyle.label}
                                </span>
                            </>
                        );

                        return (
                            <li key={edge.id}>
                                {onSelectNode ? (
                                    <button
                                        type="button"
                                        className="details-relation-item"
                                        onClick={() => onSelectNode(other)}
                                    >
                                        {content}
                                    </button>
                                ) : (
                                    <div className="details-relation-item">
                                        {content}
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}

            {hiddenCount > 0 && (
                <p className="details-relation-more">
                    +{hiddenCount} more
                </p>
            )}
        </div>
    );
}

function SymbolDetails({
    node,
    onClose,
    graph,
    onSelectNode
}: SymbolDetailsProps) {
    const relations = useMemo(() => {
        if (!node || !graph) return null;

        const nodeById = new Map(
            graph.nodes.map(item => [item.id, item] as const)
        );

        const outgoing: Relation[] = [];
        const incoming: Relation[] = [];

        for (const edge of graph.edges) {
            if (edge.source === edge.target) continue;

            if (edge.source === node.id) {
                const other = nodeById.get(edge.target);

                if (other) outgoing.push({ edge, other });
            } else if (edge.target === node.id) {
                const other = nodeById.get(edge.source);

                if (other) incoming.push({ edge, other });
            }
        }

        return { outgoing, incoming };
    }, [node, graph]);

    if (!node) {
        return (
            <aside className="symbol-details empty">
                <div className="details-empty-icon">
                    <Box size={28} />
                </div>

                <h3>No Symbol Selected</h3>

                <p>
                    Select a node from the dependency graph
                    to inspect its details.
                </p>
            </aside>
        );
    }

    const kindStyle = symbolKindStyles[node.kind];
    const KindIcon = kindStyle.icon;

    return (
        <aside className="symbol-details">
            <div className="details-header">
                <div>
                    <span className="details-eyebrow">
                        SYMBOL INSPECTOR
                    </span>

                    <h3>Symbol Details</h3>
                </div>

                <button
                    type="button"
                    className="details-close"
                    onClick={onClose}
                    aria-label="Close details"
                >
                    <X size={18} />
                </button>
            </div>

            <div className="details-symbol">
                <div
                    className="details-symbol-icon"
                    style={{
                        backgroundColor: `${kindStyle.color}20`,
                        color: kindStyle.color
                    }}
                >
                    <KindIcon size={22} />
                </div>

                <div>
                    <h2>{node.name}</h2>

                    <span className="details-kind">
                        {node.kind.replaceAll("_", " ")}
                    </span>
                </div>
            </div>

            <div className="details-section">
                <span className="details-section-title">
                    GENERAL INFORMATION
                </span>

                <div className="details-item">
                    <div className="details-item-label">
                        <Hash size={15} />
                        Symbol ID
                    </div>

                    <span className="details-item-value" title={node.id}>
                        {node.id}
                    </span>
                </div>

                <div className="details-item">
                    <div className="details-item-label">
                        <Layers size={15} />
                        Qualified Name
                    </div>

                    <span className="details-item-value">
                        {node.qualifiedName ?? "Not available"}
                    </span>
                </div>

                <div className="details-item">
                    <div className="details-item-label">
                        <FileCode size={15} />
                        File Path
                    </div>

                    <span className="details-item-value" title={node.filePath}>
                        {node.filePath}
                    </span>
                </div>
            </div>

            <div className="details-section">
                <span className="details-section-title">
                    SOURCE LOCATION
                </span>

                <div className="details-line-range">
                    <div>
                        <span>Start Line</span>
                        <strong>{node.startLine}</strong>
                    </div>

                    <div>
                        <span>End Line</span>
                        <strong>{node.endLine}</strong>
                    </div>

                    <div>
                        <span>Line Count</span>
                        <strong>
                            {Math.max(0, node.endLine - node.startLine + 1)}
                        </strong>
                    </div>
                </div>
            </div>

            {relations && (
                <>
                    <RelationGroup
                        title="DEPENDS ON"
                        relations={relations.outgoing}
                        onSelectNode={onSelectNode}
                    />

                    <RelationGroup
                        title="USED BY"
                        relations={relations.incoming}
                        onSelectNode={onSelectNode}
                    />

                    <p className="details-relation-note">
                        Based on the symbols and dependencies currently shown.
                    </p>
                </>
            )}
        </aside>
    );
}

export default SymbolDetails;