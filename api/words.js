import { put, list } from '@vercel/blob';

export default async function handler(req, res) {
  try {
    // 1. Récupérer tous les mots envoyés (pour le nuage projeté en direct)
    if (req.method === 'GET') {
      const { blobs } = await list({ prefix: 'mots-tsaf/' });
      const entries = await Promise.all(
        blobs.map(async (b) => {
          const r = await fetch(b.url);
          return r.json();
        })
      );
      entries.sort((a, b) => b.createdAt - a.createdAt);
      return res.status(200).json({ entries });
    }

    // 2. Enregistrer un ou plusieurs mots envoyés par un participant
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      const rawWords = Array.isArray(body.words) ? body.words : [body.word || ''];
      const words = rawWords
        .map((w) => String(w || '').trim().replace(/\s+/g, ' ').slice(0, 42))
        .filter(Boolean)
        .slice(0, 5);

      if (!words.length) {
        return res.status(400).json({ error: 'Aucun mot fourni' });
      }

      const entry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        words,
        createdAt: Date.now(),
      };

      await put(`mots-tsaf/${entry.id}.json`, JSON.stringify(entry), {
        access: 'public',
        contentType: 'application/json',
        addRandomSuffix: false,
      });

      return res.status(201).json({ ok: true, entry });
    }

    return res.status(405).json({ error: 'Méthode non autorisée' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
