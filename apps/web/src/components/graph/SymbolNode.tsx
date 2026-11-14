import { memo } from "react";
import {
    Handle,
    Position,
    type Node,
    type NodeProps
} from "@xyflow/react";

import type { GraphNode } from "../../types/graph.types";
import { symbolKindStyles } from "./graphTheme";

type SymbolFlowNode = Node<
    { graphNode: GraphNode },
    "symbol"
>;

function SymbolNode({ data, selected }: NodeProps<SymbolFlowNode>) {
    const node = data.graphNode;
    const config = symbolKindStyles[node.kind];
    const Icon = config.icon;

    return (
        <div
            className={`symbol-node${selected ? " selected" : ""}`}
            style={{
                borderColor: selected ? config.color : undefined,
                ["--node-color" as string]: config.color
            }}
        >
            <Handle type="target" position={Position.Left} />

            <div className="symbol-node-header">
                <span
                    className="symbol-node-icon"
                    style={{
                        backgroundColor: `${config.color}20`,
                        color: config.color
                    }}
                >
                    <Icon size={15} />
                </span>

                <span className="symbol-node-kind">
                    {config.label}
                </span>

                <span className="symbol-node-line">
                    L{node.startLine}
                </span>
            </div>

            <div className="symbol-node-name" title={node.name}>
                {node.name}
            </div>

            <div className="symbol-node-file" title={node.filePath}>
                {node.filePath}
            </div>

            <Handle type="source" position={Position.Right} />
        </div>
    );
}

export default memo(SymbolNode);