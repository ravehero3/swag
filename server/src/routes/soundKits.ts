import { Router, Request, Response } from "express";
import { pool } from "../db.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { generateDownloadUrl, STORAGE_BUCKETS, deleteStorageFile } from "../lib/storage.js";
import { computeWaveformFromUrl } from "../lib/waveform.js";
import { stripKitArtworkCacheVersion, withClientKitArtworkUrls } from "../lib/kitArtworkUrl.js";

const router = Router();

async function triggerKitWaveformComputation(kitId: number, previewUrl: string) {
  try {
    const existing = await pool.query("SELECT waveform_data FROM sound_kits WHERE id = $1", [kitId]);
    if (existing.rows[0]?.waveform_data) return;
    const data = await computeWaveformFromUrl(previewUrl);
    if (data) {
      await pool.query("UPDATE sound_kits SET waveform_data = $1 WHERE id = $2", [JSON.stringify(data), kitId]);
      console.log(`Waveform computed for sound kit ${kitId}`);
    }
  } catch (e) {
    console.error(`Waveform computation failed for sound kit ${kitId}:`, e);
  }
}

function normalizePreviewUrls(previewUrl?: string, previewUrls?: string[]) {
  const urls = [
    ...(Array.isArray(previewUrls) ? previewUrls : []),
    previewUrl,
  ]
    .filter((url): url is string => typeof url === "string")
    .map((url) => url.trim())
    .filter(Boolean);
  return Array.from(new Set(urls));
}

router.get("/", async (_req: Request, res: Response) => {
  try {
    const result = await pool.query(
      "SELECT id, title, description, type, price, is_free, number_of_sounds, tags, COALESCE(NULLIF(preview_url, ''), preview_urls[1]) AS preview_url, preview_urls, file_url, artwork_url, legal_info, author_info, is_published, order_index, waveform_data, created_at FROM sound_kits WHERE is_published = true ORDER BY order_index ASC, created_at DESC"
    );
    res.set("Cache-Control", "no-store, no-cache, must-revalidate");
    res.json(result.rows.map(withClientKitArtworkUrls));
  } catch (error) {
    console.error("Error fetching sound kits:", error);
    res.status(500).json({ error: "Chyba při načítání zvukových kitů" });
  }
});

router.get("/all", requireAdmin, async (_req: Request, res: Response) => {
  try {
    const result = await pool.query("SELECT *, COALESCE(NULLIF(preview_url, ''), preview_urls[1]) AS preview_url FROM sound_kits ORDER BY order_index ASC, created_at DESC");
    res.json(result.rows.map(withClientKitArtworkUrls));
  } catch (error) {
    res.status(500).json({ error: "Chyba při načítání zvukových kitů" });
  }
});

router.patch("/reorder", requireAdmin, async (req: Request, res: Response) => {
  try {
    const { swaps } = req.body as { swaps: { id: number; orderIndex: number }[] };
    if (!Array.isArray(swaps) || swaps.length === 0) {
      return res.status(400).json({ error: "Neplatná data pro přeřazení" });
    }
    for (const swap of swaps) {
      await pool.query("UPDATE sound_kits SET order_index = $1 WHERE id = $2", [swap.orderIndex, swap.id]);
    }
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: "Chyba při změně pořadí kitů" });
  }
});

