import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

// Route audit (Part 23): every API handler goes through route() in lib/http.ts, which blocks other sites' form posts,
// turns errors into { error } JSON and logs unexpected ones. A handler written as a plain function skips all of that.

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

function routeFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? routeFiles(p) : e.name === "route.ts" ? [p] : [];
  });
}

const files = routeFiles(path.resolve("src/app"));

test("there are API routes to audit", () => {
  assert.ok(files.length >= 40, `found only ${files.length} route files`);
});

test("every exported handler is wrapped in route()", () => {
  const bad: string[] = [];
  for (const file of files) {
    const src = fs.readFileSync(file, "utf8");
    const rel = path.relative(process.cwd(), file);
    for (const m of METHODS) {
      if (new RegExp(`export\\s+(async\\s+)?function\\s+${m}\\b`).test(src)) bad.push(`${rel}: ${m} is a plain function`);
      const decl = src.match(new RegExp(`export\\s+const\\s+${m}\\s*=\\s*([^\\n]*)`));
      if (decl && !/^route(<[^>]*>)?\(/.test(decl[1].trim())) bad.push(`${rel}: ${m} isn't route(...)`);
    }
    if (!METHODS.some((m) => new RegExp(`export\\s+(const|async\\s+function|function)\\s+${m}\\b`).test(src))) {
      bad.push(`${rel}: exports no handler`);
    }
  }
  assert.deepEqual(bad, []);
});

test("routes that read a request body check it (readJson, formData or a stream)", () => {
  const raw: string[] = [];
  for (const file of files) {
    const src = fs.readFileSync(file, "utf8");
    if (/\breq\.json\(\)/.test(src)) raw.push(path.relative(process.cwd(), file));
  }
  assert.deepEqual(raw, [], "use readJson(req), which answers null for bad JSON instead of throwing a 500");
});
