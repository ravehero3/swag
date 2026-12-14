const KIT_ARTWORK_CACHE_VERSION = "2";

export function normalizeArtworkUrl(url: string | null | undefined): string {
  if (!url || typeof url !== "string") return "";
  const isKitPath =
    url.startsWith("/kit-artworks/") ||
    url.startsWith("https://voodoo808.com/kit-artworks/") ||
    url.startsWith("https://www.voodoo808.com/kit-artworks/");
  if (!isKitPath) return url;
  if (url.includes("?v=") || url.includes("&v=")) return url;
  return `${url}${url.includes("?") ? "&" : "?"}v=${KIT_ARTWORK_CACHE_VERSION}`;
}
