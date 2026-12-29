const express = require('express');
const path = require('path');
const crypto = require('crypto');
const { db, initDb } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const WHATSAPP_NUMBER = '256769634226';

app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "Content-Type, X-Admin-Email, X-Admin-Password");
  res.header("Access-Control-Allow-Methods", "GET, POST, DELETE, PATCH, OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(200);
  next();
});
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function hashPassword(pw) {
  return crypto.scryptSync(pw, 'salt', 64).toString('hex');
}

async function requireAdmin(req, res, next) {
  const email = req.headers['x-admin-email'];
  const pw = req.headers['x-admin-password'];
  if (!email || !pw) return res.status(401).json({ error: 'Admin credentials required' });
  try {
    const admin = await (await db.prepare('SELECT * FROM admins WHERE email = ?')).get([email]);
    if (!admin || admin.password_hash !== hashPassword(pw)) {
      return res.status(403).json({ error: 'Invalid admin credentials' });
    }
    next();
  } catch (e) { res.status(500).json({ error: e.message }); }
}

app.get('/api/health', async (req, res) => {
  try {
    const s = await (await db.prepare('SELECT COUNT(*) as c FROM subscribers')).get();
    const m = await (await db.prepare('SELECT COUNT(*) as c FROM lead_magnets')).get();
    const n = await (await db.prepare('SELECT COUNT(*) as c FROM newsletters')).get();
    res.json({ status: 'ok', subscribers: s.c, magnets: m.c, newsletters: n.c });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/magnets', async (req, res) => {
  try {
    const rows = await (await db.prepare('SELECT * FROM lead_magnets WHERE is_active = 1 ORDER BY id DESC')).all();
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/magnets/:id', async (req, res) => {
  try {
    const m = await (await db.prepare('SELECT * FROM lead_magnets WHERE id = ?')).get([req.params.id]);
    if (!m) return res.status(404).json({ error: 'Magnet not found' });
    res.json(m);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/subscribe', async (req, res) => {
  const { name, email, phone, source, magnet_id } = req.body;
  if (!email) return res.status(400).json({ error: 'Email is required' });
  try {
    const ins = await db.prepare(`
      INSERT INTO subscribers (name, email, phone, source, magnet_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    await ins.run([name || '', email, phone || '', source || 'website', magnet_id || null, new Date().toISOString()]);
    if (magnet_id) {
      await (await db.prepare('UPDATE lead_magnets SET downloads = COALESCE(downloads,0) + 1 WHERE id = ?')).run([magnet_id]);
    }
    res.json({ ok: true, whatsapp_url: `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent('Hello, I just subscribed with ' + email)}` });
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      return res.json({ ok: true, message: 'Already subscribed' });
    }
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/newsletters', async (req, res) => {
  try {
    const rows = await (await db.prepare("SELECT * FROM newsletters WHERE status = 'published' ORDER BY id DESC")).all();
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// --- Admin ---
app.get('/api/admin/subscribers', requireAdmin, async (req, res) => {
  try {
    const rows = await (await db.prepare('SELECT * FROM subscribers ORDER BY id DESC')).all();
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/admin/subscribers.csv', requireAdmin, async (req, res) => {
  try {
    const rows = await (await db.prepare('SELECT * FROM subscribers ORDER BY id DESC')).all();
    const header = 'id,name,email,phone,source,magnet_id,created_at\n';
    const body = rows.map(r => `${r.id},"${(r.name||'').replace(/"/g,'""')}","${r.email}","${(r.phone||'')}","${r.source||''}",${r.magnet_id||''},"${r.created_at}"`).join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="subscribers.csv"');
    res.send(header + body);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/magnets', requireAdmin, async (req, res) => {
  const { title, subtitle, description, guide_content, cta_text, image_url } = req.body;
  try {
    const ins = await db.prepare(`
      INSERT INTO lead_magnets (title, subtitle, description, guide_content, cta_text, image_url, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    `);
    const info = await ins.run([title, subtitle || '', description || '', guide_content || '', cta_text || 'Download Free Guide', image_url || '', new Date().toISOString()]);
    res.json({ ok: true, id: info.lastInsertRowid || info.lastRowid });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/admin/magnets/:id', requireAdmin, async (req, res) => {
  try {
    await (await db.prepare('DELETE FROM lead_magnets WHERE id = ?')).run([req.params.id]);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/newsletters', requireAdmin, async (req, res) => {
  const { subject, preview_text, body } = req.body;
  try {
    const ins = await db.prepare(`
      INSERT INTO newsletters (subject, preview_text, body, status, created_at)
      VALUES (?, ?, ?, 'published', ?)
    `);
    const info = await ins.run([subject, preview_text || '', body || '', new Date().toISOString()]);
    res.json({ ok: true, id: info.lastInsertRowid || info.lastRowid });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/admin/newsletters/:id', requireAdmin, async (req, res) => {
  try {
    await (await db.prepare('DELETE FROM newsletters WHERE id = ?')).run([req.params.id]);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

initDb().then(() => {
  app.listen(PORT, () => console.log(`Lead & Newsletter server running at http://localhost:${PORT}`));
}).catch(err => {
  console.error('DB init failed:', err);
  process.exit(1);
});
