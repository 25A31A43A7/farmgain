import { Router } from 'express';
import { optionalAuth } from '../middleware/auth.js';
import { aiChatSchema } from '../validators/schemas.js';
import { askKisanMitra } from '../services/aiService.js';
const router = Router();
router.post('/chat', optionalAuth, async (req, res) => {
    try {
        const parsed = aiChatSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid chat input' });
            return;
        }
        const result = await askKisanMitra({
            message: parsed.data.message,
            language: parsed.data.language,
            user: req.user ?? null,
            lat: parsed.data.latitude,
            lng: parsed.data.longitude,
        });
        res.json(result);
    }
    catch (err) {
        console.error('[KisanMitraChat]', err);
        res.status(500).json({ error: 'Kisan Mitra could not process your question right now.' });
    }
});
export default router;
