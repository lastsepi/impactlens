
import { useEffect, useMemo, useState } from "react";

import {
    ArrowLeftRight,
    ArrowUp,
    Check,
    ChevronDown,
    Clock3,
    FileCode2,
    GitCompare,
    Minus,
    Plus,
    RefreshCw,
    Search,
    X
} from "lucide-react";

import {
    compareAnalysisRuns,
    type ComparisonResult,
    type ComparisonSymbol
} from "../../services/comparison.service";

import type { AnalysisRun } from "../../services/project.service";

type ChangeFilter =
    | "ALL"
    | "ADDED"
    | "REMOVED"
    | "RENAMED"
    | "MOVED"
    | "MODIFIED";
interface CodeComparisonPageProps {
    projectId: string;
    analysisRuns: AnalysisRun[];
}

interface ChangeItem {
    id: string;
    type: "ADDED" | "REMOVED" | "CHANGED";
    types: ChangeFilter[];
    name: string;
    qualifiedName: string | null;
    kind: string;
    filePath: string;
    startLine: number;
    endLine: number;
    previous?: ComparisonSymbol;
    current?: ComparisonSymbol;
}

function formatDate(value: string) {
    return new Date(value).toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function getSymbolName(symbol: ComparisonSymbol) {
    return symbol.qualifiedName ?? symbol.name;
}

function CodeComparisonPage({
    projectId,
    analysisRuns
}: CodeComparisonPageProps) {
    const completedRuns = useMemo(
        () =>
            analysisRuns
                .filter(run => run.status === "COMPLETED")
                .sort(
                    (a, b) =>
                        new Date(b.createdAt).getTime() -
                        new Date(a.createdAt).getTime()
                ),
        [analysisRuns]
    );

    const [baseRunId, setBaseRunId] = useState("");
    const [targetRunId, setTargetRunId] = useState("");
    const [refreshKey, setRefreshKey] = useState(0);                
    const [result, setResult] = useState<ComparisonResult | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [activeFilter, setActiveFilter] =
        useState<ChangeFilter>("ALL");

    const [searchQuery, setSearchQuery] = useState("");

    useEffect(() => {
        setResult(null);
        setError(null);

        if (completedRuns.length >= 2) {
            setBaseRunId(completedRuns[1].id);
            setTargetRunId(completedRuns[0].id);
        } else {
            setBaseRunId("");
            setTargetRunId("");
        }
    }, [projectId, completedRuns]);

    useEffect(() => {
        if (
            !projectId ||
            !baseRunId ||
            !targetRunId ||
            baseRunId === targetRunId
        ) {
            setResult(null);
            setError(null);
            setLoading(false);
            return;
        }
    
        const controller = new AbortController();
    
        async function loadComparison() {
            setLoading(true);
            setError(null);
            setResult(null);
    
            try {
                const data = await compareAnalysisRuns(
                    projectId,
                    baseRunId,
                    targetRunId,
                    controller.signal
                );
    
                setResult(data);
            } catch (err) {
                if (controller.signal.aborted) {
                    return;
                }
    
                setError(
                    err instanceof Error
                        ? err.message
                        : "Unable to compare analysis runs."
                );
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        }
    
        void loadComparison();
    
        return () => {
            controller.abort();
        };
    }, [projectId, baseRunId, targetRunId, refreshKey]);

    const changeItems = useMemo<ChangeItem[]>(() => {
        if (!result) return [];

        const added: ChangeItem[] = result.changes.added.map(symbol => ({
            id: `added-${symbol.id}`,
            type: "ADDED",
            types: ["ADDED"],
            name: symbol.name,
            qualifiedName: symbol.qualifiedName,
            kind: symbol.kind,
            filePath: symbol.sourceFilePath,
            startLine: symbol.startLine,
            endLine: symbol.endLine,
            current: symbol
        }));
        
        const removed: ChangeItem[] = result.changes.removed.map(symbol => ({
            id: `removed-${symbol.id}`,
            type: "REMOVED",
            types: ["REMOVED"],
            name: symbol.name,
            qualifiedName: symbol.qualifiedName,
            kind: symbol.kind,
            filePath: symbol.sourceFilePath,
            startLine: symbol.startLine,
            endLine: symbol.endLine,
            previous: symbol
        }));
        
        const changed: ChangeItem[] = result.changes.changed.map(change => ({
            id: `changed-${change.current.id}`,
            type: "CHANGED",
            types: change.types,
            name: change.current.name,
            qualifiedName: change.current.qualifiedName,
            kind: change.current.kind,
            filePath: change.current.sourceFilePath,
            startLine: change.current.startLine,
            endLine: change.current.endLine,
            previous: change.previous,
            current: change.current
        }));
        
        return [...added, ...removed, ...changed];
    }, [result]);

    const filteredItems = useMemo(() => {
        const query = searchQuery.trim().toLowerCase();
    
        return changeItems.filter(item => {
            const matchesFilter =
                activeFilter === "ALL" ||
                item.types.includes(activeFilter);
    
            const matchesSearch =
                !query ||
                item.name.toLowerCase().includes(query) ||
                (item.qualifiedName ?? "").toLowerCase().includes(query) ||
                item.filePath.toLowerCase().includes(query) ||
                item.kind.toLowerCase().includes(query);
    
            return matchesFilter && matchesSearch;
        });
    }, [changeItems, activeFilter, searchQuery]);

    const hasEnoughRuns = completedRuns.length >= 2;

    function handleSwapRuns() {
        setBaseRunId(targetRunId);
        setTargetRunId(baseRunId);
    }

    function handleRefresh() {
        setRefreshKey(current => current + 1);
    }

    return (
        <section className="comparison-page">
            <header className="comparison-page-header">
                <div>
                    <span className="comparison-eyebrow">
                        CODE INTELLIGENCE / CHANGE ANALYSIS
                    </span>

                    <h1>Code Comparison</h1>

                    <p>
                        Explore structural differences between two
                        completed analysis runs.
                    </p>
                </div>

                <div className="comparison-header-icon">
                    <GitCompare size={25} />
                </div>
            </header>

            {!hasEnoughRuns ? (
                <div className="comparison-empty-state">
                    <div className="comparison-empty-icon">
                        <GitCompare size={30} />
                    </div>

                    <h2>Not enough analysis history</h2>

                    <p>
                        You need at least two completed analysis runs
                        in the selected project to compare changes.
                    </p>

                    <span>
                        Completed analyses: {completedRuns.length} / 2
                    </span>
                </div>
            ) : (
                <>
                    <section className="comparison-selector-panel">
                        <div className="comparison-selector-heading">
                            <div>
                                <h2>Compare Analysis Runs</h2>
                                <p>
                                    Select the baseline and target
                                    versions of your project.
                                </p>
                            </div>

                            <button
                                type="button"
                                className="comparison-refresh-button"
                                onClick={handleRefresh}
                                disabled={loading}
                                title="Refresh comparison"
                            >
                                <RefreshCw
                                    size={16}
                                    className={loading ? "comparison-spin" : ""}
                                />
                            </button>
                        </div>

                        <div className="comparison-run-selectors">
                            <label className="comparison-run-select">
                                <span className="comparison-run-label">
                                    <span className="comparison-run-dot base" />
                                    BASE VERSION
                                </span>

                                <div className="comparison-select-wrapper">
                                    <select
                                        value={baseRunId}
                                        onChange={event =>
                                            setBaseRunId(event.target.value)
                                        }
                                    >
                                        {completedRuns.map(run => (
                                            <option
                                                key={run.id}
                                                value={run.id}
                                                disabled={run.id === targetRunId}
                                            >
                                                {formatDate(run.createdAt)}
                                            </option>
                                        ))}
                                    </select>

                                    <ChevronDown size={16} />
                                </div>

                                <small>
                                    Original version
                                </small>
                            </label>

                            <button
                                type="button"
                                className="comparison-swap-button"
                                onClick={handleSwapRuns}
                                disabled={!baseRunId || !targetRunId}
                                title="Swap versions"
                            >
                                <ArrowLeftRight size={19} />
                            </button>

                            <label className="comparison-run-select">
                                <span className="comparison-run-label">
                                    <span className="comparison-run-dot target" />
                                    TARGET VERSION
                                </span>

                                <div className="comparison-select-wrapper">
                                    <select
                                        value={targetRunId}
                                        onChange={event =>
                                            setTargetRunId(event.target.value)
                                        }
                                    >
                                        {completedRuns.map(run => (
                                            <option
                                                key={run.id}
                                                value={run.id}
                                                disabled={run.id === baseRunId}
                                            >
                                                {formatDate(run.createdAt)}
                                            </option>
                                        ))}
                                    </select>

                                    <ChevronDown size={16} />
                                </div>

                                <small>
                                    New version
                                </small>
                            </label>
                        </div>
                    </section>

                    {error && (
                        <div className="comparison-error">
                            <X size={17} />
                            <span>{error}</span>

                            <button
                                type="button"
                                onClick={handleRefresh}
                            >
                                Retry
                            </button>
                        </div>
                    )}

                    {loading && (
                        <div className="comparison-loading">
                            <RefreshCw
                                size={22}
                                className="comparison-spin"
                            />
                            <span>Analyzing structural differences...</span>
                        </div>
                    )}

                    {result && !loading && (
                        <>
                            <section className="comparison-overview">
                                <div className="comparison-overview-heading">
                                    <div>
                                        <span>COMPARISON OVERVIEW</span>
                                        <h2>Structural Changes</h2>
                                    </div>

                                    <div className="comparison-success-label">
                                        <Check size={14} />
                                        Comparison complete
                                    </div>
                                </div>

                                <div className="comparison-stats-grid">
                                    <div className="comparison-stat-card">
                                        <div className="comparison-stat-icon total">
                                            <GitCompare size={19} />
                                        </div>
                                        <span>Total Changes</span>
                                        <strong>
                                            {result.summary.totalChanges}
                                        </strong>
                                        <small>Detected differences</small>
                                    </div>

                                    <div className="comparison-stat-card added">
                                        <div className="comparison-stat-icon">
                                            <Plus size={19} />
                                        </div>
                                        <span>Added</span>
                                        <strong>{result.summary.added}</strong>
                                        <small>New symbols</small>
                                    </div>

                                    <div className="comparison-stat-card removed">
                                        <div className="comparison-stat-icon">
                                            <Minus size={19} />
                                        </div>
                                        <span>Removed</span>
                                        <strong>{result.summary.removed}</strong>
                                        <small>Deleted symbols</small>
                                    </div>

                                    <div className="comparison-stat-card changed">
                                        <div className="comparison-stat-icon">
                                            <ArrowUp size={19} />
                                        </div>
                                        <span>Updated</span>                                        <strong>{result.summary.changed}</strong>
                                        <small>Modified symbols</small>
                                    </div>
                                </div>

                                <div className="comparison-run-metrics">
                                    <div>
                                        <span>BASE SYMBOLS</span>
                                        <strong>{result.baseRun.totalSymbols}</strong>
                                    </div>

                                    <div>
                                        <span>TARGET SYMBOLS</span>
                                        <strong>{result.targetRun.totalSymbols}</strong>
                                    </div>

                                    <div>
                                        <span>BASE FILES</span>
                                        <strong>{result.baseRun.filesScanned}</strong>
                                    </div>

                                    <div>
                                        <span>TARGET FILES</span>
                                        <strong>{result.targetRun.filesScanned}</strong>
                                    </div>

                                    <div>
                                        <span>UNCHANGED</span>
                                        <strong>{result.summary.unchanged}</strong>
                                    </div>
                                </div>
                            </section>

                            <section className="comparison-changes-panel">
                                <div className="comparison-changes-header">
                                    <div>
                                        <h2>Change Explorer</h2>
                                        <p>
                                            Browse symbols detected between
                                            the selected analysis runs.
                                        </p>
                                    </div>

                                    <span className="comparison-result-count">
                                        {filteredItems.length} results
                                    </span>
                                </div>

                                <div className="comparison-toolbar">
                                    <div className="comparison-search">
                                        <Search size={17} />

                                        <input
                                            type="text"
                                            placeholder="Search symbols, files or types..."
                                            value={searchQuery}
                                            onChange={event =>
                                                setSearchQuery(event.target.value)
                                            }
                                        />

                                        {searchQuery && (
                                            <button
                                                type="button"
                                                onClick={() => setSearchQuery("")}
                                                aria-label="Clear search"
                                            >
                                                <X size={15} />
                                            </button>
                                        )}
                                    </div>

                                    <div className="comparison-filters">
                                        {(
                                            [
                                                "ALL",
                                                "ADDED",
                                                "REMOVED",
                                                "RENAMED",
                                                "MOVED",
                                                "MODIFIED"
                                            ] as ChangeFilter[]
                                        ).map(filter => (
                                            <button
                                                key={filter}
                                                type="button"
                                                className={
                                                    activeFilter === filter
                                                        ? `active ${filter.toLowerCase()}`
                                                        : ""
                                                }
                                                onClick={() => setActiveFilter(filter)}
                                            >
                                                {filter === "ALL" ? "All Changes" : filter}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="comparison-change-list">
                                    {filteredItems.length === 0 ? (
                                        <div className="comparison-no-results">
                                            <Search size={25} />
                                            <strong>No matching changes</strong>
                                            <span>
                                                Try another search or filter.
                                            </span>
                                        </div>
                                    ) : (
                                        filteredItems.map(item => (
                                            <article
                                                className={`comparison-change-item ${item.type.toLowerCase()}`}
                                                key={item.id}
                                            >
                                                <div className="comparison-change-status">
                                                    {item.type === "ADDED" && (
                                                        <Plus size={17} />
                                                    )}

                                                    {item.type === "REMOVED" && (
                                                        <Minus size={17} />
                                                    )}

                                                    {item.type === "CHANGED" && (
                                                        <ArrowUp size={17} />
                                                    )}
                                                </div>

                                                <div className="comparison-change-main">
                                                    <div className="comparison-symbol-heading">
                                                        <strong>
                                                            {item.qualifiedName ??
                                                                item.name}
                                                        </strong>

                                                        {item.types.map(type => (
                                                            <span
                                                                key={type}
                                                                className={`comparison-type-badge ${type.toLowerCase()}`}
                                                            >
                                                                {type}
                                                            </span>
                                                        ))}
                                                    </div>

                                                    <div className="comparison-symbol-meta">
                                                        <span>
                                                            <FileCode2 size={13} />
                                                            {item.kind}
                                                        </span>

                                                        <span>
                                                            {item.filePath}
                                                        </span>

                                                        <span>
                                                            <Clock3 size={13} />
                                                            Lines {item.startLine}–{item.endLine}
                                                        </span>
                                                    </div>

 
                                                        {item.type === "CHANGED" &&
                                                        item.previous &&
                                                        item.current && (
                                                            <div className="comparison-change-details">
                                                                <div>
                                                                    <span>BASE</span>
                                                                    <strong>
                                                                        {getSymbolName(item.previous)}
                                                                    </strong>

                                                                    {item.types.includes("MOVED") && (
                                                                        <small className="comparison-change-path">
                                                                            {item.previous.sourceFilePath}
                                                                        </small>
                                                                    )}
                                                                </div>

                                                                <ArrowLeftRight size={15} />

                                                                <div>
                                                                    <span>TARGET</span>
                                                                    <strong>
                                                                        {getSymbolName(item.current)}
                                                                    </strong>

                                                                    {item.types.includes("MOVED") && (
                                                                        <small className="comparison-change-path">
                                                                            {item.current.sourceFilePath}
                                                                        </small>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        )}

                                                </div>
                                            </article>
                                        ))
                                    )}
                                </div>
                            </section>
                        </>
                    )}
                </>
            )}
        </section>
    );
}

export default CodeComparisonPage;
