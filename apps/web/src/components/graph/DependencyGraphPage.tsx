
import { lazy, Suspense } from "react";

import GraphToolbar, { type GraphViewMode } from "./GraphToolbar";
import SymbolDetails from "./SymbolDetails";

import type {
    AnalysisRun,
    Project
} from "../../services/project.service";

import type {
    DependencyGraph as DependencyGraphData,
    GraphFilters,
    GraphNode
} from "../../types/graph.types";

const DependencyGraph = lazy(
    () => import("./DependencyGraph")
);

const ArchitectureGraph = lazy(
    () => import("./ArchitectureGraph")
);

interface DependencyGraphPageProps {
    projects: Project[];
    analysisRuns: AnalysisRun[];
    selectedProjectId: string;
    selectedAnalysisRunId: string;
    graph: DependencyGraphData | null;
    selectedNode: GraphNode | null;
    filters: GraphFilters;
    viewMode: GraphViewMode;
    onViewModeChange: (mode: GraphViewMode) => void;
    loading: boolean;
    error: string | null;
    onFiltersChange: (filters: GraphFilters) => void;
    onNodeSelect: (node: GraphNode | null) => void;
    onRetry: () => void;
}

function DependencyGraphPage({
    projects,
    analysisRuns,
    selectedProjectId,
    selectedAnalysisRunId,
    graph,
    selectedNode,
    filters,
    viewMode,
    onViewModeChange,
    loading,
    error,
    onFiltersChange,
    onNodeSelect,
    onRetry
}: DependencyGraphPageProps) {
    const selectedProjectName =
        projects.find(project => project.id === selectedProjectId)?.name ??
        "No project";

    const selectedRunStatus =
        analysisRuns.find(run => run.id === selectedAnalysisRunId)?.status ??
        "N/A";

    return (
<section
    className={`dashboard-content graph-dashboard ${
        viewMode === "neural" ? "graph-dashboard--neural" : ""
    }`}
>            <div className="graph-stats">
                <div className="stat-card">
                    <span>Total Symbols</span>
                    <strong>{graph?.totalNodes ?? 0}</strong>
                </div>

                <div className="stat-card">
                    <span>Dependencies</span>
                    <strong>{graph?.totalEdges ?? 0}</strong>
                </div>

                <div className="stat-card">
                    <span>Selected Project</span>
                    <strong className="stat-project-name">
                        {selectedProjectName}
                    </strong>
                </div>

                <div className="stat-card">
                    <span>Analysis Status</span>
                    <strong className="stat-status">
                        {selectedRunStatus}
                    </strong>
                </div>
            </div>

            <div className="graph-workspace">
                <div className="graph-main-panel">
                    <GraphToolbar
                        filters={filters}
                        onFiltersChange={onFiltersChange}
                        viewMode={viewMode}
                        onViewModeChange={onViewModeChange}
                    />

                    <div className="graph-canvas">
                        {loading ? (
                            <div className="graph-message">
                                <div className="loading-spinner" />
                                <h3>Loading dependency graph...</h3>
                                <p>Retrieving project information.</p>
                            </div>
                        ) : error ? (
                            <div className="graph-message error">
                                <h3>Something went wrong</h3>
                                <p>{error}</p>
                                <button type="button" onClick={onRetry}>
                                    Try Again
                                </button>
                            </div>
                        ) : !selectedProjectId ? (
                            <div className="graph-message">
                                <h3>No Projects Found</h3>
                                <p>
                                    Create a project and upload source files
                                    to get started.
                                </p>
                            </div>
                        ) : !selectedAnalysisRunId ? (
                            <div className="graph-message">
                                <h3>No Analysis Available</h3>
                                <p>
                                    Run a new analysis to generate
                                    your dependency graph.
                                </p>
                            </div>
                        ) : !graph ? (
                            <div className="graph-message">
                                <h3>No Graph Data</h3>
                                <p>
                                    No dependency graph is available
                                    for this analysis.
                                </p>
                            </div>
                        ) : graph.nodes.length === 0 ? (
                            <div className="graph-message">
                                <h3>No Matching Symbols</h3>
                                <p>
                                    Try changing your search or filters.
                                </p>
                            </div>
                        ) : (
                            <Suspense
                                fallback={
                                    <div className="graph-message">
                                        <div className="loading-spinner" />
                                        <h3>
                                            Loading {viewMode === "neural"
                                                ? "Neural 3D"
                                                : "Architecture"} View...
                                        </h3>
                                        <p>
                                            Preparing graph visualization.
                                        </p>
                                    </div>
                                }
                            >
                                {viewMode === "neural" ? (
                                    <DependencyGraph
                                        graph={graph}
                                        selectedNodeId={selectedNode?.id ?? null}
                                        onNodeSelect={onNodeSelect}
                                    />
                                ) : (
                                    <ArchitectureGraph
                                        graph={graph}
                                        selectedNodeId={selectedNode?.id ?? null}
                                        onNodeSelect={onNodeSelect}
                                    />
                                )}
                            </Suspense>
                        )}
                    </div>

                    <div className="graph-footer">
                        <span>
                            <span className="status-indicator" />
                            Static Analysis
                        </span>

                        <span>
                            {graph
                                ? `${graph.totalNodes} nodes · ${graph.totalEdges} edges`
                                : "Waiting for graph data"}
                        </span>
                    </div>
                </div>

                <SymbolDetails
                    node={selectedNode}
                    graph={graph ?? undefined}
                    onSelectNode={onNodeSelect}
                    onClose={() => onNodeSelect(null)}
                />
            </div>
        </section>
    );
}

export default DependencyGraphPage;
