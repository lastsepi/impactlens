
import { useEffect, useMemo, useState } from "react";
import {
    AlertTriangle,
    ArrowDown,
    FileCode,
    FileText,
    Filter,
    Layers,
    LoaderCircle,
    Search,
    ShieldCheck,
    GitBranch,
    X
} from "lucide-react";

import { getAnalysisSymbols } from "../../services/symbol.service";
import { getImpactAnalysis } from "../../services/impact.service";

import type {
    DependencyType,
    GraphNode
} from "../../types/graph.types";

import type {
    ImpactAnalysisResult,
    ImpactNode
} from "../../types/impact.types";

interface ImpactAnalysisPageProps {
    projectId: string;
    analysisRunId: string;
}

type DepthFilter = "ALL" | "DIRECT" | "INDIRECT";

const DEPENDENCY_TYPES: DependencyType[] = [
    "CALLS",
    "WRITES",
    "EXTENDS",
    "IMPLEMENTS",
    "IMPORTS",
    "REFERENCES",
    "READS",
    "USES"
];

function ImpactAnalysisPage({
    projectId,
    analysisRunId
}: ImpactAnalysisPageProps) {
    const [symbols, setSymbols] = useState<GraphNode[]>([]);
    const [selectedSymbolId, setSelectedSymbolId] = useState("");

    const [symbolQuery, setSymbolQuery] = useState("");
    const [impactQuery, setImpactQuery] = useState("");

    const [depthFilter, setDepthFilter] =
        useState<DepthFilter>("ALL");

    const [dependencyFilter, setDependencyFilter] =
        useState<DependencyType | "ALL">("ALL");

    const [result, setResult] =
        useState<ImpactAnalysisResult | null>(null);

    const [loadingSymbols, setLoadingSymbols] = useState(false);
    const [loadingImpact, setLoadingImpact] = useState(false);

    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        async function loadSymbols() {
            setLoadingSymbols(true);
            setError(null);
            setSymbols([]);
            setSelectedSymbolId("");
            setResult(null);
            setSymbolQuery("");

            try {
                const response = await getAnalysisSymbols(
                    projectId,
                    analysisRunId
                );

                if (!cancelled) {
                    setSymbols(response.symbols);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Failed to load symbols."
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoadingSymbols(false);
                }
            }
        }

        if (projectId && analysisRunId) {
            void loadSymbols();
        } else {
            setSymbols([]);
            setSelectedSymbolId("");
            setResult(null);
        }

        return () => {
            cancelled = true;
        };
    }, [projectId, analysisRunId]);

    useEffect(() => {
        if (!projectId || !analysisRunId || !selectedSymbolId) {
            setResult(null);
            return;
        }

        let cancelled = false;

        async function loadImpact() {
            setLoadingImpact(true);
            setError(null);
            setResult(null);

            try {
                const response = await getImpactAnalysis(
                    projectId,
                    analysisRunId,
                    selectedSymbolId
                );

                if (!cancelled) {
                    setResult(response);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Failed to analyze impact."
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoadingImpact(false);
                }
            }
        }

        void loadImpact();

        return () => {
            cancelled = true;
        };
    }, [projectId, analysisRunId, selectedSymbolId]);

    const selectedSymbol = symbols.find(
        symbol => symbol.id === selectedSymbolId
    );

    const riskClass = result?.riskLevel.toLowerCase() ?? "";

    const filteredSymbols = useMemo(() => {
        const query = symbolQuery.trim().toLowerCase();

        if (!query) return symbols;

        return symbols.filter(symbol => {
            const name =
                (symbol.qualifiedName ?? symbol.name).toLowerCase();

            return (
                name.includes(query) ||
                symbol.filePath.toLowerCase().includes(query) ||
                symbol.kind.toLowerCase().includes(query)
            );
        });
    }, [symbols, symbolQuery]);

    const filteredImpacts = useMemo(() => {
        if (!result) return [];

        const query = impactQuery.trim().toLowerCase();

        return result.impacts.filter(impact => {
            const matchesQuery =
                !query ||
                impact.name.toLowerCase().includes(query) ||
                (impact.qualifiedName ?? "").toLowerCase().includes(query) ||
                impact.filePath.toLowerCase().includes(query) ||
                impact.kind.toLowerCase().includes(query);

            const matchesDepth =
                depthFilter === "ALL" ||
                (depthFilter === "DIRECT" && impact.depth === 1) ||
                (depthFilter === "INDIRECT" && impact.depth > 1);

            const matchesDependency =
                dependencyFilter === "ALL" ||
                impact.dependencyType === dependencyFilter;

            return (
                matchesQuery &&
                matchesDepth &&
                matchesDependency
            );
        });
    }, [result, impactQuery, depthFilter, dependencyFilter]);

    const affectedFileGroups = useMemo(() => {
        if (!result) return [];

        const groups = new Map<string, ImpactNode[]>();

        for (const impact of result.impacts) {
            const existing = groups.get(impact.filePath) ?? [];
            existing.push(impact);
            groups.set(impact.filePath, existing);
        }

        return Array.from(groups.entries())
            .map(([filePath, impacts]) => ({
                filePath,
                impacts
            }))
            .sort((a, b) =>
                b.impacts.length - a.impacts.length ||
                a.filePath.localeCompare(b.filePath)
            );
    }, [result]);

    const depthGroups = useMemo(() => {
        const groups = new Map<number, ImpactNode[]>();

        for (const impact of filteredImpacts) {
            const existing = groups.get(impact.depth) ?? [];
            existing.push(impact);
            groups.set(impact.depth, existing);
        }

        return Array.from(groups.entries())
            .sort(([a], [b]) => a - b);
    }, [filteredImpacts]);

    const hasActiveFilters =
        impactQuery.trim().length > 0 ||
        depthFilter !== "ALL" ||
        dependencyFilter !== "ALL";

    function resetImpactFilters() {
        setImpactQuery("");
        setDepthFilter("ALL");
        setDependencyFilter("ALL");
    }

    return (
        <section className="impact-page">
            <header className="impact-page-header">
                <div>
                    <span className="impact-eyebrow">
                        CODE CHANGE INTELLIGENCE
                    </span>

                    <h1>Impact Analysis</h1>

                    <p>
                        Understand how a code change can affect
                        dependent symbols and files across your project.
                    </p>
                </div>

                <div className="impact-header-icon">
                    <ShieldCheck size={28} />
                </div>
            </header>

            <section className="impact-selector-panel">
                <div className="impact-selector-heading">
                    <Search size={19} />

                    <div>
                        <h2>Select a Symbol</h2>
                        <p>
                            Search and choose a symbol to calculate its
                            potential impact.
                        </p>
                    </div>

                    <span className="impact-symbol-count">
                        {symbols.length} symbols
                    </span>
                </div>

                <div className="impact-symbol-search">
                    <Search size={17} />

                    <input
                        type="text"
                        value={symbolQuery}
                        onChange={event =>
                            setSymbolQuery(event.target.value)
                        }
                        placeholder="Search by symbol, file or kind..."
                        disabled={loadingSymbols || symbols.length === 0}
                    />

                    {symbolQuery && (
                        <button
                            type="button"
                            onClick={() => setSymbolQuery("")}
                            aria-label="Clear symbol search"
                        >
                            <X size={15} />
                        </button>
                    )}
                </div>

                <select
                    className="impact-symbol-select"
                    value={selectedSymbolId}
                    onChange={event =>
                        setSelectedSymbolId(event.target.value)
                    }
                    disabled={loadingSymbols || symbols.length === 0}
                >
                    <option value="">
                        {loadingSymbols
                            ? "Loading symbols..."
                            : symbols.length === 0
                                ? "No symbols available"
                                : "Choose a symbol..."}
                    </option>

                    {filteredSymbols.map(symbol => (
                        <option key={symbol.id} value={symbol.id}>
                            {symbol.qualifiedName ?? symbol.name}
                            {" — "}
                            {symbol.filePath}
                        </option>
                    ))}
                </select>

                {!loadingSymbols &&
                    symbolQuery &&
                    filteredSymbols.length === 0 && (
                        <p className="impact-search-hint">
                            No symbols match your search.
                        </p>
                    )}

                {selectedSymbol && (
                    <div className="impact-selected-symbol">
                        <span>{selectedSymbol.kind}</span>

                        <strong>
                            {selectedSymbol.qualifiedName ??
                                selectedSymbol.name}
                        </strong>

                        <small>{selectedSymbol.filePath}</small>
                    </div>
                )}
            </section>

            {error && (
                <div className="impact-error">
                    <AlertTriangle size={19} />
                    <span>{error}</span>
                </div>
            )}

            {loadingImpact && (
                <div className="impact-loading">
                    <LoaderCircle
                        size={27}
                        className="impact-spinner"
                    />

                    <h3>Analyzing dependencies...</h3>

                    <p>
                        Calculating direct and indirect impacts
                        across the selected analysis.
                    </p>
                </div>
            )}

            {!loadingImpact && result && (
                <>
                    <div className="impact-result-header">
                        <div>
                            <span className="impact-eyebrow">
                                ANALYSIS OVERVIEW
                            </span>

                            <h2>Analysis Results</h2>

                            <p>{result.summary}</p>
                        </div>

                        <div
                            className={`impact-risk-badge ${riskClass}`}
                        >
                            <span>RISK LEVEL</span>
                            <strong>{result.riskLevel}</strong>
                        </div>
                    </div>

                    <div className="impact-stats-grid">
                        <div className="impact-stat-card">
                            <span>Total Impacted Symbols</span>
                            <strong>
                                {result.totalImpactedSymbols}
                            </strong>
                            <small>All affected symbols</small>
                        </div>

                        <div className="impact-stat-card">
                            <span>Direct Impact</span>
                            <strong>{result.directImpactCount}</strong>
                            <small>Depth 1 dependencies</small>
                        </div>

                        <div className="impact-stat-card">
                            <span>Indirect Impact</span>
                            <strong>{result.indirectImpactCount}</strong>
                            <small>Depth 2 and beyond</small>
                        </div>

                        <div className="impact-stat-card">
                            <span>Affected Files</span>
                            <strong>{result.affectedFiles}</strong>
                            <small>Unique source files</small>
                        </div>
                    </div>

                    <div className="impact-details-grid">
                        <section className="impact-panel">
                            <div className="impact-panel-heading">
                                <ShieldCheck size={19} />
                                <h3>Risk Assessment</h3>
                            </div>

                            <div className="impact-risk-score">
                                <strong>{result.riskScore}</strong>
                                <span>/ 100</span>
                            </div>

                            <div
                                className="impact-risk-track"
                                role="progressbar"
                                aria-label="Risk score"
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-valuenow={result.riskScore}
                            >
                                <div
                                    className={`impact-risk-fill ${riskClass}`}
                                    style={{
                                        width: `${Math.min(
                                            100,
                                            Math.max(0, result.riskScore)
                                        )}%`
                                    }}
                                />
                            </div>

                            <div className="impact-risk-meta">
                                <span>Estimated change risk</span>
                                <strong className={riskClass}>
                                    {result.riskLevel}
                                </strong>
                            </div>

                            <div className="impact-extra-stats">
                                <div>
                                    <span>Maximum Dependency Depth</span>
                                    <strong>{result.maxDepth}</strong>
                                </div>

                                <div>
                                    <span>Impacted Symbol Types</span>
                                    <strong>
                                        {Object.keys(
                                            result.affectedKinds
                                        ).length}
                                    </strong>
                                </div>
                            </div>
                        </section>

                        <section className="impact-panel">
                            <div className="impact-panel-heading">
                                <Layers size={19} />
                                <h3>Affected Symbol Types</h3>
                            </div>

                            {Object.entries(result.affectedKinds).length ===
                            0 ? (
                                <p className="impact-empty-text">
                                    No affected symbol types.
                                </p>
                            ) : (
                                <div className="impact-kind-list">
                                    {Object.entries(
                                        result.affectedKinds
                                    )
                                        .sort((a, b) => b[1] - a[1])
                                        .map(([kind, count]) => (
                                            <div
                                                className="impact-kind-item"
                                                key={kind}
                                            >
                                                <span>{kind}</span>
                                                <strong>{count}</strong>
                                            </div>
                                        ))}
                                </div>
                            )}
                        </section>
                    </div>

                    <section className="impact-panel impact-files-panel">
                        <div className="impact-panel-heading">
                            <FileText size={19} />
                            <h3>Affected Files</h3>

                            <span className="impact-panel-count">
                                {affectedFileGroups.length} files
                            </span>
                        </div>

                        {affectedFileGroups.length === 0 ? (
                            <p className="impact-empty-text">
                                No affected files were found.
                            </p>
                        ) : (
                            <div className="impact-file-list">
                                {affectedFileGroups.map(group => (
                                    <div
                                        className="impact-file-item"
                                        key={group.filePath}
                                    >
                                        <div className="impact-file-icon">
                                            <FileCode size={17} />
                                        </div>

                                        <div className="impact-file-info">
                                            <strong>
                                                {group.filePath
                                                    .split(/[\\/]/)
                                                    .pop()}
                                            </strong>

                                            <small>
                                                {group.filePath}
                                            </small>
                                        </div>

                                        <span className="impact-file-count">
                                            {group.impacts.length}{" "}
                                            {group.impacts.length === 1
                                                ? "symbol"
                                                : "symbols"}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>

                    <section className="impact-panel impact-explorer">
                        <div className="impact-panel-heading">
                            <GitBranch size={19} />
                            <div>
                                <h3>Dependency Impact Explorer</h3>
                                <p>
                                    Explore affected symbols by dependency
                                    depth and relationship type.
                                </p>
                            </div>
                        </div>

                        <div className="impact-chain-root">
                            <span>CHANGED SYMBOL</span>

                            <strong>
                                {result.changedSymbol.qualifiedName ??
                                    result.changedSymbol.name}
                            </strong>

                            <small>
                                {result.changedSymbol.filePath}
                            </small>
                        </div>

                        <div className="impact-explorer-toolbar">
                            <div className="impact-search-control">
                                <Search size={16} />

                                <input
                                    type="text"
                                    value={impactQuery}
                                    onChange={event =>
                                        setImpactQuery(event.target.value)
                                    }
                                    placeholder="Search impacted symbols or files..."
                                />
                            </div>

                            <label className="impact-filter-control">
                                <Filter size={15} />

                                <select
                                    value={depthFilter}
                                    onChange={event =>
                                        setDepthFilter(
                                            event.target.value as DepthFilter
                                        )
                                    }
                                >
                                    <option value="ALL">
                                        All depths
                                    </option>
                                    <option value="DIRECT">
                                        Direct only
                                    </option>
                                    <option value="INDIRECT">
                                        Indirect only
                                    </option>
                                </select>
                            </label>

                            <label className="impact-filter-control">
                                <select
                                    value={dependencyFilter}
                                    onChange={event =>
                                        setDependencyFilter(
                                            event.target.value as
                                                | DependencyType
                                                | "ALL"
                                        )
                                    }
                                >
                                    <option value="ALL">
                                        All relationships
                                    </option>

                                    {DEPENDENCY_TYPES.map(type => (
                                        <option
                                            key={type}
                                            value={type}
                                        >
                                            {type}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            {hasActiveFilters && (
                                <button
                                    type="button"
                                    className="impact-reset-filters"
                                    onClick={resetImpactFilters}
                                >
                                    <X size={14} />
                                    Reset
                                </button>
                            )}
                        </div>

                        <div className="impact-explorer-summary">
                            <span>
                                Showing{" "}
                                <strong>{filteredImpacts.length}</strong>{" "}
                                of{" "}
                                <strong>{result.impacts.length}</strong>{" "}
                                impacted symbols
                            </span>
                        </div>

                        {result.impacts.length === 0 ? (
                            <div className="impact-no-dependencies">
                                <ShieldCheck size={22} />

                                <strong>No dependent symbols found</strong>

                                <span>
                                    The selected symbol has no incoming
                                    dependencies in this analysis.
                                </span>
                            </div>
                        ) : filteredImpacts.length === 0 ? (
                            <div className="impact-no-dependencies">
                                <Search size={22} />

                                <strong>No matching symbols</strong>

                                <span>
                                    Try changing your search or filters.
                                </span>
                            </div>
                        ) : (
                            <div className="impact-depth-groups">
                                {depthGroups.map(([depth, impacts]) => (
                                    <section
                                        className="impact-depth-group"
                                        key={depth}
                                    >
                                        <div className="impact-depth-heading">
                                            <div>
                                                <span className="impact-depth-number">
                                                    {depth}
                                                </span>

                                                <div>
                                                    <strong>
                                                        {depth === 1
                                                            ? "Direct Dependencies"
                                                            : `Indirect Dependencies · Depth ${depth}`}
                                                    </strong>

                                                    <small>
                                                        {depth === 1
                                                            ? "Directly depends on the changed symbol"
                                                            : `${depth} dependency levels away`}
                                                    </small>
                                                </div>
                                            </div>

                                            <span className="impact-depth-count">
                                                {impacts.length}
                                            </span>
                                        </div>

                                        <div className="impact-chain-list">
                                            {impacts.map(impact => (
                                                <div
                                                    className="impact-chain-item"
                                                    key={impact.symbolId}
                                                >
                                                    <div className="impact-chain-connector">
                                                        <ArrowDown size={17} />
                                                    </div>

                                                    <div className="impact-chain-node">
                                                        <div className="impact-chain-symbol">
                                                            <strong>
                                                                {impact.qualifiedName ??
                                                                    impact.name}
                                                            </strong>

                                                            <span>
                                                                {impact.kind}
                                                            </span>

                                                            <small>
                                                                {impact.filePath}
                                                                {" · Lines "}
                                                                {impact.startLine}
                                                                {"–"}
                                                                {impact.endLine}
                                                            </small>
                                                        </div>

                                                        <div className="impact-chain-meta">
                                                            <span>
                                                                {impact.dependencyType}
                                                            </span>

                                                            <span>
                                                                Depth {impact.depth}
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </section>
                                ))}
                            </div>
                        )}
                    </section>
                </>
            )}

            {!loadingSymbols &&
                !loadingImpact &&
                !error &&
                !selectedSymbolId && (
                    <div className="impact-empty-state">
                        <Search size={30} />

                        <h3>Ready to Analyze</h3>

                        <p>
                            Select a symbol above to discover its potential
                            impact across your project.
                        </p>
                    </div>
                )}
        </section>
    );
}

export default ImpactAnalysisPage;
