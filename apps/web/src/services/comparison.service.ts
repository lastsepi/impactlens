
const API_BASE_URL =
import.meta.env.VITE_API_BASE_URL ??
"http://localhost:3000/api/v1";

export interface ComparisonSymbol {
id: string;
sourceFilePath: string;
name: string;
qualifiedName: string | null;
kind: string;
startLine: number;
endLine: number;
fingerprint: string | null;
structuralSignature: string | null;
}

export interface ComparisonRunInfo {
id: string;
createdAt: string;
filesScanned: number;
totalSymbols: number;
}

export type SymbolChangeType =
| "RENAMED"
| "MOVED"
| "MODIFIED";

export interface SymbolChange {
previous: ComparisonSymbol;
current: ComparisonSymbol;
types: SymbolChangeType[];
}

export interface ComparisonResult {
projectId: string;
baseRun: ComparisonRunInfo;
targetRun: ComparisonRunInfo;

summary: {
    added: number;
    removed: number;
    renamed: number;
    moved: number;
    modified: number;
    changed: number;
    unchanged: number;
    totalChanges: number;
};

changes: {
    added: ComparisonSymbol[];
    removed: ComparisonSymbol[];
    changed: SymbolChange[];
};
}

export async function compareAnalysisRuns(
projectId: string,
baseRunId: string,
targetRunId: string,
signal?: AbortSignal
): Promise<ComparisonResult> {
const params = new URLSearchParams({
    baseRunId,
    targetRunId
});

const url =
    `${API_BASE_URL}/projects/${encodeURIComponent(projectId)}` +
    `/comparison?${params.toString()}`;

const response = await fetch(url, { signal });

if (!response.ok) {
    const message = await response.text();

    throw new Error(
        `Comparison failed (${response.status}): ${message}`
    );
}

return response.json() as Promise<ComparisonResult>;
}
