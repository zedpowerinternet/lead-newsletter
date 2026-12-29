const crypto = require('crypto');
const { connect } = require('@tursodatabase/serverless');

const url = process.env.TURSO_DATABASE_URL;
if (!url) throw new Error('TURSO_DATABASE_URL is not set');

const db = connect({
  url,
  authToken: process.env.TURSO_AUTH_TOKEN
});

async function initDb() {
  await db.batch([
    `CREATE TABLE IF NOT EXISTS lead_magnets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT,
      subtitle TEXT,
      description TEXT,
      guide_content TEXT,
      cta_text TEXT DEFAULT 'Download Free Guide',
      image_url TEXT,
      downloads INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      created_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS subscribers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT,
      email TEXT UNIQUE,
      phone TEXT,
      source TEXT DEFAULT 'website',
      magnet_id INTEGER,
      created_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS newsletters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subject TEXT,
      preview_text TEXT,
      body TEXT,
      status TEXT DEFAULT 'published',
      created_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE,
      password_hash TEXT
    )`
  ]);

  const adminEmail = 'zedpowerinternet@gmail.com';
  const existing = await (await db.prepare('SELECT id FROM admins WHERE email = ?')).get([adminEmail]);
  if (!existing) {
    const hash = crypto.scryptSync('admin123', 'salt', 64).toString('hex');
    await (await db.prepare('INSERT INTO admins (email, password_hash) VALUES (?, ?)')).run([adminEmail, hash]);
    console.log('[seed] admin created (admin123)');
  }

  const mCount = await (await db.prepare('SELECT COUNT(*) as c FROM lead_magnets')).get();
  if (mCount.c === 0) {
    const ins = await db.prepare(`
      INSERT INTO lead_magnets (title, subtitle, description, guide_content, cta_text, image_url, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    await ins.run([
      'Free Guide: How to Buy a Used Car in Uganda Without Losing Money',
      '5-Point Checklist for URA Duty, CIF vs Duty Paid & Inspection',
      'Enter your email and WhatsApp number to get our free 5-point checklist before buying any used car in Kampala or importing from Japan.',
      '1. Confirm if the price is Duty Paid or CIF before paying any deposit.\n2. Check URA import duty estimate based on engine size and year.\n3. Verify the Stock ID and auction sheet (for direct imports).\n4. Inspect mileage, service history, and engine condition with a mechanic.\n5. Confirm payment via official Mobile Money (+256769634226) or bank account only.\n6. Keep your receipt and WhatsApp confirmation for pickup/clearing.',
      'Download Free Checklist',
      'https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?w=800',
      new Date().toISOString()
    ]);
    console.log('[seed] lead magnet inserted');
  }

  const nCount = await (await db.prepare('SELECT COUNT(*) as c FROM newsletters')).get();
  if (nCount.c === 0) {
    const ins = await db.prepare('INSERT INTO newsletters (subject, preview_text, body, status, created_at) VALUES (?, ?, ?, ?, ?)');
    await ins.run([
      'Welcome to Our Uganda Car & Business Insights Newsletter',
      'New stock alerts, URA duty tips, and money-saving checklists',
      'Thank you for subscribing! Every week we share practical tips on buying used cars in Uganda, understanding URA duty, and avoiding broker traps. Reply on WhatsApp (+256769634226) if you need help choosing a vehicle.',
      'published',
      new Date().toISOString()
    ]);
    await ins.run([
      'Duty Paid vs CIF: What Every Ugandan Buyer Must Know',
      'Avoid surprise URA charges at the port or bond',
      'Always ask the dealer: "Is this price Duty Paid or CIF?" Duty Paid means URA taxes are cleared and you can drive immediately. CIF means you pay Cost, Insurance, Freight to Mombasa and still clear URA duty before registration.',
      'published',
      new Date().toISOString()
    ]);
    console.log('[seed] newsletters inserted');
  }
}

module.exports = { db, initDb };
