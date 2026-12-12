import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { compressedJson } from "@/lib/compressedJson";

const big = { prospects: Array.from({ length: 500 }, (_, i) => ({ id: `player-${i}`, name: `Player ${i}`, score: i / 7 })) };
const req = (enc?: string) => new Request("http://x/api/prospects", { headers: enc ? { "accept-encoding": enc } : {} });

describe("compressedJson", () => {
  it("gzips large bodies when the client accepts gzip, and the body round-trips", async () => {
    const res = compressedJson(req("gzip, deflate, br"), big, { headers: { "Cache-Control": "no-store" } });
    expect(res.headers.get("content-encoding")).toBe("gzip");
    expect(res.headers.get("vary")).toContain("Accept-Encoding");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const buf = Buffer.from(await res.arrayBuffer());
    expect(buf.byteLength).toBeLessThan(JSON.stringify(big).length / 3);
    expect(JSON.parse(gunzipSync(buf).toString())).toEqual(big);
  });
  it("sends plain JSON without Accept-Encoding: gzip", async () => {
    const res = compressedJson(req(), big);
    expect(res.headers.get("content-encoding")).toBeNull();
    expect(await res.json()).toEqual(big);
  });
  it("leaves tiny bodies uncompressed and keeps the status", async () => {
    const res = compressedJson(req("gzip"), { ok: true }, { status: 201 });
    expect(res.headers.get("content-encoding")).toBeNull();
    expect(res.status).toBe(201);
  });
  it("reuses the compressed body for the same cache key", async () => {
    const a = Buffer.from(await compressedJson(req("gzip"), big, { cacheKey: "t:1" }).arrayBuffer());
    const b = Buffer.from(await compressedJson(req("gzip"), { different: true, pad: "x".repeat(2000) }, { cacheKey: "t:1" }).arrayBuffer());
    expect(b.equals(a)).toBe(true);
  });
});
