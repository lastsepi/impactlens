
import { useEffect, useRef, useState } from "react";
import {
    Search,
    RotateCcw,
    Filter,
    Orbit,
    LayoutGrid
} from "lucide-react";

import type {
    DependencyType,
    GraphFilters,
    SymbolKind
} from "../../types/graph.types";

import {
    DEPENDENCY_TYPES,
    SYMBOL_KINDS,
    dependencyTypeStyles,
    symbolKindStyles
} from "./graphTheme";

export type GraphViewMode = "neural" | "architecture";

interface GraphToolbarProps {
    filters: GraphFilters;
    onFiltersChange: (filters: GraphFilters) => void;
    viewMode: GraphViewMode;
    onViewModeChange: (mode: GraphViewMode) => void;
}

const SEARCH_DEBOUNCE_MS = 300;

function GraphToolbar({
    filters,
    onFiltersChange,
    viewMode,
    onViewModeChange
}: GraphToolbarProps) {
    const [searchText, setSearchText] = useState(filters.search ?? "");

    const filtersRef = useRef(filters);
    const onFiltersChangeRef = useRef(onFiltersChange);
    const lastCommittedSearchRef = useRef(filters.search);

    useEffect(() => {
        filtersRef.current = filters;
        onFiltersChangeRef.current = onFiltersChange;
    });

    useEffect(() => {
        if (filters.search !== lastCommittedSearchRef.current) {
            lastCommittedSearchRef.current = filters.search;
            setSearchText(filters.search ?? "");
        }
    }, [filters.search]);

    useEffect(() => {
        const next = searchText || undefined;

        if (next === filtersRef.current.search) {
            return;
        }

        const timer = window.setTimeout(() => {
            lastCommittedSearchRef.current = next;

            onFiltersChangeRef.current({
                ...filtersRef.current,
                search: next
            });
        }, SEARCH_DEBOUNCE_MS);

        return () => window.clearTimeout(timer);
    }, [searchText]);

    function handleKindChange(value: string) {
        const kind: SymbolKind | undefined = SYMBOL_KINDS.find(
            item => item === value
        );

        onFiltersChange({
            ...filters,
            kind
        });
    }

    function handleDependencyTypeChange(value: string) {
        const dependencyType: DependencyType | undefined =
            DEPENDENCY_TYPES.find(item => item === value);

        onFiltersChange({
            ...filters,
            dependencyType
        });
    }

    function resetFilters() {
        setSearchText("");
        onFiltersChange({});
    }

    return (
        <div className="graph-toolbar">
            <div className="graph-search">
                <Search size={16} />

                <input
                    type="text"
                    placeholder="Search symbols..."
                    aria-label="Search symbols"
                    value={searchText}
                    onChange={event => setSearchText(event.target.value)}
                />
            </div>

            <div className="graph-filter">
                <Filter size={15} />

                <select
                    aria-label="Filter by symbol type"
                    value={filters.kind ?? ""}
                    onChange={event => handleKindChange(event.target.value)}
                >
                    <option value="">All Symbol Types</option>

                    {SYMBOL_KINDS.map(kind => (
                        <option key={kind} value={kind}>
                            {symbolKindStyles[kind].label}
                        </option>
                    ))}
                </select>
            </div>

            <div className="graph-filter">
                <select
                    aria-label="Filter by dependency type"
                    value={filters.dependencyType ?? ""}
                    onChange={event =>
                        handleDependencyTypeChange(event.target.value)
                    }
                >
                    <option value="">All Dependencies</option>

                    {DEPENDENCY_TYPES.map(type => (
                        <option key={type} value={type}>
                            {dependencyTypeStyles[type].label}
                        </option>
                    ))}
                </select>
            </div>

            <div className="graph-view-switch" role="group" aria-label="Graph view">
                <button
                    type="button"
                    className={`graph-view-option ${
                        viewMode === "neural" ? "active" : ""
                    }`}
                    onClick={() => onViewModeChange("neural")}
                    aria-pressed={viewMode === "neural"}
                    title="Neural 3D View"
                >
                    <Orbit size={15} />
                    <span>Neural 3D</span>
                </button>

                <button
                    type="button"
                    className={`graph-view-option ${
                        viewMode === "architecture" ? "active" : ""
                    }`}
                    onClick={() => onViewModeChange("architecture")}
                    aria-pressed={viewMode === "architecture"}
                    title="Architecture 2D View"
                >
                    <LayoutGrid size={15} />
                    <span>Architecture</span>
                </button>
            </div>

            <button
                type="button"
                className="graph-reset-button"
                onClick={resetFilters}
                title="Reset filters"
            >
                <RotateCcw size={15} />
                Reset
            </button>
        </div>
    );
}

export default GraphToolbar;
