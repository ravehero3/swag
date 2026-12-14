export const KIT_ARTWORK_CACHE_VERSION = "2";

const KIT_ARTWORK_PATH_PREFIX = "/kit-artworks/";
const KIT_ARTWORK_ORIGIN_PREFIXES = [
  "https://voodoo808.com/kit-artworks/",
  "https://www.voodoo808.com/kit-artworks/",
];

function isKitArtworkUrl(url: string): boolean {
  if (url.startsWith(KIT_ARTWORK_PATH_PREFIX)) return true;
  return KIT_ARTWORK_ORIGIN_PREFIXES.some((prefix) => url.startsWith(prefix));
}

/**
 * Adds a cache-busting query param to local /kit-artworks/ URLs so browsers
 * bypass stale CDN-poisoned responses cached on the bare path.
 */
export function toClientKitArtworkUrl(url: string | null | undefined): string {
  if (!url || typeof url !== "string") return "";
  if (!isKitArtworkUrl(url)) return url;

  const hashIdx = url.indexOf("#");
  const baseAndQuery = hashIdx >= 0 ? url.slice(0, hashIdx) : url;
  const hash = hashIdx >= 0 ? url.slice(hashIdx) : "";
  const queryIdx = baseAndQuery.indexOf("?");
  if (queryIdx < 0) {
    return `${baseAndQuery}?v=${KIT_ARTWORK_CACHE_VERSION}${hash}`;
  }

  const params = new URLSearchParams(baseAndQuery.slice(queryIdx + 1));
  if (params.has("v")) return url;
  params.set("v", KIT_ARTWORK_CACHE_VERSION);
  return `${baseAndQuery.slice(0, queryIdx)}?${params.toString()}${hash}`;
}

/**
 * Removes the synthetic cache-busting `v` query param before saving to Postgres
 * so stored /kit-artworks/ paths remain canonical.
 */
export function stripKitArtworkCacheVersion(url: string | null | undefined): string | null | undefined {
  if (url == null || typeof url !== "string") return url;
  if (!isKitArtworkUrl(url)) return url;

  const hashIdx = url.indexOf("#");
  const baseAndQuery = hashIdx >= 0 ? url.slice(0, hashIdx) : url;
  const hash = hashIdx >= 0 ? url.slice(hashIdx) : "";
  const queryIdx = baseAndQuery.indexOf("?");
  if (queryIdx < 0) return url;

  const params = new URLSearchParams(baseAndQuery.slice(queryIdx + 1));
  params.delete("v");
  const remaining = params.toString();
  const base = baseAndQuery.slice(0, queryIdx);
  return `${base}${remaining ? `?${remaining}` : ""}${hash}`;
}

/**
 * Returns a copy of a beat or sound kit row with normalized artwork URLs for client delivery.
 */
export function withClientKitArtworkUrls<T extends Record<string, any>>(row: T): T {
  if (!row || typeof row !== "object") return row;
  const next: Record<string, any> = { ...row };
  if ("artwork_url" in next && typeof next.artwork_url === "string") {
    next.artwork_url = toClientKitArtworkUrl(next.artwork_url);
  }
  if ("extra_artwork_urls" in next && Array.isArray(next.extra_artwork_urls)) {
    next.extra_artwork_urls = next.extra_artwork_urls.map((u: unknown) =>
      typeof u === "string" ? toClientKitArtworkUrl(u) : u
    );
  }
  return next as T;
}