router.get("/:id", async (req: Request, res: Response) => {
  try {
    const result = await pool.query("SELECT *, COALESCE(NULLIF(preview_url, ''), preview_urls[1]) AS preview_url FROM sound_kits WHERE id = $1", [req.params.id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Kit nenalezen" });
    }
    res.json(withClientKitArtworkUrls(result.rows[0]));
  } catch (error) {
    res.status(500).json({ error: "Chyba při načítání kitu" });
  }
});

router.post("/", requireAdmin, async (req: Request, res: Response) => {
  try {
    const { 
      title, description, type, price, isFree, numberOfSounds, 
      tags, previewUrl, previewUrls, previewLabels, fileUrl, artworkUrl, extraArtworkUrls, legalInfo, authorInfo, isPublished 
    } = req.body;
    const normalizedPreviewUrls = normalizePreviewUrls(previewUrl, previewUrls);
    const storedArtworkUrl = stripKitArtworkCacheVersion(artworkUrl);
    const storedExtraArtworkUrls = Array.isArray(extraArtworkUrls)
      ? extraArtworkUrls.map((u: unknown) => (typeof u === "string" ? stripKitArtworkCacheVersion(u) : u))
      : [];
    
    const result = await pool.query(
      `INSERT INTO sound_kits (title, description, type, price, is_free, number_of_sounds, 
       tags, preview_url, preview_urls, preview_labels, file_url, artwork_url, extra_artwork_urls, legal_info, author_info, is_published)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16) RETURNING *`,
      [title, description, type, price || 0, isFree || false, numberOfSounds || 0, 
       tags || [], normalizedPreviewUrls[0] || null, normalizedPreviewUrls, previewLabels || [],
       fileUrl, storedArtworkUrl, storedExtraArtworkUrls, legalInfo, authorInfo, isPublished || false]
    );
    const kit = result.rows[0];
    res.json(withClientKitArtworkUrls(kit));
    if (kit.id && normalizedPreviewUrls[0]) {
      triggerKitWaveformComputation(kit.id, normalizedPreviewUrls[0]).catch(() => {});
    }
  } catch (error) {
    console.error("Error creating sound kit:", error);
    res.status(500).json({ error: "Chyba při vytváření kitu" });
  }
});

router.put("/:id", requireAdmin, async (req: Request, res: Response) => {
  try {
    const { 
      title, description, type, price, isFree, numberOfSounds, 
      tags, previewUrl, previewUrls, previewLabels, fileUrl, artworkUrl, extraArtworkUrls, legalInfo, authorInfo, isPublished 
    } = req.body;
    const normalizedPreviewUrls = normalizePreviewUrls(previewUrl, previewUrls);
    const storedArtworkUrl = stripKitArtworkCacheVersion(artworkUrl);
    const storedExtraArtworkUrls = Array.isArray(extraArtworkUrls)
      ? extraArtworkUrls.map((u: unknown) => (typeof u === "string" ? stripKitArtworkCacheVersion(u) : u))
      : [];
    
    const result = await pool.query(
      `UPDATE sound_kits SET title = $1, description = $2, type = $3, price = $4, 
       is_free = $5, number_of_sounds = $6, tags = $7, preview_url = $8, preview_urls = $9,
       preview_labels = $10, file_url = $11, artwork_url = $12, extra_artwork_urls = $13, legal_info = $14, author_info = $15, is_published = $16,
       waveform_data = CASE WHEN $18::varchar IS DISTINCT FROM preview_url THEN NULL ELSE waveform_data END
       WHERE id = $17 RETURNING *`,
      [title, description, type, price, isFree, numberOfSounds, tags, 
       normalizedPreviewUrls[0] || null, normalizedPreviewUrls, previewLabels || [],
       fileUrl, storedArtworkUrl, storedExtraArtworkUrls, legalInfo, authorInfo, isPublished, req.params.id, normalizedPreviewUrls[0] || null]
    );
    const kit = result.rows[0];
    res.json(withClientKitArtworkUrls(kit));
    if (kit?.id && normalizedPreviewUrls[0]) {
      triggerKitWaveformComputation(kit.id, normalizedPreviewUrls[0]).catch(() => {});
    }
  } catch (error) {
    console.error("Error updating sound kit:", error);
    res.status(500).json({ error: "Chyba při aktualizaci kitu" });
  }
});

// Save waveform data computed by the client
router.post("/:id/waveform", requireAdmin, async (req: Request, res: Response) => {
  try {
    const { data } = req.body;
    if (!Array.isArray(data) || data.length === 0) {
      return res.status(400).json({ error: "Invalid waveform data" });
    }
    await pool.query("UPDATE sound_kits SET waveform_data = $1 WHERE id = $2", [JSON.stringify(data), req.params.id]);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: "Chyba při ukládání waveform dat" });
  }
});

// Recompute on demand (admin button)
router.post("/:id/recompute-waveform", requireAdmin, async (req: Request, res: Response) => {
  try {
    const kitId = parseInt(req.params.id, 10);
    if (isNaN(kitId)) return res.status(400).json({ error: "Invalid kit id" });
    const kitRes = await pool.query("SELECT preview_url, preview_urls FROM sound_kits WHERE id = $1", [kitId]);
    if (kitRes.rows.length === 0) return res.status(404).json({ error: "Kit not found" });
    const { preview_url, preview_urls } = kitRes.rows[0];
    const url: string | undefined = preview_url || (Array.isArray(preview_urls) ? preview_urls[0] : undefined);
    if (!url) return res.status(400).json({ error: "Kit has no preview URL" });
    await pool.query("UPDATE sound_kits SET waveform_data = NULL WHERE id = $1", [kitId]);
    const data = await computeWaveformFromUrl(url);
    if (data && data.length > 0) {
      await pool.query("UPDATE sound_kits SET waveform_data = $1 WHERE id = $2", [JSON.stringify(data), kitId]);
      res.json({ success: true, status: "done", bars: data.length });
    } else {
      res.status(500).json({ error: "Waveform computation failed — ffmpeg returned no data. Check that the preview URL is reachable." });
    }
  } catch (error) {
    console.error("Recompute kit waveform error:", error);
    res.status(500).json({ error: "Chyba při přepočtu waveformu" });
  }
});

