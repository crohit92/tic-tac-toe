import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serveStatic } from "./realtime";

let root: string;
let outside: string;

beforeAll(() => {
  // A fake client build, plus a secret next to it that must never be served.
  const base = mkdtempSync(join(tmpdir(), "static-test-"));
  root = join(base, "dist");
  outside = join(base, "secret.txt");
  mkdirSync(join(root, "assets"), { recursive: true });
  writeFileSync(join(root, "index.html"), "<html>shell</html>");
  writeFileSync(join(root, "assets", "app-abc123.js"), "console.log(1)");
  writeFileSync(join(root, "favicon.svg"), "<svg/>");
  writeFileSync(outside, "secret");
});

afterAll(() => {
  rmSync(join(root, ".."), { recursive: true, force: true });
});

function get(path: string, method = "GET"): Request {
  return new Request(`http://localhost${path}`, { method });
}

describe("serveStatic", () => {
  test("serves the app shell at the root", async () => {
    const res = await serveStatic(root, get("/"));
    expect(res?.status).toBe(200);
    expect(res?.headers.get("content-type")).toContain("text/html");
    expect(await res?.text()).toBe("<html>shell</html>");
    expect(res?.headers.get("cache-control")).toBe("no-cache");
  });

  test("serves a file and marks hashed assets as immutable", async () => {
    const res = await serveStatic(root, get("/assets/app-abc123.js"));
    expect(res?.status).toBe(200);
    expect(res?.headers.get("content-type")).toContain("javascript");
    expect(res?.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  });

  test("serves other files without the immutable cache rule", async () => {
    const res = await serveStatic(root, get("/favicon.svg"));
    expect(res?.status).toBe(200);
    expect(res?.headers.get("cache-control")).toBe("no-cache");
  });

  test("falls back to the app shell for a screen path with no extension", async () => {
    const res = await serveStatic(root, get("/rooms/ABC123"));
    expect(await res?.text()).toBe("<html>shell</html>");
  });

  test("treats a directory as no file, so it falls back to the app shell", async () => {
    const res = await serveStatic(root, get("/assets"));
    expect(res?.status).toBe(200);
    expect(await res?.text()).toBe("<html>shell</html>");
  });

  test("returns null for a missing file that has an extension", async () => {
    expect(await serveStatic(root, get("/missing.js"))).toBeNull();
  });

  test("never serves a file outside the client folder", async () => {
    // %2f survives URL parsing, so the decoded path is "/../secret.txt".
    expect(await serveStatic(root, get("/..%2fsecret.txt"))).toBeNull();
    expect(await serveStatic(root, get("/%2e%2e%2fsecret.txt"))).toBeNull();
  });

  test("rejects a malformed percent-encoding without throwing", async () => {
    expect(await serveStatic(root, get("/%E0%A4%A"))).toBeNull();
  });

  test("answers HEAD with headers and no body", async () => {
    const res = await serveStatic(root, get("/", "HEAD"));
    expect(res?.status).toBe(200);
    expect(res?.body).toBeNull();
  });

  test("ignores methods other than GET and HEAD", async () => {
    expect(await serveStatic(root, get("/", "POST"))).toBeNull();
  });
});
