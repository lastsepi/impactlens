
import {
    Injectable,
    NotFoundException,
    BadRequestException
} from "@nestjs/common";

import { PrismaService } from "../prisma.service.js";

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
                },
                include: {
                    sourceFile: {
                        select: {
                            path: true
                        }
                    }
                }
            }),
            this.prisma.codeSymbol.findMany({
                where: {
                    analysisRunId: targetRunId
                },
                include: {
                    sourceFile: {
                        select: {
                            path: true
                        }
                    }
                }
            })
        ]);

        const getSymbolKey = (symbol: typeof baseSymbols[number]) => {
            return [
                symbol.sourceFile.path,
                symbol.qualifiedName ?? `${symbol.kind}:${symbol.name}`
            ].join("::");
        };

        const baseMap = new Map(
            baseSymbols.map(symbol => [
                getSymbolKey(symbol),
                symbol
            ])
        );

        const targetMap = new Map(
            targetSymbols.map(symbol => [
                getSymbolKey(symbol),
                symbol
            ])
        );

        const added = targetSymbols.filter(
            symbol => !baseMap.has(getSymbolKey(symbol))
        );

        const removed = baseSymbols.filter(
            symbol => !targetMap.has(getSymbolKey(symbol))
        );

        const changed = targetSymbols.filter(symbol => {
            const previous = baseMap.get(getSymbolKey(symbol));

            if (!previous) {
                return false;
            }

            return (
                previous.name !== symbol.name ||
                previous.kind !== symbol.kind ||
                previous.qualifiedName !== symbol.qualifiedName
            );
        }).map(symbol => ({
            previous: baseMap.get(getSymbolKey(symbol)),
            current: symbol
        }));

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
                changed: changed.length,
                unchanged:
                    baseSymbols.length -
                    removed.length -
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
