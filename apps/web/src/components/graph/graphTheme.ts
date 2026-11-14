import {
    Box,
    Braces,
    Code2,
    Database,
    FileCode,
    Layers
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import type {
    DependencyType,
    SymbolKind
} from "../../types/graph.types";

export interface SymbolKindStyle {
    label: string;
    icon: LucideIcon;
    color: string;
}

export interface DependencyTypeStyle {
    label: string;
    color: string;
}

export const symbolKindStyles: Record<SymbolKind, SymbolKindStyle> = {
    CLASS: { label: "Class", icon: Box, color: "#8b5cf6" },
    METHOD: { label: "Method", icon: Code2, color: "#3b82f6" },
    FUNCTION: { label: "Function", icon: Braces, color: "#06b6d4" },
    INTERFACE: { label: "Interface", icon: Layers, color: "#10b981" },
    ENUM: { label: "Enum", icon: Database, color: "#f59e0b" },
    PROPERTY: { label: "Property", icon: FileCode, color: "#ec4899" },
    FIELD: { label: "Field", icon: FileCode, color: "#ec4899" },
    VARIABLE: { label: "Variable", icon: Braces, color: "#64748b" },
    CONSTRUCTOR: { label: "Constructor", icon: Box, color: "#a78bfa" },
    MODULE: { label: "Module", icon: Layers, color: "#14b8a6" },
    TYPE_ALIAS: { label: "Type Alias", icon: FileCode, color: "#f97316" }
};

export const dependencyTypeStyles: Record<DependencyType, DependencyTypeStyle> = {
    CALLS: { label: "Calls", color: "#38bdf8" },
    IMPORTS: { label: "Imports", color: "#64748b" },
    EXTENDS: { label: "Extends", color: "#8b5cf6" },
    IMPLEMENTS: { label: "Implements", color: "#10b981" },
    REFERENCES: { label: "References", color: "#94a3b8" },
    READS: { label: "Reads", color: "#22c55e" },
    WRITES: { label: "Writes", color: "#f59e0b" },
    USES: { label: "Uses", color: "#7c83ff" }
};

export const SYMBOL_KINDS = Object.keys(symbolKindStyles) as SymbolKind[];

export const DEPENDENCY_TYPES = Object.keys(
    dependencyTypeStyles
) as DependencyType[];