
import {
    Injectable,
    NotFoundException,
    BadRequestException
} from "@nestjs/common";

import { PrismaService } from "../prisma.service.js";

type SymbolRecord = {
    id: string;
    sourceFilePath: string;
    name: string;
    qualifiedName: string | null;
    kind: string;
    fingerprint: string | null;
    structuralSignature: string | null;
};

type SymbolChange = {
    previous: SymbolRecord;
    current: SymbolRecord;
    types: ("RENAMED" | "MOVED" | "MODIFIED")[];
};

@Injectable()
export class ComparisonService {
    constructor(
        private readonly prisma: PrismaService
    ) {}

    async compareAnalysisRuns(
        projectId: string,
        baseRunId: string,
        targetRunId: string
    ) {
        if (baseRunId === targetRunId) {
            throw new BadRequestException(
                "Cannot compare an analysis run with itself."
            );
        }

        const [baseRun, targetRun] = await Promise.all([
            this.prisma.analysisRun.findFirst({
                where: {
                    id: baseRunId,
                    projectId
                }
            }),
            this.prisma.analysisRun.findFirst({
                where: {
                    id: targetRunId,
                    projectId
                }
            })
        ]);

        if (!baseRun || !targetRun) {
            throw new NotFoundException(
                "One or both analysis runs were not found."
            );
        }

        if (
            baseRun.status !== "COMPLETED" ||
            targetRun.status !== "COMPLETED"
        ) {
            throw new BadRequestException(
                "Both analysis runs must be completed."
            );
        }

        const [baseSymbols, targetSymbols] = await Promise.all([
            this.prisma.codeSymbol.findMany({
                where: {
                    analysisRunId: baseRunId
                }
            }),
            this.prisma.codeSymbol.findMany({
                where: {
                    analysisRunId: targetRunId
                }
            })
        ]);

        const matchedBaseIds = new Set<string>();
        const matchedTargetIds = new Set<string>();

        const matchedPairs: {
            previous: typeof baseSymbols[number];
            current: typeof targetSymbols[number];
        }[] = [];

        const groupBy = <T>(
            items: T[],
            getKey: (item: T) => string | null
        ): Map<string, T[]> => {
            const groups = new Map<string, T[]>();

            for (const item of items) {
                const key = getKey(item);

                if (!key) {
                    continue;
                }

                const group = groups.get(key) ?? [];
                group.push(item);

                groups.set(key, group);
            }

            return groups;
        };

        // Phase 1: Match symbols using their exact identity.
        const getIdentityKey = (symbol: SymbolRecord): string => {
            return [
                symbol.kind,
                symbol.sourceFilePath,
                symbol.qualifiedName ?? symbol.name
            ].join("::");
        };

        const baseIdentityGroups = groupBy(
            baseSymbols,
            getIdentityKey
        );

        const targetIdentityGroups = groupBy(
            targetSymbols,
            getIdentityKey
        );

        for (const [key, baseGroup] of baseIdentityGroups) {
            const targetGroup = targetIdentityGroups.get(key);

            if (
                baseGroup.length !== 1 ||
                !targetGroup ||
                targetGroup.length !== 1
            ) {
                continue;
            }

            const previous = baseGroup[0];
            const current = targetGroup[0];

            matchedBaseIds.add(previous.id);
            matchedTargetIds.add(current.id);

            matchedPairs.push({
                previous,
                current
            });
        }

        // Phase 2: Match remaining symbols using unique fingerprints.
        const remainingBaseSymbols = baseSymbols.filter(
            symbol => !matchedBaseIds.has(symbol.id)
        );

        const remainingTargetSymbols = targetSymbols.filter(
            symbol => !matchedTargetIds.has(symbol.id)
        );

        const getFingerprintKey = (
            symbol: SymbolRecord
        ): string | null => {
            if (!symbol.fingerprint) {
                return null;
            }

            return `${symbol.kind}::${symbol.fingerprint}`;
        };

        const baseFingerprintGroups = groupBy(
            remainingBaseSymbols,
            getFingerprintKey
        );

        const targetFingerprintGroups = groupBy(
            remainingTargetSymbols,
            getFingerprintKey
        );

        for (const [key, baseGroup] of baseFingerprintGroups) {
            const targetGroup = targetFingerprintGroups.get(key);

            if (
                baseGroup.length !== 1 ||
                !targetGroup ||
                targetGroup.length !== 1
            ) {
                continue;
            }

            const previous = baseGroup[0];
            const current = targetGroup[0];

            matchedBaseIds.add(previous.id);
            matchedTargetIds.add(current.id);

            matchedPairs.push({
                previous,
                current
            });
        }

        // Phase 3: Classify matched symbols.
        const changed: SymbolChange[] = [];
        let unchanged = 0;

        for (const pair of matchedPairs) {
            const { previous, current } = pair;

            const types: SymbolChange["types"] = [];

            if (
                previous.name !== current.name ||
                previous.qualifiedName !== current.qualifiedName
            ) {
                types.push("RENAMED");
            }

            if (
                previous.sourceFilePath !== current.sourceFilePath
            ) {
                types.push("MOVED");
            }

            if (
                previous.structuralSignature !== null &&
                current.structuralSignature !== null &&
                previous.structuralSignature !==
                    current.structuralSignature
            ) {
                types.push("MODIFIED");
            }

            if (types.length > 0) {
                changed.push({
                    previous,
                    current,
                    types
                });
            } else {
                unchanged++;
            }
        }

        // Phase 4: Collect unmatched symbols.
        const added = targetSymbols.filter(
            symbol => !matchedTargetIds.has(symbol.id)
        );

        const removed = baseSymbols.filter(
            symbol => !matchedBaseIds.has(symbol.id)
        );

        const renamed = changed.filter(
            item => item.types.includes("RENAMED")
        ).length;

        const moved = changed.filter(
            item => item.types.includes("MOVED")
        ).length;

        const modified = changed.filter(
            item => item.types.includes("MODIFIED")
        ).length;

        return {
            projectId,

            baseRun: {
                id: baseRun.id,
                createdAt: baseRun.createdAt,
                filesScanned: baseRun.filesScanned,
                totalSymbols: baseSymbols.length
            },

            targetRun: {
                id: targetRun.id,
                createdAt: targetRun.createdAt,
                filesScanned: targetRun.filesScanned,
                totalSymbols: targetSymbols.length
            },

            summary: {
                added: added.length,
                removed: removed.length,
                renamed,
                moved,
                modified,
                changed: changed.length,
                unchanged,
                totalChanges:
                    added.length +
                    removed.length +
                    changed.length
            },

            changes: {
                added,
                removed,
                changed
            }
        };
    }
}