router.delete("/:id", requireAdmin, async (req: Request, res: Response) => {
  try {
    const fetch = await pool.query("SELECT artwork_url, preview_url, preview_urls, extra_artwork_urls FROM sound_kits WHERE id = $1", [req.params.id]);
    if (fetch.rows.length > 0) {
      const { artwork_url, preview_url, preview_urls, extra_artwork_urls } = fetch.rows[0];
      const allUrls: string[] = [
        artwork_url,
        preview_url,
        ...(Array.isArray(preview_urls) ? preview_urls : []),
        ...(Array.isArray(extra_artwork_urls) ? extra_artwork_urls : []),
      ].filter(Boolean);
      await Promise.all(allUrls.map(deleteStorageFile));
    }
    await pool.query("DELETE FROM sound_kits WHERE id = $1", [req.params.id]);
    res.json({ message: "Kit smazán" });
  } catch (error) {
    res.status(500).json({ error: "Chyba při mazání kitu" });
  }
});

router.post("/bulk-delete", requireAdmin, async (req: Request, res: Response) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: "Musíte vybrat alespoň jeden kit" });
    }
    const rows = await pool.query("SELECT artwork_url, preview_url, preview_urls, extra_artwork_urls FROM sound_kits WHERE id = ANY($1)", [ids]);
    const allUrls: string[] = rows.rows.flatMap((r: any) => [
      r.artwork_url,
      r.preview_url,
      ...(Array.isArray(r.preview_urls) ? r.preview_urls : []),
      ...(Array.isArray(r.extra_artwork_urls) ? r.extra_artwork_urls : []),
    ]).filter(Boolean);
    await Promise.all(allUrls.map(deleteStorageFile));
    await pool.query("DELETE FROM sound_kits WHERE id = ANY($1)", [ids]);
    res.json({ message: `${ids.length} kitů smazáno` });
  } catch (error) {
    res.status(500).json({ error: "Chyba při mazání kitů" });
  }
});

router.get("/:id/download", requireAuth, async (req: Request, res: Response) => {
  try {
    const kitId = req.params.id;
    const userId = req.session.userId;
    const isAdmin = req.session.isAdmin;

    // Only admins or users with a completed purchase can download the asset.
    if (!isAdmin) {
      const purchaseCheck = await pool.query(
        `SELECT 1
         FROM orders o
         WHERE o.user_id = $1
           AND o.status = 'completed'
           AND EXISTS (
             SELECT 1
             FROM jsonb_array_elements(o.items) AS item
             WHERE item->>'productType' = 'sound_kit'
               AND item->>'productId' = $2
           )
         LIMIT 1`,
        [userId, kitId]
      );

      if (purchaseCheck.rows.length === 0) {
        return res.status(403).json({ error: "Produkt nebyl zakoupen nebo objednávka není dokončena" });
      }
    }

    const result = await pool.query("SELECT file_url FROM sound_kits WHERE id = $1", [kitId]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Sound kit nenalezen" });
    }
    const fileUrl: string = result.rows[0].file_url;
    if (!fileUrl) {
      return res.status(404).json({ error: "Soubor není dostupný" });
    }
    // If it's already a full URL (Google Drive, etc.) return it directly
    if (fileUrl.startsWith("https://") || fileUrl.startsWith("http://")) {
      return res.json({ downloadUrl: fileUrl });
    }
    // Locally stored kit file (saved in public/uploads/kits/)
    if (fileUrl.startsWith("/uploads/")) {
      const { getAppBaseUrl } = await import("../lib/appUrl.js");
      return res.json({ downloadUrl: `${getAppBaseUrl()}${fileUrl}` });
    }
    // Otherwise it's a B2 object key — generate a signed download URL
    const url = await generateDownloadUrl(STORAGE_BUCKETS.ZIPS, fileUrl);
    res.json({ downloadUrl: url });
  } catch (error) {
    res.status(500).json({ error: "Chyba při generování odkazu ke stažení" });
  }
});

export default router;
