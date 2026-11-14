import test from "node:test";

import {
    strictEqual,
    deepStrictEqual,
    ok
} from "node:assert";

import {
    BadRequestException,
    NotFoundException
} from "@nestjs/common";

import {
    ComparisonService
} from "../../src/comparison/comparison.service.js";

import {
    PrismaService
} from "../../src/prisma.service.js";

type TestSymbol = {
    id: string;
    sourceFilePath: string;
    name: string;
    qualifiedName: string | null;
    kind: string;
    fingerprint: string | null;
    structuralSignature: string | null;
};

const createSymbol = (
    id: string,
    overrides: Partial<TestSymbol> = {}
): TestSymbol => ({
    id,
    sourceFilePath: "src/user.ts",
    name: "getUser",
    qualifiedName: "UserService.getUser",
    kind: "FUNCTION",
    fingerprint: "fingerprint-1",
    structuralSignature: "signature-1",
    ...overrides
});

const createRun = (id: string, status = "COMPLETED") => ({
    id,
    projectId: "project-1",
    status,
    createdAt: new Date("2026-11-14T10:00:00Z"),
    filesScanned: 2
});

function createHarness(
    baseSymbols: TestSymbol[],
    targetSymbols: TestSymbol[],
    baseStatus = "COMPLETED",
    targetStatus = "COMPLETED"
) {
    const baseRun = createRun("base", baseStatus);
    const targetRun = createRun("target", targetStatus);

    const prismaMock = {
        analysisRun: {
            findFirst: async ({ where }: {
                where: { id: string }
            }) => {
                if (where.id === "base") return baseRun;
                if (where.id === "target") return targetRun;
                return null;
            }
        },
        codeSymbol: {
            findMany: async ({ where }: {
                where: { analysisRunId: string }
            }) => {
                return where.analysisRunId === "base"
                    ? baseSymbols
                    : targetSymbols;
            }
        }
    };

    const service = new ComparisonService(
        prismaMock as unknown as PrismaService
    );

    return service;
}

async function compare(
    baseSymbols: TestSymbol[],
    targetSymbols: TestSymbol[]
) {
    const service = createHarness(
        baseSymbols,
        targetSymbols
    );

    return service.compareAnalysisRuns(
        "project-1",
        "base",
        "target"
    );
}

test("Comparison should detect added symbols", async () => {
    const result = await compare(
        [],
        [createSymbol("new")]
    );

    strictEqual(result.summary.added, 1);
    strictEqual(result.summary.removed, 0);
    strictEqual(result.changes.added.length, 1);
});

test("Comparison should detect removed symbols", async () => {
    const result = await compare(
        [createSymbol("old")],
        []
    );

    strictEqual(result.summary.removed, 1);
    strictEqual(result.summary.added, 0);
    strictEqual(result.changes.removed.length, 1);
});

test("Comparison should detect renamed symbols", async () => {
    const previous = createSymbol("old");

    const current = createSymbol("new", {
        name: "findUser",
        qualifiedName: "UserService.findUser"
    });

    const result = await compare(
        [previous],
        [current]
    );

    strictEqual(result.summary.renamed, 1);
    strictEqual(result.summary.changed, 1);

    deepStrictEqual(
        result.changes.changed[0].types,
        ["RENAMED"]
    );
});

test("Comparison should detect moved symbols", async () => {
    const previous = createSymbol("old");

    const current = createSymbol("new", {
        sourceFilePath: "src/services/user.ts"
    });

    const result = await compare(
        [previous],
        [current]
    );

    strictEqual(result.summary.moved, 1);

    deepStrictEqual(
        result.changes.changed[0].types,
        ["MOVED"]
    );
});

test("Comparison should detect structurally modified symbols", async () => {
    const previous = createSymbol("old");

    const current = createSymbol("new", {
        structuralSignature: "signature-2"
    });

    const result = await compare(
        [previous],
        [current]
    );

    strictEqual(result.summary.modified, 1);

    deepStrictEqual(
        result.changes.changed[0].types,
        ["MODIFIED"]
    );
});

test("Comparison should detect multiple change types on one symbol", async () => {
    const previous = createSymbol("old");

    const current = createSymbol("new", {
        name: "findUser",
        qualifiedName: "UserService.findUser",
        sourceFilePath: "src/services/user.ts",
        structuralSignature: "signature-2"
    });

    const result = await compare(
        [previous],
        [current]
    );

    strictEqual(result.summary.changed, 1);
    strictEqual(result.summary.renamed, 1);
    strictEqual(result.summary.moved, 1);
    strictEqual(result.summary.modified, 1);

    deepStrictEqual(
        result.changes.changed[0].types,
        ["RENAMED", "MOVED", "MODIFIED"]
    );

    strictEqual(result.summary.totalChanges, 1);
});

test("Comparison should detect unchanged symbols", async () => {
    const result = await compare(
        [createSymbol("old")],
        [createSymbol("new")]
    );

    strictEqual(result.summary.unchanged, 1);
    strictEqual(result.summary.changed, 0);
    strictEqual(result.summary.totalChanges, 0);
});

test("Comparison should not force ambiguous fingerprint matches", async () => {
    const base = [
        createSymbol("base-1", {
            name: "first",
            qualifiedName: "Service.first"
        }),
        createSymbol("base-2", {
            name: "second",
            qualifiedName: "Service.second"
        })
    ];

    const target = [
        createSymbol("target-1", {
            name: "third",
            qualifiedName: "Service.third"
        }),
        createSymbol("target-2", {
            name: "fourth",
            qualifiedName: "Service.fourth"
        })
    ];

    const result = await compare(base, target);

    strictEqual(result.summary.added, 2);
    strictEqual(result.summary.removed, 2);
    strictEqual(result.summary.changed, 0);
});

test("Comparison should reject comparing a run with itself", async () => {
    const service = createHarness([], []);

    await ok(
        service.compareAnalysisRuns(
            "project-1",
            "base",
            "base"
        ).then(
            () => false,
            error => error instanceof BadRequestException
        )
    );
});

test("Comparison should reject incomplete analysis runs", async () => {
    const service = createHarness(
        [],
        [],
        "PROCESSING",
        "COMPLETED"
    );

    await ok(
        service.compareAnalysisRuns(
            "project-1",
            "base",
            "target"
        ).then(
            () => false,
            error => error instanceof BadRequestException
        )
    );
});

test("Comparison should reject missing analysis runs", async () => {
    const service = createHarness([], []);

    await ok(
        service.compareAnalysisRuns(
            "project-1",
            "missing",
            "target"
        ).then(
            () => false,
            error => error instanceof NotFoundException
        )
    );
});
