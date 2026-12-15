import { put, list, del } from '@vercel/blob';

function normalizeKey(word) {
  return String(word || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim();
}

export default async function handler(req, res) {
  // Désactiver le cache navigateur/CDN pour toujours avoir l'état exact
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');

  try {
    // 1. Récupérer tous les mots envoyés (pour le nuage projeté en direct)
    if (req.method === 'GET') {
      const { blobs } = await list({ prefix: 'mots-tsaf/' });
      const entries = await Promise.all(
        blobs.map(async (b) => {
          const r = await fetch(`${b.url}?t=${Date.now()}`);
          return r.json();
        })
      );
      entries.sort((a, b) => b.createdAt - a.createdAt);
      return res.status(200).json({ entries });
    }

    // 2. Enregistrer un ou plusieurs mots envoyés par un participant
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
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

    // 3. Supprimer un mot spécifique ou tout le nuage (paramètres lus dans l'URL)
    if (req.method === 'DELETE') {
      const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const clearAll = urlObj.searchParams.get('all') === '1';
      const targetKey = urlObj.searchParams.get('wordKey') || '';

      const { blobs } = await list({ prefix: 'mots-tsaf/' });
      if (!blobs.length) {
        return res.status(200).json({ ok: true });
      }

      if (clearAll) {
        await del(blobs.map((b) => b.url));
        return res.status(200).json({ ok: true });
      }

      if (!targetKey) {
        return res.status(400).json({ error: 'Paramètre wordKey manquant' });
      }

      await Promise.all(
        blobs.map(async (b) => {
          const r = await fetch(`${b.url}?t=${Date.now()}`);
          const entry = await r.json();
          const original = entry.words || [];
          const filtered = original.filter((w) => {
            const k = normalizeKey(w) || String(w).toLowerCase().trim();
            return k !== targetKey;
          });

          if (filtered.length === original.length) return;

          if (filtered.length === 0) {
            await del(b.url);
          } else {
            entry.words = filtered;
            await put(b.pathname, JSON.stringify(entry), {
              access: 'public',
              contentType: 'application/json',
              addRandomSuffix: false,
              allowOverwrite: true,
            });
          }
        })
      );

      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Méthode non autorisée' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
