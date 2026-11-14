import test from "node:test";

import {
    strictEqual,
    notStrictEqual,
    ok
} from "node:assert";

import {
    SymbolExtractorService
} from "../../src/analyzer/symbol-extractor.service.js";

const extractor = new SymbolExtractorService();

function findSymbol(
    sourceCode: string,
    name: string,
    fileName = "source.ts"
) {
    const result = extractor.extract(sourceCode, fileName);

    const symbol = result.symbols.find(
        item => item.name === name
    );

    ok(symbol, `Expected symbol "${name}" to be extracted`);

    return symbol;
}

test("Extractor should detect classes, functions, methods and variables", () => {
    const source = `
        class UserService {
            getUser() {
                return true;
            }
        }

        function greet() {
            return "hello";
        }

        const count = 10;
    `;

    const result = extractor.extract(source);

    ok(result.symbols.some(s => s.name === "UserService" && s.kind === "CLASS"));
    ok(result.symbols.some(s => s.name === "getUser" && s.kind === "METHOD"));
    ok(result.symbols.some(s => s.name === "greet" && s.kind === "FUNCTION"));
    ok(result.symbols.some(s => s.name === "count" && s.kind === "VARIABLE"));
});

test("Extractor should generate correct qualified names", () => {
    const source = `
        class UserService {
            getUser(id: number) {
                return id;
            }
        }
    `;

    const result = extractor.extract(source);

    const method = result.symbols.find(
        s => s.name === "getUser"
    );

    const parameter = result.symbols.find(
        s => s.name === "id"
    );

    strictEqual(method?.qualifiedName, "UserService.getUser");
    strictEqual(parameter?.qualifiedName, "UserService.getUser.id");
});

test("Fingerprint should remain stable after a symbol rename", () => {
    const first = findSymbol(
        "function getUser() { return true; }",
        "getUser"
    );

    const second = findSymbol(
        "function findUser() { return true; }",
        "findUser"
    );

    strictEqual(first.fingerprint, second.fingerprint);
});

test("Structural signature should remain stable after a simple rename", () => {
    const first = findSymbol(
        "function getUser() { return true; }",
        "getUser"
    );

    const second = findSymbol(
        "function findUser() { return true; }",
        "findUser"
    );

    strictEqual(
        first.structuralSignature,
        second.structuralSignature
    );
});

test("Structural signature should detect function body changes", () => {
    const first = findSymbol(
        "function getUser() { return true; }",
        "getUser"
    );

    const second = findSymbol(
        "function getUser() { return false; }",
        "getUser"
    );

    strictEqual(first.fingerprint, second.fingerprint);

    notStrictEqual(
        first.structuralSignature,
        second.structuralSignature
    );
});

test("Structural signature should ignore formatting and comments", () => {
    const first = findSymbol(
        "function getUser(){return true;}",
        "getUser"
    );

    const second = findSymbol(
        `
        // Find a user
        function getUser() {
            return true;
        }
        `,
        "getUser"
    );

    strictEqual(
        first.structuralSignature,
        second.structuralSignature
    );
});

test("Extractor should report invalid TypeScript syntax", () => {
    const result = extractor.extract(
        "function broken( {"
    );

    ok(result.errors.length > 0);
});

test("Extractor should preserve source line positions", () => {
    const result = extractor.extract(`
function first() {
    return true;
}

function second() {
    return false;
}
`);

    const first = result.symbols.find(
        s => s.name === "first"
    );

    const second = result.symbols.find(
        s => s.name === "second"
    );

    ok(first);
    ok(second);

    strictEqual(first.startLine, 2);
    strictEqual(second.startLine, 6);
});
