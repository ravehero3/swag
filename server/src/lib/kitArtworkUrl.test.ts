import test from "node:test";
import assert from "node:assert/strict";
import {
  toClientKitArtworkUrl,
  stripKitArtworkCacheVersion,
  withClientKitArtworkUrls,
} from "./kitArtworkUrl.js";

test("toClientKitArtworkUrl versions local kit-artworks URLs idempotently", () => {
  assert.equal(
    toClientKitArtworkUrl("/kit-artworks/zenology.webp"),
    "/kit-artworks/zenology.webp?v=2"
  );
  assert.equal(
    toClientKitArtworkUrl("/kit-artworks/zenology.webp?v=2"),
    "/kit-artworks/zenology.webp?v=2"
  );
  assert.equal(
    toClientKitArtworkUrl("https://www.voodoo808.com/kit-artworks/a.webp"),
    "https://www.voodoo808.com/kit-artworks/a.webp?v=2"
  );
  // External R2 or /uploads assets are left untouched
  assert.equal(
    toClientKitArtworkUrl("https://pub-123.r2.dev/a.png"),
    "https://pub-123.r2.dev/a.png"
  );
  assert.equal(
    toClientKitArtworkUrl("/uploads/artwork/metallic-logo.png"),
    "/uploads/artwork/metallic-logo.png"
  );
});

test("stripKitArtworkCacheVersion cleans synthetic query param for DB writes", () => {
  assert.equal(
    stripKitArtworkCacheVersion("/kit-artworks/zenology.webp?v=2"),
    "/kit-artworks/zenology.webp"
  );
  assert.equal(
    stripKitArtworkCacheVersion("/kit-artworks/zenology.webp?foo=1&v=2"),
    "/kit-artworks/zenology.webp?foo=1"
  );
  assert.equal(stripKitArtworkCacheVersion(null), null);
});

test("withClientKitArtworkUrls updates artwork_url and extra_artwork_urls", () => {
  const row = withClientKitArtworkUrls({
    id: 1,
    artwork_url: "/kit-artworks/cover.webp",
    extra_artwork_urls: ["/kit-artworks/extra.webp", "https://r2.dev/x.png"],
  });
  assert.equal(row.artwork_url, "/kit-artworks/cover.webp?v=2");
  assert.deepEqual(row.extra_artwork_urls, [
    "/kit-artworks/extra.webp?v=2",
    "https://r2.dev/x.png",
  ]);
});
