import { useCallback, useEffect, useState } from "react";
import "./App.css";
import CodeComparisonPage from "./components/comparison/CodeComparisonPage";
import Sidebar from "./components/layout/Sidebar";
import Header from "./components/layout/Header";

import DependencyGraphPage from "./components/graph/DependencyGraphPage";
import OverviewPage from "./components/overview/OverviewPage";
import ProjectsPage from "./components/projects/ProjectsPage";
import ImpactAnalysisPage from "./components/impact/ImpactAnalysisPage";

import {
    getDependencyGraph
} from "./services/graph.service";
import type { GraphViewMode } from "./components/graph/GraphToolbar";
import {
    getProjects,
    getAnalysisRuns,
    createAnalysis,
    type Project,
    type AnalysisRun
} from "./services/project.service";

import type {
    DependencyGraph as DependencyGraphData,
    GraphFilters,
    GraphNode
} from "./types/graph.types";

function App() {
    const [projects, setProjects] = useState<Project[]>([]);
    const [analysisRuns, setAnalysisRuns] = useState<AnalysisRun[]>([]);

    const [selectedProjectId, setSelectedProjectId] = useState("");
    const [selectedAnalysisRunId, setSelectedAnalysisRunId] = useState("");

    const [graph, setGraph] = useState<DependencyGraphData | null>(null);
    const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);

    const [filters, setFilters] = useState<GraphFilters>({});
    const [graphViewMode, setGraphViewMode] =
    useState<GraphViewMode>("neural");
    const [loading, setLoading] = useState(false);
    const [analyzing, setAnalyzing] = useState(false);

    const [error, setError] = useState<string | null>(null);
    const [activeItem, setActiveItem] = useState("Overview");

    const selectedRunStatus = analysisRuns.find(
        run => run.id === selectedAnalysisRunId
    )?.status;

    const loadProjects = useCallback(async () => {
        setLoading(true);
        setError(null);

        try {
            const result = await getProjects();

            setProjects(result);

            setSelectedProjectId(current =>
                result.some(project => project.id === current)
                    ? current
                    : result[0]?.id ?? ""
            );
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Failed to load projects."
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadProjects();
    }, [loadProjects]);

    useEffect(() => {
        if (!selectedProjectId) {
            setAnalysisRuns([]);
            setSelectedAnalysisRunId("");
            setGraph(null);
            return;
        }

        let cancelled = false;

        async function loadAnalysisRuns() {
            setLoading(true);
            setError(null);
            setGraph(null);
            setSelectedNode(null);
            setSelectedAnalysisRunId("");

            try {
                const runs = await getAnalysisRuns(selectedProjectId);

                if (cancelled) return;

                setAnalysisRuns(runs);

                const latestRun =
                    runs.find(run => run.status === "COMPLETED") ??
                    runs[0];

                setSelectedAnalysisRunId(latestRun?.id ?? "");
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Failed to load analysis runs."
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        void loadAnalysisRuns();

        return () => {
            cancelled = true;
        };
    }, [selectedProjectId]);

    useEffect(() => {
        if (!selectedProjectId || !selectedAnalysisRunId) {
            setGraph(null);
            return;
        }

        if (selectedRunStatus !== undefined && selectedRunStatus !== "COMPLETED") {
            setGraph(null);
            return;
        }

        let cancelled = false;

        async function loadGraph() {
            setLoading(true);
            setError(null);
            setSelectedNode(null);

            try {
                const result = await getDependencyGraph(
                    selectedProjectId,
                    selectedAnalysisRunId,
                    filters
                );

                if (!cancelled) {
                    setGraph(result);
                }
            } catch (err) {
                if (!cancelled) {
                    setGraph(null);
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Failed to load dependency graph."
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        void loadGraph();

        return () => {
            cancelled = true;
        };
    }, [
        selectedProjectId,
        selectedAnalysisRunId,
        selectedRunStatus,
        filters
    ]);

    function handleProjectChange(projectId: string) {
        setSelectedProjectId(projectId);
        setFilters({});
        setSelectedNode(null);
    }

    async function handleCreateAnalysis() {
        if (!selectedProjectId) return;

        setAnalyzing(true);
        setError(null);

        try {
            const result = await createAnalysis(selectedProjectId);
            const runs = await getAnalysisRuns(selectedProjectId);

            setAnalysisRuns(runs);
            setSelectedAnalysisRunId(result.id);
            setFilters({});
            setSelectedNode(null);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Analysis failed."
            );
        } finally {
            setAnalyzing(false);
        }
    }

    const handleRefresh = useCallback(() => {
        void loadProjects();
    }, [loadProjects]);

    async function handleProjectsChanged() {
        await loadProjects();
    }

    function handleOpenProject(project: Project) {
        setSelectedProjectId(project.id);
        setActiveItem("Dependency Graph");
        setFilters({});
        setSelectedNode(null);
    }

    function renderPage() {
        switch (activeItem) {
            case "Projects":
                return (
                    <ProjectsPage
                        projects={projects}
                        onProjectsChanged={handleProjectsChanged}
                        onOpenProject={handleOpenProject}
                    />
                );

            case "Overview":
                return (
                    <OverviewPage
                        projects={projects}
                        analysisRuns={analysisRuns}
                        selectedProjectId={selectedProjectId}
                        onNavigate={setActiveItem}
                        onOpenProject={handleOpenProject}
                    />
                );

            case "Dependency Graph":
                return (
                    <DependencyGraphPage
                        projects={projects}
                        analysisRuns={analysisRuns}
                        selectedProjectId={selectedProjectId}
                        selectedAnalysisRunId={selectedAnalysisRunId}
                        graph={graph}
                        selectedNode={selectedNode}
                        filters={filters}
                        loading={loading}
                        error={error}
                        onFiltersChange={setFilters}
                        onNodeSelect={setSelectedNode}
                        onRetry={handleRefresh}
                        viewMode={graphViewMode}
                        onViewModeChange={setGraphViewMode}
                    />
                );

            case "Impact Analysis":
                return (
                    <ImpactAnalysisPage
                        projectId={selectedProjectId}
                        analysisRunId={selectedAnalysisRunId}
                    />
                );
                case "Code Comparison":
                    return (
                        <CodeComparisonPage
                            projectId={selectedProjectId}
                            analysisRuns={analysisRuns}
                        />
                    );
            default:
                return (
                    <section className="dashboard-content">
                        <div className="graph-message">
                            <h3>{activeItem}</h3>
                            <p>
                                This section is not available yet.
                            </p>
                        </div>
                    </section>
                );
        }
    }

    return (
        <div className="app-shell">
            <Sidebar
                activeItem={activeItem}
                onNavigate={setActiveItem}
            />

            <main className="main-content">
                <Header
                    activeItem={activeItem}
                    projects={projects}
                    analysisRuns={analysisRuns}
                    selectedProjectId={selectedProjectId}
                    selectedAnalysisRunId={selectedAnalysisRunId}
                    loading={loading}
                    analyzing={analyzing}
                    onProjectChange={handleProjectChange}
                    onAnalysisChange={setSelectedAnalysisRunId}
                    onCreateAnalysis={handleCreateAnalysis}
                    onRefresh={handleRefresh}
                />

                {renderPage()}
            </main>
        </div>
    );
}

export default App;