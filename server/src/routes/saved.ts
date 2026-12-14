import { Router } from "express";
import { pool } from "../db.js";
import { notifyLike } from "../lib/notificationHelpers.js";
import { withClientKitArtworkUrls } from "../lib/kitArtworkUrl.js";

const router = Router();

router.get("/", async (req, res) => {
  if (!req.session.userId) {
    return res.status(401).json({ error: "Not authenticated" });
  }

  try {
    const result = await pool.query(
      `SELECT si.*,
        CASE
          WHEN si.item_type = 'beat' THEN row_to_json(b.*)
          WHEN si.item_type = 'sound_kit' THEN row_to_json(sk.*)
        END as item_data
       FROM saved_items si
       LEFT JOIN beats b ON si.item_type = 'beat' AND b.id = si.item_id
       LEFT JOIN sound_kits sk ON si.item_type = 'sound_kit' AND sk.id = si.item_id
       WHERE si.user_id = $1
       ORDER BY si.created_at DESC`,
      [req.session.userId]
    );
    res.json(
      result.rows.map((row: any) => ({
        ...row,
        item_data: row.item_data ? withClientKitArtworkUrls(row.item_data) : row.item_data,
      }))
    );
  } catch (error) {
    console.error("Error fetching saved items:", error);
    res.status(500).json({ error: "Failed to fetch saved items" });
  }
});

router.post("/", async (req, res) => {
  if (!req.session.userId) {
    return res.status(401).json({ error: "Not authenticated" });
  }

  const { itemId, itemType } = req.body;

  if (!itemId || !itemType) {
    return res.status(400).json({ error: "Missing itemId or itemType" });
  }

  try {
    const checkResult = await pool.query(
      `SELECT id FROM saved_items WHERE user_id = $1 AND item_id = $2 AND item_type = $3`,
      [req.session.userId, itemId, itemType]
    );
    
    const isNewSave = checkResult.rows.length === 0;

    await pool.query(
      `INSERT INTO saved_items (user_id, item_id, item_type) 
       VALUES ($1, $2, $3) 
       ON CONFLICT (user_id, item_id, item_type) DO NOTHING`,
      [req.session.userId, itemId, itemType]
    );

    // Notify admin if it's a new like and it's a beat
    if (isNewSave && itemType === "beat") {
      try {
        const userRes = await pool.query("SELECT email FROM users WHERE id = $1", [req.session.userId]);
        const beatRes = await pool.query("SELECT title FROM beats WHERE id = $1", [itemId]);
        const userEmail = userRes.rows[0]?.email || "uživatel";
        const beatTitle = beatRes.rows[0]?.title || "beat";
        await notifyLike(beatTitle, itemId, userEmail);
      } catch (notifyErr) {
        console.error("Error creating like notification:", notifyErr);
      }
    }

    res.json({ success: true });
  } catch (error) {
    console.error("Error saving item:", error);
    res.status(500).json({ error: "Failed to save item" });
  }
});

router.delete("/:itemType/:itemId", async (req, res) => {
  if (!req.session.userId) {
    return res.status(401).json({ error: "Not authenticated" });
  }

  const { itemId, itemType } = req.params;

  try {
    await pool.query(
      `DELETE FROM saved_items WHERE user_id = $1 AND item_id = $2 AND item_type = $3`,
      [req.session.userId, itemId, itemType]
    );
    res.json({ success: true });
  } catch (error) {
    console.error("Error removing saved item:", error);
    res.status(500).json({ error: "Failed to remove saved item" });
  }
});

router.get("/check/:itemType/:itemId", async (req, res) => {
  if (!req.session.userId) {
    return res.json({ saved: false });
  }

  const { itemId, itemType } = req.params;

  try {
    const result = await pool.query(
      `SELECT id FROM saved_items WHERE user_id = $1 AND item_id = $2 AND item_type = $3`,
      [req.session.userId, itemId, itemType]
    );
    res.json({ saved: result.rows.length > 0 });
  } catch (error) {
    res.json({ saved: false });
  }
});

export default router;
