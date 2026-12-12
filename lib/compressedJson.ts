import { gzipSync } from "node:zlib";

/**
 * JSON response that is gzipped when the client accepts it.
 *
 * Route handler responses were going out uncompressed (/api/prospects was
 * ~1.7 MB raw on every Compare/search load; the same data gzips to ~250 KB).
 * Pages were already compressed; these API responses were not.
 *
 * `cacheKey` (e.g. the snapshot version plus the endpoint) lets a large,
 * unchanging body be compressed once per data version instead of on every
 * request.
 */
const cache = new Map<string, Buffer>();
const MAX_CACHE_ENTRIES = 8;
const MIN_BYTES = 1024;

export function acceptsGzip(request: Request): boolean {
  return /\bgzip\b/i.test(request.headers.get("accept-encoding") ?? "");
}

export function compressedJson(
  request: Request,
  body: unknown,
  init: { status?: number; headers?: Record<string, string>; cacheKey?: string } = {}
): Response {
  const json = JSON.stringify(body);
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  headers.append("Vary", "Accept-Encoding");
  const status = init.status ?? 200;

  if (!acceptsGzip(request) || Buffer.byteLength(json) < MIN_BYTES) {
    return new Response(json, { status, headers });
  }

  let gz = init.cacheKey ? cache.get(init.cacheKey) : undefined;
  if (!gz) {
    gz = gzipSync(json);
    if (init.cacheKey) {
      if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value as string);
      cache.set(init.cacheKey, gz);
    }
  }
  headers.set("Content-Encoding", "gzip");
  headers.set("Content-Length", String(gz.byteLength));
  return new Response(new Uint8Array(gz), { status, headers });
}
