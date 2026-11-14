import { useMemo } from "react";

import type {
    AnalysisRun,
    Project
} from "../../services/project.service";

interface OverviewPageProps {
    projects: Project[];
    analysisRuns: AnalysisRun[];
    selectedProjectId: string;
    onNavigate: (item: string) => void;
    onOpenProject: (project: Project) => void;
}

function OverviewPage({
    projects,
    analysisRuns,
    selectedProjectId,
    onNavigate,
    onOpenProject
}: OverviewPageProps) {
    const completedAnalyses = analysisRuns.filter(
        run => run.status === "COMPLETED"
    ).length;

    const failedAnalyses = analysisRuns.filter(
        run => run.status === "FAILED"
    ).length;

    const latestAnalysis = useMemo(() => {
        const sorted = [...analysisRuns].sort(
            (a, b) =>
                new Date(b.createdAt).getTime() -
                new Date(a.createdAt).getTime()
        );

        return sorted[0] ?? null;
    }, [analysisRuns]);

    const selectedProjectName =
        projects.find(project => project.id === selectedProjectId)?.name ??
        null;

    return (
        <section className="overview-page">
            <div className="overview-hero">
                <div>
                    <span className="overview-eyebrow">
                        CODE INTELLIGENCE PLATFORM
                    </span>

                    <h1>
                        Welcome to <span>ImpactLens</span>
                    </h1>

                    <p>
                        Understand your codebase. Discover dependencies.
                        Predict the impact of every change.
                    </p>
                </div>

                <button
                    type="button"
                    className="overview-primary-button"
                    onClick={() => onNavigate("Projects")}
                >
                    Explore Projects
                </button>
            </div>

            <div className="overview-section-heading">
                <div>
                    <h2>Workspace Overview</h2>
                    <p>Your codebase at a glance</p>
                </div>
            </div>

            <div className="overview-stats-grid">
                <div className="overview-stat-card">
                    <span className="overview-stat-icon">◈</span>
                    <span className="overview-stat-label">Total Projects</span>
                    <strong>{projects.length}</strong>
                    <small>Projects in your workspace</small>
                </div>

                <div className="overview-stat-card">
                    <span className="overview-stat-icon">⌘</span>
                    <span className="overview-stat-label">Analysis Runs</span>
                    <strong>{analysisRuns.length}</strong>
                    <small>For the selected project</small>
                </div>

                <div className="overview-stat-card">
                    <span className="overview-stat-icon">✓</span>
                    <span className="overview-stat-label">Completed</span>
                    <strong>{completedAnalyses}</strong>
                    <small>Successful analysis runs</small>
                </div>

                <div className="overview-stat-card">
                    <span className="overview-stat-icon">!</span>
                    <span className="overview-stat-label">Failed</span>
                    <strong>{failedAnalyses}</strong>
                    <small>Failed analysis runs</small>
                </div>
            </div>

            <div className="overview-content-grid">
                <div className="overview-panel">
                    <div className="overview-panel-header">
                        <div>
                            <h2>Recent Projects</h2>
                            <p>Your latest workspace projects</p>
                        </div>

                        <button
                            type="button"
                            onClick={() => onNavigate("Projects")}
                        >
                            View All →
                        </button>
                    </div>

                    {projects.length === 0 ? (
                        <div className="overview-empty">
                            <h3>No projects yet</h3>
                            <p>Create your first project to get started.</p>
                        </div>
                    ) : (
                        <div className="overview-project-list">
                            {projects.slice(0, 4).map(project => (
                                <div
                                    className="overview-project-item"
                                    key={project.id}
                                >
                                    <div className="overview-project-icon">
                                        ◈
                                    </div>

                                    <div className="overview-project-info">
                                        <strong>{project.name}</strong>
                                        <span>
                                            {project.primaryLanguage ||
                                                "Unknown language"}
                                        </span>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() => onOpenProject(project)}
                                    >
                                        Open →
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="overview-panel overview-analysis-panel">
                    <div className="overview-panel-header">
                        <div>
                            <h2>Latest Analysis</h2>
                            <p>
                                {selectedProjectName
                                    ? `Latest run for ${selectedProjectName}`
                                    : "Selected project activity"}
                            </p>
                        </div>
                    </div>

                    {latestAnalysis ? (
                        <div className="overview-latest-analysis">
                            <span className="overview-analysis-label">
                                ANALYSIS STATUS
                            </span>

                            <strong
                                className={`analysis-status-${latestAnalysis.status.toLowerCase()}`}
                            >
                                {latestAnalysis.status}
                            </strong>

                            <div className="overview-analysis-details">
                                <div>
                                    <span>Files Scanned</span>
                                    <strong>{latestAnalysis.filesScanned}</strong>
                                </div>

                                <div>
                                    <span>Analyzer Version</span>
                                    <strong>
                                        {latestAnalysis.analyzerVersion}
                                    </strong>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => onNavigate("Dependency Graph")}
                                disabled={latestAnalysis.status !== "COMPLETED"}
                            >
                                View Dependency Graph →
                            </button>
                        </div>
                    ) : (
                        <div className="overview-empty">
                            <h3>No analysis available</h3>
                            <p>
                                Select a project and run your first analysis.
                            </p>
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}

export default OverviewPage;