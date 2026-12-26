require('dotenv').config();

const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const { rateLimit } = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Database = require('better-sqlite3');
const multer = require('multer');
const fs = require('fs');
const Stripe = (() => {
  try { return require('stripe'); } catch { return null; }
})();

const app = express();
const PORT = Number(process.env.PORT) || 3001;
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET === 'replace-with-a-long-random-secret') {
  console.error('Set JWT_SECRET in .env before starting the server.');
  process.exit(1);
}

const db = new Database(path.join(__dirname, 'store.db'));
// Use DELETE journal mode so every committed change is written directly into store.db
// (no separate -wal file that can lag behind or be missed by external DB viewers).
db.pragma('journal_mode = DELETE');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    price_cents INTEGER NOT NULL,
    stock INTEGER NOT NULL DEFAULT 0,
    image TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS cart_items (
    user_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    quantity INTEGER NOT NULL CHECK(quantity > 0),
    PRIMARY KEY (user_id, product_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    order_number TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL,
    total_cents INTEGER NOT NULL,
    shipping_json TEXT NOT NULL,
    payment_reference TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );
  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    product_id INTEGER,
    name TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    unit_price_cents INTEGER NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
  );
`);

const orderColumns = db.prepare('PRAGMA table_info(orders)').all();
if (!orderColumns.some(column => column.name === 'delivery_status')) {
  db.exec("ALTER TABLE orders ADD COLUMN delivery_status TEXT NOT NULL DEFAULT 'Pending'");
  db.exec("UPDATE orders SET delivery_status='Pending' WHERE delivery_status IS NULL");
}
if (!orderColumns.some(column => column.name === 'payment_status')) {
  db.exec("ALTER TABLE orders ADD COLUMN payment_status TEXT");
  db.exec("UPDATE orders SET payment_status=CASE WHEN status='paid' THEN 'Paid' ELSE 'Pending' END WHERE payment_status IS NULL");
}

db.exec(`
  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    profile_image TEXT NOT NULL DEFAULT '/assets/placeholder.svg',
    banner_image TEXT NOT NULL DEFAULT '/assets/placeholder.svg',
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1))
  );
`);

const categoryColumns = db.prepare('PRAGMA table_info(categories)').all();
if (!categoryColumns.some(column => column.name === 'profile_image')) {
  db.exec("ALTER TABLE categories ADD COLUMN profile_image TEXT NOT NULL DEFAULT '/assets/placeholder.svg'");
}

db.exec(`
  CREATE TABLE IF NOT EXISTS offers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    percentage INTEGER NOT NULL CHECK(percentage BETWEEN 1 AND 90),
    start_at TEXT NOT NULL,
    end_at TEXT NOT NULL,
    scope TEXT NOT NULL CHECK(scope IN ('products', 'categories')),
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
    show_in_top_bar INTEGER NOT NULL DEFAULT 0 CHECK(show_in_top_bar IN (0,1)),
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS offer_targets (
    offer_id INTEGER NOT NULL,
    target_type TEXT NOT NULL,
    target_id INTEGER NOT NULL,
    PRIMARY KEY (offer_id, target_type, target_id),
    FOREIGN KEY (offer_id) REFERENCES offers(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS banners (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    text TEXT NOT NULL DEFAULT '',
    image TEXT NOT NULL,
    link TEXT NOT NULL DEFAULT '',
    offer_id INTEGER,
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
    sort_order INTEGER NOT NULL DEFAULT 0,
    end_at TEXT,
    FOREIGN KEY (offer_id) REFERENCES offers(id) ON DELETE SET NULL
  );
  CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL,
    hidden INTEGER NOT NULL DEFAULT 0 CHECK(hidden IN (0,1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(product_id, user_id),
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS stock_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    product_name TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('sold_out', 'low_stock')),
    message TEXT NOT NULL,
    created_at TEXT NOT NULL,
    dismissed_at TEXT,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
  );
`);

const offerColumns = db.prepare('PRAGMA table_info(offers)').all();
if (!offerColumns.some(column => column.name === 'show_in_top_bar')) {
  db.exec('ALTER TABLE offers ADD COLUMN show_in_top_bar INTEGER NOT NULL DEFAULT 0');
}
const bannerColumns = db.prepare('PRAGMA table_info(banners)').all();
if (!bannerColumns.some(column => column.name === 'sort_order')) {
  db.exec('ALTER TABLE banners ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0');
}
const reviewColumns = db.prepare('PRAGMA table_info(reviews)').all();
if (!reviewColumns.some(column => column.name === 'hidden')) {
  db.exec('ALTER TABLE reviews ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0');
}

const productColumns = db.prepare('PRAGMA table_info(products)').all();
if (!productColumns.some(column => column.name === 'category_id')) {
  db.exec('ALTER TABLE products ADD COLUMN category_id INTEGER');
}
if (!productColumns.some(column => column.name === 'show_on_home')) {
  db.exec('ALTER TABLE products ADD COLUMN show_on_home INTEGER NOT NULL DEFAULT 0');
}
if (!productColumns.some(column => column.name === 'discount_percent')) {
  db.exec('ALTER TABLE products ADD COLUMN discount_percent INTEGER NOT NULL DEFAULT 0 CHECK(discount_percent BETWEEN 0 AND 90)');
}
if (!productColumns.some(column => column.name === 'hidden')) {
  db.exec('ALTER TABLE products ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0 CHECK(hidden IN (0, 1))');
}

const existingCategories = [
  ['Accessories', 'accessories', 'Everyday accessories for work, travel and style.', '/assets/categories/accessories-profile.svg', '/assets/categories/accessories-banner.svg'],
  ['Electronics', 'electronics', 'Useful electronics for modern everyday life.', '/assets/categories/electronics-profile.svg', '/assets/categories/electronics-banner.svg'],
  ['Fashion', 'fashion', 'Comfortable pieces for everyday wear.', '/assets/categories/fashion-profile.svg', '/assets/categories/fashion-banner.svg'],
  ['Home & Living', 'home-living', 'Products for comfortable living spaces.', '/assets/categories/home-living-profile.svg', '/assets/categories/home-living-banner.svg']
];
const upsertCategory = db.prepare(`
  INSERT INTO categories (name, slug, description, profile_image, banner_image, active)
  VALUES (?, ?, ?, ?, ?, 1)
  ON CONFLICT(slug) DO NOTHING
`);
// Give existing categories distinct default profile & banner images (one-time backfill for
// rows still using the generic placeholder). Never overwrites user-uploaded images.
const defaultCategoryImages = Object.fromEntries(existingCategories.map(c => [c[1], [c[3], c[4]]]));
db.transaction(() => {
  for (const [slug, [profile, banner]] of Object.entries(defaultCategoryImages)) {
    db.prepare("UPDATE categories SET profile_image = ? WHERE slug = ? AND profile_image = '/assets/placeholder.svg'").run(profile, slug);
    db.prepare("UPDATE categories SET banner_image = ? WHERE slug = ? AND banner_image = '/assets/placeholder.svg'").run(banner, slug);
  }
})();
// One-time legacy slug fix (does not recreate deleted categories or force active=1).
db.prepare("UPDATE categories SET name = 'Home & Living', slug = 'home-living' WHERE slug = 'home'").run();

const categoryRows = db.prepare('SELECT id, name, slug FROM categories').all();
for (const category of categoryRows) {
  const oldName = category.slug === 'home-living' ? 'Home' : category.name;
  db.prepare('UPDATE products SET category_id = ? WHERE category_id IS NULL AND category = ?')
    .run(category.id, oldName);
}
const userColumns = db.prepare('PRAGMA table_info(users)').all();
if (!userColumns.some(column => column.name === 'role')) {
  db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'");
}
if (!userColumns.some(column => column.name === 'token_version')) {
  db.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0');
}
if (!userColumns.some(column => column.name === 'blocked')) {
  db.exec('ALTER TABLE users ADD COLUMN blocked INTEGER NOT NULL DEFAULT 0 CHECK(blocked IN (0, 1))');
}

// Seed default categories and products ONLY ONCE on a brand-new database.
// Deletions and edits made later are never overwritten on restart.
const seededFlag = db.prepare("SELECT value FROM meta WHERE key = 'seeded'").get();
const hasExistingData = db.prepare(
  'SELECT (SELECT COUNT(*) FROM products) + (SELECT COUNT(*) FROM categories) + (SELECT COUNT(*) FROM users) AS n'
).get().n > 0;
// Existing database upgraded from an older version: mark as already seeded, never re-seed.
if (!seededFlag && hasExistingData) {
  db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('seeded', '1')").run();
}
if (!seededFlag && !hasExistingData) {
  const seedProducts = [
    ['Atlas Backpack', 'Durable everyday backpack with padded laptop compartment.', 'Accessories', 8900, 18, '/assets/placeholder.svg'],
    ['Studio Headphones', 'Comfortable over-ear headphones with balanced sound.', 'Electronics', 12900, 12, '/assets/placeholder.svg'],
    ['Drift Sneakers', 'Lightweight everyday sneakers with cushioned soles.', 'Fashion', 7400, 22, '/assets/placeholder.svg'],
    ['Arc Desk Lamp', 'Adjustable LED desk lamp for focused work.', 'Home', 5200, 15, '/assets/placeholder.svg'],
    ['Transit Watch', 'Minimal water-resistant watch with a clean dial.', 'Accessories', 9600, 9, '/assets/placeholder.svg'],
    ['Pocket Speaker', 'Portable Bluetooth speaker for rooms and travel.', 'Electronics', 6800, 14, '/assets/placeholder.svg'],
    ['Core Hoodie', 'Soft midweight hoodie with a relaxed fit.', 'Fashion', 6100, 20, '/assets/placeholder.svg'],
    ['Linen Throw', 'Textured woven throw for sofas and reading chairs.', 'Home', 4300, 16, '/assets/placeholder.svg'],
    ['Metro Sunglasses', 'Polarized sunglasses with lightweight frames.', 'Accessories', 4900, 11, '/assets/placeholder.svg'],
    ['Nova Keyboard', 'Compact mechanical keyboard for daily use.', 'Electronics', 7900, 10, '/assets/placeholder.svg'],
    ['Canvas Jacket', 'Versatile unlined jacket with durable canvas fabric.', 'Fashion', 11800, 8, '/assets/placeholder.svg'],
    ['Terra Mug Set', 'Set of two ceramic mugs with matte glaze.', 'Home', 3600, 25, '/assets/placeholder.svg']
  ];
  const insertProduct = db.prepare(
    'INSERT INTO products (name, description, category, price_cents, stock, image) VALUES (?, ?, ?, ?, ?, ?)'
  );
  db.transaction(() => {
    existingCategories.forEach(category => upsertCategory.run(...category));
    seedProducts.forEach(product => insertProduct.run(...product));
    db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('seeded', '1')").run();
  })();
}

const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD || '';
if (adminEmail && adminPassword.length >= 8) {
  let admin = db.prepare('SELECT id FROM users WHERE email = ?').get(adminEmail);
  if (admin) {
    db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(admin.id);
  } else {
    db.prepare(
      'INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(
      process.env.ADMIN_NAME || 'Administrator',
      adminEmail,
      bcrypt.hashSync(adminPassword, 12),
      'admin',
      new Date().toISOString()
    );
  }
}

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cookieParser());

const uploadDir = path.join(__dirname, 'public', 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const productUpload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (req, file, done) => {
      const safeExt = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }[file.mimetype];
      done(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${safeExt || ''}`);
    }
  }),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, done) => {
    done(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype));
  }
});

app.use('/uploads', express.static(uploadDir));

const stripeSecret = process.env.STRIPE_SECRET_KEY || '';
const stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET || '';
const stripe = Stripe && stripeSecret ? new Stripe(stripeSecret) : null;

app.post('/api/payments/stripe-webhook',
  express.raw({ type: 'application/json' }),
  (req, res) => {
    if (!stripe || !stripeWebhookSecret) return res.status(503).json({ error: 'Stripe webhook is not configured.' });
    let event;
    try {
      event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], stripeWebhookSecret);
    } catch (error) {
      return res.status(400).send(`Webhook signature verification failed: ${error.message}`);
    }
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object;
      finalizePaidOrder(session.id, session.payment_intent || session.id, session.metadata?.userId);
    }
    res.json({ received: true });
  }
);

app.use(express.json({ limit: '32kb' }));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again later.' }
});

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateCredentials(body, register = false) {
  const errors = [];
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (register && (!name || name.length > 80)) errors.push('Name is required and 80 characters or fewer.');
  if (!emailPattern.test(email) || email.length > 254) errors.push('A valid email address is required.');
  if (password.length < 8 || password.length > 72) errors.push('Password must be 8 to 72 characters.');
  if (register && body.confirmPassword !== password) errors.push('Passwords do not match.');
  if (errors.length) {
    const error = new Error(errors.join(' '));
    error.status = 400;
    throw error;
  }
  return { name, email, password };
}

function publicUser(row) {
  return row ? { id: row.id, name: row.name, email: row.email, role: row.role } : null;
}

function issueSession(res, user) {
  const tokenVersion = db.prepare('SELECT token_version FROM users WHERE id = ?').get(user.id)?.token_version ?? 0;
  const token = jwt.sign({ sub: user.id, tv: tokenVersion }, JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
  res.cookie('auth_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/'
  });
}

function requireAuth(req, res, next) {
  const token = req.cookies?.auth_token;
  if (!token) return res.status(401).json({ error: 'Authentication required.' });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = db.prepare('SELECT id, name, email, role, created_at, token_version, blocked FROM users WHERE id = ?').get(Number(payload.sub));
    if (!user || Number(payload.tv || 0) !== Number(user.token_version || 0) || user.blocked) {
      return res.status(401).json({ error: 'Session is invalid or has expired.' });
    }
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Session is invalid or has expired.' });
  }
}

function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
  next();
}

function productDiscount(product, now = new Date()) {
  const timestamp = now.toISOString();
  const offers = db.prepare(`
    SELECT o.id, o.percentage, o.scope
    FROM offers o
    WHERE o.active = 1 AND o.start_at <= ? AND o.end_at >= ?
  `).all(timestamp, timestamp);
  let highest = Math.min(90, Math.max(0, Number(product.discount_percent) || 0));
  for (const offer of offers) {
    const target = db.prepare(
      'SELECT 1 FROM offer_targets WHERE offer_id=? AND target_type=? AND target_id=?'
    ).get(
      offer.id,
      offer.scope === 'categories' ? 'category' : 'product',
      offer.scope === 'categories' ? product.category_id : product.id
    );
    if (target) highest = Math.max(highest, offer.percentage);
  }
  const originalCents = Number(product.price_cents);
  const discountedCents = highest ? Math.floor(originalCents * (100 - highest) / 100) : originalCents;
  return {
    originalCents,
    discountPercent: highest,
    discountedCents,
    discountApplied: highest > 0
  };
}

const productRatingStmt = db.prepare(
  'SELECT AVG(rating) AS avg, COUNT(*) AS count FROM reviews WHERE product_id=? AND hidden=0'
);

// Public ranking: (1) most reviews first, (2) available in-stock products,
// (3) sold-out products always last with a "Sold out" badge.
// Review count is computed live from the reviews table so it reflects real-time changes.
const RANKING_ORDER = `
  CASE WHEN p.stock <= 0 THEN 1 ELSE 0 END ASC,
  (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id AND r.hidden = 0) DESC,
  (SELECT COALESCE(SUM(oi.quantity), 0) FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE oi.product_id = p.id AND o.status = 'paid') DESC,
  p.name ASC
`;

const soldCountStmt = db.prepare(`
  SELECT COALESCE(SUM(oi.quantity), 0) AS qty
  FROM order_items oi JOIN orders o ON o.id = oi.order_id
  WHERE oi.product_id = ? AND o.status = 'paid'
`);

function pricedProduct(product) {
  const discount = productDiscount(product);
  const rating = productRatingStmt.get(product.id);
  return {
    ...product,
    originalCents: discount.originalCents,
    discountedCents: discount.discountedCents,
    discountPercent: discount.discountPercent,
    soldCount: soldCountStmt.get(product.id).qty,
    rating: rating.count ? Math.round(rating.avg * 10) / 10 : 0,
    reviewCount: rating.count
  };
}

function deliveredProductOrder(userId, productId) {
  return db.prepare(`
    SELECT 1 FROM orders o JOIN order_items oi ON oi.order_id = o.id
    WHERE o.user_id = ? AND o.status = 'paid' AND o.delivery_status = 'Delivered' AND oi.product_id = ?
    LIMIT 1
  `).get(userId, productId);
}

function reviewSummary(productId, userId) {
  const rows = db.prepare(`
    SELECT r.id, r.user_id, r.rating, r.comment, r.created_at, r.updated_at, u.name AS author
    FROM reviews r JOIN users u ON u.id = r.user_id
    WHERE r.product_id = ? AND r.hidden = 0 ORDER BY r.updated_at DESC, r.id DESC
  `).all(productId);
  const breakdown = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;
  rows.forEach(row => { breakdown[row.rating] += 1; sum += row.rating; });
  const count = rows.length;
  const positive = breakdown[4] + breakdown[5];
  return {
    summary: {
      average: count ? Math.round((sum / count) * 10) / 10 : 0,
      count,
      positivePercent: count ? Math.round((positive / count) * 100) : 0,
      breakdown
    },
    reviews: rows.map(row => ({
      id: row.id,
      rating: row.rating,
      comment: row.comment,
      author: row.author,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      verifiedBuyer: true,
      isMine: userId !== undefined && row.user_id === userId
    }))
  };
}

function reviewInput(body) {
  const rating = Number(body?.rating);
  const comment = typeof body?.comment === 'string' ? body.comment.trim() : '';
  if (!Number.isInteger(rating) || rating < 1 || rating > 5 || !comment || comment.length > 1000) {
    const error = new Error('A rating from 1 to 5 and a comment up to 1000 characters are required.');
    error.status = 400;
    throw error;
  }
  return { rating, comment };
}

const createOrder = db.transaction((userId, cartItems, shipping, paymentReference) => {
  const totalCents = cartItems.reduce((sum, item) => sum + item.price_cents * item.quantity, 0);
  const orderNumber = `ORD-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const orderResult = db.prepare(`
    INSERT INTO orders (user_id, order_number, status, payment_status, delivery_status, total_cents, shipping_json, payment_reference, created_at)
    VALUES (?, ?, 'pending', 'Pending', 'Pending', ?, ?, ?, ?)
  `).run(userId, orderNumber, totalCents, JSON.stringify(shipping), paymentReference, new Date().toISOString());
  const orderId = Number(orderResult.lastInsertRowid);
  const insertItem = db.prepare(
    'INSERT INTO order_items (order_id, product_id, name, quantity, unit_price_cents) VALUES (?, ?, ?, ?, ?)'
  );
  cartItems.forEach(item => insertItem.run(orderId, item.product_id, item.name, item.quantity, item.price_cents));
  return { orderId, orderNumber, totalCents };
});

// Generate a persistent, real-time alert whenever a product sells out or runs low on stock.
const syncStockAlerts = db.transaction(productIds => {
  const ids = [...new Set((productIds || []).filter(id => Number.isInteger(id) && id > 0))];
  const now = new Date().toISOString();
  for (const id of ids) {
    const product = db.prepare('SELECT id, name, stock FROM products WHERE id = ?').get(id);
    if (!product) continue;
    db.prepare('UPDATE stock_alerts SET dismissed_at = ? WHERE product_id = ? AND dismissed_at IS NULL').run(now, id);
    if (product.stock <= 0) {
      db.prepare(
        'INSERT INTO stock_alerts (product_id, product_name, type, message, created_at) VALUES (?, ?, ?, ?, ?)'
      ).run(id, product.name, 'sold_out', `${product.name} is sold out (0 in stock).`, now);
    } else if (product.stock <= 5) {
      db.prepare(
        'INSERT INTO stock_alerts (product_id, product_name, type, message, created_at) VALUES (?, ?, ?, ?, ?)'
      ).run(id, product.name, 'low_stock', `${product.name} is low on stock (${product.stock} left).`, now);
    }
  }
});

const finalizePaidOrder = (paymentReference, paymentId = paymentReference, userId) => {
  const order = db.prepare(
    "SELECT * FROM orders WHERE payment_reference = ? AND status = 'pending' AND (? IS NULL OR user_id = ?)"
  ).get(paymentReference, userId ?? null, userId ?? null);
  if (!order) return null;

  const finalize = db.transaction(() => {
    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
    for (const item of items) {
      const result = db.prepare(
        'UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?'
      ).run(item.quantity, item.product_id, item.quantity);
      if (!result.changes) throw new Error('Insufficient stock for order.');
    }
    db.prepare(
      "UPDATE orders SET status = 'paid', payment_status = 'Paid', payment_reference = ? WHERE id = ?"
    ).run(paymentId, order.id);
    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(order.user_id);
  });
  finalize();
  syncStockAlerts(items.map(item => item.product_id));
  return db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
};

app.post('/api/auth/register', authLimiter, (req, res, next) => {
  try {
    const values = validateCredentials(req.body || {}, true);
    if (db.prepare('SELECT id FROM users WHERE email = ?').get(values.email)) {
      const error = new Error('An account with this email already exists.');
      error.status = 409;
      throw error;
    }
    const result = db.prepare(
      'INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(values.name, values.email, bcrypt.hashSync(values.password, 12), 'user', new Date().toISOString());
    const user = publicUser(db.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(result.lastInsertRowid));
    issueSession(res, user);
    res.status(201).json({ user });
  } catch (error) { next(error); }
});

app.post('/api/auth/login', authLimiter, (req, res, next) => {
  try {
    const values = validateCredentials(req.body || {}, false);
    const row = db.prepare('SELECT id, name, email, password_hash, role, blocked FROM users WHERE email = ?').get(values.email);
    if (!row || !bcrypt.compareSync(values.password, row.password_hash)) {
      const error = new Error('Invalid email or password.');
      error.status = 401;
      throw error;
    }
    if (row.blocked) {
      const error = new Error('This account has been blocked. Please contact support.');
      error.status = 403;
      throw error;
    }
    const user = publicUser(row);
    issueSession(res, user);
    res.json({ user });
  } catch (error) { next(error); }
});

app.post('/api/auth/logout', (req, res) => {
  res.clearCookie('auth_token', { httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === 'true', path: '/' });
  res.status(204).send();
});

app.get('/api/auth/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));
app.get('/api/admin/check', requireAuth, requireAdmin, (req, res) => res.json({ ok: true }));

app.get('/api/categories', (req, res) => {
  const categories = db.prepare(
    'SELECT id, name, slug, description, profile_image, banner_image, active FROM categories WHERE active = 1 ORDER BY name'
  ).all();
  res.json({ categories });
});

app.get('/api/categories/all', requireAuth, requireAdmin, (req, res) => {
  res.json({
    categories: db.prepare(
      'SELECT id, name, slug, description, profile_image, banner_image, active FROM categories ORDER BY name'
    ).all()
  });
});

app.get('/api/categories/:slug', (req, res) => {
  const category = db.prepare(
    'SELECT id, name, slug, description, profile_image, banner_image, active FROM categories WHERE slug = ? AND active = 1'
  ).get(req.params.slug);
  if (!category) return res.status(404).json({ error: 'Category not found.' });
    const products = db.prepare(
      `SELECT p.id, p.name, p.description, p.category, p.category_id, p.discount_percent, p.price_cents, p.stock, p.image
       FROM products p WHERE p.category_id = ? AND p.hidden = 0 ORDER BY ${RANKING_ORDER}`
    ).all(category.id).map(pricedProduct);
  res.json({ category, products });
});

app.get('/api/admin/products', requireAuth, requireAdmin, (req, res) => {
  const products = db.prepare(
    'SELECT id,name,description,category,category_id,show_on_home,discount_percent,hidden,price_cents,stock,image FROM products ORDER BY name'
  ).all().map(product => ({
    ...pricedProduct(product),
    hidden: Boolean(product.hidden)
  }));
  res.json({ products });
});

app.get('/api/admin/orders', requireAuth, requireAdmin, (req, res) => {
  const orders = db.prepare(
    'SELECT o.*, u.name AS customer_name, u.email AS customer_email FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.id DESC'
  ).all().map(orderDetailsWithCustomer);
  res.json({ orders });
});

function offerInput(body) {
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const percentage = Number(body.percentage);
  const startAt = typeof body.startAt === 'string' ? body.startAt : '';
  const endAt = typeof body.endAt === 'string' ? body.endAt : '';
  const scope = body.scope === 'categories' ? 'categories' : body.scope === 'products' ? 'products' : '';
  const targets = Array.isArray(body.targets) ? body.targets.map(Number).filter(Number.isInteger) : [];
  if (!title || title.length > 120 || !Number.isInteger(percentage) || percentage < 1 || percentage > 90 ||
      !startAt || !endAt || !scope || !targets.length || new Date(endAt).getTime() <= new Date(startAt).getTime() ||
      targets.some(id => id < 1)) {
    const error = new Error('Valid offer title, 1-90% discount, dates and targets are required.');
    error.status = 400;
    throw error;
  }
  return { title, percentage, startAt: new Date(startAt).toISOString(), endAt: new Date(endAt).toISOString(), scope, targets: [...new Set(targets)], showInTopBar: body.showInTopBar === true ? 1 : 0 };
}

function saveOfferTargets(offerId, scope, targets) {
  const insert = db.prepare('INSERT INTO offer_targets (offer_id,target_type,target_id) VALUES (?,?,?)');
  targets.forEach(targetId => {
    const table = scope === 'categories' ? 'categories' : 'products';
    if (!db.prepare(`SELECT id FROM ${table} WHERE id=?`).get(targetId)) {
      const error = new Error('An offer target does not exist.');
      error.status = 400;
      throw error;
    }
    insert.run(offerId, scope === 'categories' ? 'category' : 'product', targetId);
  });
}

app.get('/api/admin/offers', requireAuth, requireAdmin, (req, res) => {
  const offers = db.prepare('SELECT * FROM offers ORDER BY id DESC').all().map(offer => ({
    ...offer,
    targets: db.prepare('SELECT target_type,target_id FROM offer_targets WHERE offer_id=?').all(offer.id)
  }));
  res.json({ offers });
});

app.post('/api/admin/offers', requireAuth, requireAdmin, (req, res, next) => {
  try {
    const offer = offerInput(req.body);
    const result = db.prepare(
      'INSERT INTO offers (title,percentage,start_at,end_at,scope,active,show_in_top_bar,created_at) VALUES (?,?,?,?,?,?,?,?)'
    ).run(offer.title, offer.percentage, offer.startAt, offer.endAt, offer.scope, req.body.active === false ? 0 : 1, offer.showInTopBar, new Date().toISOString());
    saveOfferTargets(result.lastInsertRowid, offer.scope, offer.targets);
    res.status(201).json({ offer: db.prepare('SELECT * FROM offers WHERE id=?').get(result.lastInsertRowid) });
  } catch (error) { next(error); }
});

app.put('/api/admin/offers/:id', requireAuth, requireAdmin, (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid offer id.' });
    const offer = offerInput(req.body);
    const result = db.prepare(
      'UPDATE offers SET title=?,percentage=?,start_at=?,end_at=?,scope=?,active=?,show_in_top_bar=? WHERE id=?'
    ).run(offer.title, offer.percentage, offer.startAt, offer.endAt, offer.scope, req.body.active === false ? 0 : 1, offer.showInTopBar, id);
    if (!result.changes) return res.status(404).json({ error: 'Offer not found.' });
    db.prepare('DELETE FROM offer_targets WHERE offer_id=?').run(id);
    saveOfferTargets(id, offer.scope, offer.targets);
    res.json({ offer: db.prepare('SELECT * FROM offers WHERE id=?').get(id) });
  } catch (error) { next(error); }
});

app.delete('/api/admin/offers/:id', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid offer id.' });
  const result = db.prepare('DELETE FROM offers WHERE id=?').run(id);
  if (!result.changes) return res.status(404).json({ error: 'Offer not found.' });
  res.status(204).send();
});

app.get('/api/admin/banners', requireAuth, requireAdmin, (req, res) => {
  res.json({ banners: db.prepare('SELECT * FROM banners ORDER BY id DESC').all() });
});

function bannerInput(body) {
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const image = typeof body.image === 'string' ? body.image.trim() : '';
  const link = typeof body.link === 'string' ? body.link.trim() : '';
  const offerId = body.offerId === '' || body.offerId == null ? null : Number(body.offerId);
  const endAt = body.endAt ? new Date(body.endAt).toISOString() : null;
  if (!title || title.length > 120 || !image || image.length > 500 || link.length > 500 ||
      (offerId !== null && (!Number.isInteger(offerId) || offerId < 1))) {
    const error = new Error('Valid banner title and image are required.');
    error.status = 400;
    throw error;
  }
  if (offerId !== null && !db.prepare('SELECT id FROM offers WHERE id=?').get(offerId)) {
    const error = new Error('Linked offer not found.');
    error.status = 400;
    throw error;
  }
  const sortOrder = Number(body.sortOrder);
  return { title, text, image, link, offerId, endAt, sortOrder: Number.isInteger(sortOrder) ? sortOrder : 0 };
}

app.post('/api/admin/banners', requireAuth, requireAdmin, (req, res, next) => {
  try {
    const banner = bannerInput(req.body);
    const result = db.prepare(
      'INSERT INTO banners (title,text,image,link,offer_id,active,sort_order,end_at) VALUES (?,?,?,?,?,?,?,?)'
    ).run(banner.title,banner.text,banner.image,banner.link,banner.offerId,req.body.active === false ? 0 : 1,banner.sortOrder,banner.endAt);
    res.status(201).json({ banner: db.prepare('SELECT * FROM banners WHERE id=?').get(result.lastInsertRowid) });
  } catch (error) { next(error); }
});

app.put('/api/admin/banners/:id', requireAuth, requireAdmin, (req, res, next) => {
  try {
    const id=Number(req.params.id); if(!Number.isInteger(id)||id<1)return res.status(400).json({error:'Invalid banner id.'});
    const banner=bannerInput(req.body);
    const result=db.prepare('UPDATE banners SET title=?,text=?,image=?,link=?,offer_id=?,active=?,sort_order=?,end_at=? WHERE id=?')
      .run(banner.title,banner.text,banner.image,banner.link,banner.offerId,req.body.active===false?0:1,banner.sortOrder,banner.endAt,id);
    if(!result.changes)return res.status(404).json({error:'Banner not found.'});
    res.json({banner:db.prepare('SELECT * FROM banners WHERE id=?').get(id)});
  } catch(error){next(error);}
});

app.delete('/api/admin/banners/:id', requireAuth, requireAdmin, (req,res)=>{
  const id=Number(req.params.id);if(!Number.isInteger(id)||id<1)return res.status(400).json({error:'Invalid banner id.'});
  const result=db.prepare('DELETE FROM banners WHERE id=?').run(id);
  if(!result.changes)return res.status(404).json({error:'Banner not found.'});
  res.status(204).send();
});

app.get('/api/banners', (req,res)=>{
  const now=new Date().toISOString();
  res.json({banners:db.prepare('SELECT * FROM banners WHERE active=1 AND (end_at IS NULL OR end_at>=?) ORDER BY sort_order ASC, id DESC').all(now)});
});

app.get('/api/offer-bar', (req, res) => {
  const now = new Date().toISOString();
  const offer = db.prepare(`
    SELECT title, percentage, end_at FROM offers
    WHERE active = 1 AND show_in_top_bar = 1 AND start_at <= ? AND end_at >= ?
    ORDER BY percentage DESC, end_at ASC LIMIT 1
  `).get(now, now);
  res.json({ offer: offer ? { title: offer.title, percentage: offer.percentage, endAt: offer.end_at } : null });
});

app.get('/api/products/:id/reviews', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid product id.' });
  if (!db.prepare('SELECT id FROM products WHERE id = ?').get(id)) return res.status(404).json({ error: 'Product not found.' });
  let userId;
  try {
    const token = req.cookies?.auth_token;
    if (token) {
      const payload = jwt.verify(token, JWT_SECRET);
      const user = db.prepare('SELECT id, token_version, blocked FROM users WHERE id = ?').get(Number(payload.sub));
      if (user && Number(payload.tv || 0) === Number(user.token_version || 0) && !user.blocked) userId = user.id;
    }
  } catch {}
  const { summary, reviews } = reviewSummary(id, userId);
  const canReview = Boolean(userId && deliveredProductOrder(userId, id));
  res.json({
    productId: id,
    soldCount: soldCountStmt.get(id).qty,
    canReview,
    reviewReason: !userId ? 'Log in to review' : canReview ? '' : 'You can review after your order is delivered',
    myReview: reviews.find(review => review.isMine) || null,
    summary,
    reviews
  });
});

app.post('/api/products/:id/reviews', requireAuth, (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1 || !db.prepare('SELECT id FROM products WHERE id = ?').get(id)) {
      return res.status(404).json({ error: 'Product not found.' });
    }
    if (!deliveredProductOrder(req.user.id, id)) {
      return res.status(403).json({ error: 'Only buyers with a delivered order for this product can review it.' });
    }
    if (db.prepare('SELECT id FROM reviews WHERE product_id = ? AND user_id = ?').get(id, req.user.id)) {
      return res.status(409).json({ error: 'You have already reviewed this product.' });
    }
    const { rating, comment } = reviewInput(req.body);
    const now = new Date().toISOString();
    db.prepare('INSERT INTO reviews (product_id, user_id, rating, comment, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, req.user.id, rating, comment, now, now);
    res.status(201).json(reviewSummary(id, req.user.id));
  } catch (error) { next(error); }
});

app.put('/api/products/:id/reviews', requireAuth, (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid product id.' });
    const { rating, comment } = reviewInput(req.body);
    const result = db.prepare('UPDATE reviews SET rating = ?, comment = ?, updated_at = ? WHERE product_id = ? AND user_id = ?')
      .run(rating, comment, new Date().toISOString(), id, req.user.id);
    if (!result.changes) return res.status(404).json({ error: 'Review not found.' });
    res.json(reviewSummary(id, req.user.id));
  } catch (error) { next(error); }
});

app.delete('/api/products/:id/reviews', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid product id.' });
  const result = db.prepare('DELETE FROM reviews WHERE product_id = ? AND user_id = ?').run(id, req.user.id);
  if (!result.changes) return res.status(404).json({ error: 'Review not found.' });
  res.json(reviewSummary(id, req.user.id));
});

app.get('/api/admin/reviews', requireAuth, requireAdmin, (req, res) => {
  const reviews = db.prepare(`
    SELECT r.*, u.name AS author, u.email AS author_email, p.name AS product_name
    FROM reviews r JOIN users u ON u.id = r.user_id JOIN products p ON p.id = r.product_id
    ORDER BY r.id DESC
  `).all().map(row => ({
    id: row.id, productId: row.product_id, productName: row.product_name,
    rating: row.rating, comment: row.comment, hidden: Boolean(row.hidden),
    author: row.author, authorEmail: row.author_email,
    createdAt: row.created_at, updatedAt: row.updated_at
  }));
  res.json({ reviews });
});

app.patch('/api/admin/reviews/:id/hidden', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || typeof req.body?.hidden !== 'boolean') {
    return res.status(400).json({ error: 'Valid review id and hidden state are required.' });
  }
  const result = db.prepare('UPDATE reviews SET hidden=? WHERE id=?').run(req.body.hidden ? 1 : 0, id);
  if (!result.changes) return res.status(404).json({ error: 'Review not found.' });
  res.json({ review: db.prepare('SELECT * FROM reviews WHERE id=?').get(id) });
});

app.delete('/api/admin/reviews/:id', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Valid review id is required.' });
  const result = db.prepare('DELETE FROM reviews WHERE id=?').run(id);
  if (!result.changes) return res.status(404).json({ error: 'Review not found.' });
  res.status(204).send();
});

app.patch('/api/admin/orders/:id/delivery-status', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const allowed = ['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];
  const deliveryStatus = typeof req.body?.deliveryStatus === 'string' ? req.body.deliveryStatus : '';
  if (!Number.isInteger(id) || id < 1 || !allowed.includes(deliveryStatus)) {
    return res.status(400).json({ error: 'Valid order id and delivery status are required.' });
  }
  const result = db.prepare('UPDATE orders SET delivery_status=? WHERE id=?').run(deliveryStatus, id);
  if (!result.changes) return res.status(404).json({ error: 'Order not found.' });
  res.json({ order: db.prepare('SELECT * FROM orders WHERE id=?').get(id) });
});

// Full order editing: delivery/payment status, shipping address, and line items.
// Stock is adjusted by the exact delta between old and new items so nothing is double-counted.
app.put('/api/admin/orders/:id', requireAuth, requireAdmin, (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid order id.' });
    const existing = db.prepare('SELECT * FROM orders WHERE id=?').get(id);
    if (!existing) return res.status(404).json({ error: 'Order not found.' });

    const allowedDelivery = ['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];
    const deliveryStatus = req.body?.deliveryStatus ?? (existing.delivery_status || 'Pending');
    const paymentStatus = req.body?.paymentStatus ?? (existing.payment_status || (existing.status === 'paid' ? 'Paid' : 'Pending'));
    if (!allowedDelivery.includes(deliveryStatus)) return res.status(400).json({ error: 'Invalid delivery status.' });
    if (!['Paid', 'Pending'].includes(paymentStatus)) return res.status(400).json({ error: 'Invalid payment status.' });

    let shipping = JSON.parse(existing.shipping_json);
    if (req.body?.shipping && typeof req.body.shipping === 'object') {
      const s = req.body.shipping;
      shipping = {
        fullName: typeof s.fullName === 'string' ? s.fullName.trim().slice(0, 120) : shipping.fullName || '',
        address: typeof s.address === 'string' ? s.address.trim().slice(0, 120) : shipping.address || '',
        city: typeof s.city === 'string' ? s.city.trim().slice(0, 120) : shipping.city || '',
        postalCode: typeof s.postalCode === 'string' ? s.postalCode.trim().slice(0, 120) : shipping.postalCode || '',
        country: typeof s.country === 'string' ? s.country.trim().slice(0, 120) : shipping.country || ''
      };
    }

    const oldItems = db.prepare('SELECT * FROM order_items WHERE order_id=?').all(id);
    let newItems = oldItems.map(item => ({
      product_id: item.product_id, name: item.name,
      quantity: item.quantity, unit_price_cents: item.unit_price_cents
    }));
    if (Array.isArray(req.body?.items)) {
      newItems = req.body.items.map(item => {
        const productId = item.product_id === null || item.product_id === undefined || item.product_id === ''
          ? null : Number(item.product_id);
        const quantity = Number(item.quantity);
        const unitPrice = Number(item.unit_price_cents);
        const name = typeof item.name === 'string' ? item.name.trim().slice(0, 160) : '';
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
          throw Object.assign(new Error('Each item needs a quantity from 1 to 999.'), { status: 400 });
        }
        if (!Number.isInteger(unitPrice) || unitPrice < 0 || unitPrice > 100000000) {
          throw Object.assign(new Error('Each item needs a valid unit price.'), { status: 400 });
        }
        if (!name) throw Object.assign(new Error('Each item needs a name.'), { status: 400 });
        return { product_id: productId && Number.isInteger(productId) ? productId : null, name, quantity, unit_price_cents: unitPrice };
      });
    }

    const totalCents = newItems.reduce((sum, item) => sum + item.unit_price_cents * item.quantity, 0);
    const status = paymentStatus === 'Paid' ? 'paid' : 'pending';
    const delta = new Map();
    oldItems.forEach(item => { if (item.product_id) delta.set(item.product_id, (delta.get(item.product_id) || 0) - item.quantity); });
    newItems.forEach(item => { if (item.product_id) delta.set(item.product_id, (delta.get(item.product_id) || 0) + item.quantity); });

    db.transaction(() => {
      for (const [productId, change] of delta) {
        if (!change) continue;
        const result = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?')
          .run(change, productId, change);
        if (!result.changes) throw Object.assign(new Error('Not enough stock to apply this order edit.'), { status: 400 });
      }
      db.prepare(
        "UPDATE orders SET delivery_status=?, payment_status=?, status=?, total_cents=?, shipping_json=? WHERE id=?"
      ).run(deliveryStatus, paymentStatus, status, totalCents, JSON.stringify(shipping), id);
      db.prepare('DELETE FROM order_items WHERE order_id=?').run(id);
      const insert = db.prepare('INSERT INTO order_items (order_id, product_id, name, quantity, unit_price_cents) VALUES (?, ?, ?, ?, ?)');
      newItems.forEach(item => insert.run(id, item.product_id, item.name, item.quantity, item.unit_price_cents));
    })();

    const changedIds = [...delta.keys()];
    if (changedIds.length) syncStockAlerts(changedIds);
    res.json({ order: orderDetailsWithCustomer(db.prepare(
      'SELECT o.*, u.name AS customer_name, u.email AS customer_email FROM orders o JOIN users u ON u.id=o.user_id WHERE o.id=?'
    ).get(id)) });
  } catch (error) { next(error); }
});

function slugify(value) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
}

function categoryInput(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const slug = typeof body?.slug === 'string' && body.slug.trim() ? slugify(body.slug) : slugify(name);
  const description = typeof body?.description === 'string' ? body.description.trim() : '';
  const profileImage = typeof body?.profileImage === 'string' && body.profileImage.trim()
    ? body.profileImage.trim() : (defaultCategoryImages[slug]?.[0] || '/assets/placeholder.svg');
  const bannerImage = typeof body?.bannerImage === 'string' && body.bannerImage.trim()
    ? body.bannerImage.trim() : (defaultCategoryImages[slug]?.[1] || '/assets/placeholder.svg');
  if (!name || name.length > 100 || !slug || description.length > 1000 || profileImage.length > 500 || bannerImage.length > 500) {
    const error = new Error('Valid category name, slug, description, profile and banner images are required.');
    error.status = 400;
    throw error;
  }
  return { name, slug, description, profileImage, bannerImage };
}

app.post('/api/admin/categories', requireAuth, requireAdmin, (req, res, next) => {
  try {
    const category = categoryInput(req.body);
    const result = db.prepare(
      'INSERT INTO categories (name, slug, description, profile_image, banner_image, active) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(category.name, category.slug, category.description, category.profileImage, category.bannerImage, req.body.active === false ? 0 : 1);
    res.status(201).json({ category: db.prepare('SELECT * FROM categories WHERE id = ?').get(result.lastInsertRowid) });
  } catch (error) { next(error); }
});

app.put('/api/admin/categories/:id', requireAuth, requireAdmin, (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid category id.' });
    const category = categoryInput(req.body);
    const active = req.body.active === false ? 0 : req.body.active === true ? 1 : 1;
    const result = db.prepare(
      'UPDATE categories SET name=?, slug=?, description=?, profile_image=?, banner_image=?, active=? WHERE id=?'
    ).run(category.name, category.slug, category.description, category.profileImage, category.bannerImage, active, id);
    if (!result.changes) return res.status(404).json({ error: 'Category not found.' });
    res.json({ category: db.prepare('SELECT * FROM categories WHERE id = ?').get(id) });
  } catch (error) { next(error); }
});

app.patch('/api/admin/categories/:id/active', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || typeof req.body.active !== 'boolean') {
    return res.status(400).json({ error: 'Valid category id and active state are required.' });
  }
  const result = db.prepare('UPDATE categories SET active=? WHERE id=?').run(req.body.active ? 1 : 0, id);
  if (!result.changes) return res.status(404).json({ error: 'Category not found.' });
  res.json({ category: db.prepare('SELECT * FROM categories WHERE id = ?').get(id) });
});

app.delete('/api/admin/categories/:id', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid category id.' });
  const category = db.prepare('SELECT id FROM categories WHERE id=?').get(id);
  if (!category) return res.status(404).json({ error: 'Category not found.' });
  const moveToRaw = req.body?.moveToCategoryId;
  const moveTo = moveToRaw === null || moveToRaw === undefined ? null : Number(moveToRaw);
  if (moveTo !== null && (!Number.isInteger(moveTo) || moveTo < 1 || moveTo === id)) {
    return res.status(400).json({ error: 'Choose a valid destination category or leave products uncategorized.' });
  }
  if (moveTo !== null && !db.prepare('SELECT id FROM categories WHERE id=?').get(moveTo)) {
    return res.status(400).json({ error: 'Destination category not found.' });
  }
  db.transaction(() => {
    db.prepare('UPDATE products SET category_id=? WHERE category_id=?').run(moveTo, id);
    db.prepare('DELETE FROM categories WHERE id=?').run(id);
  })();
  res.status(204).send();
});

app.get('/api/products', (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const sort = ['recommended', 'price_asc', 'price_desc', 'name'].includes(req.query.sort) ? req.query.sort : 'recommended';
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(24, Math.max(1, Number.parseInt(req.query.limit, 10) || 8));
  const clauses = [];
  const params = [];
  if (search) {
    clauses.push('(p.name LIKE ? OR p.description LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  if (category) {
    const categoryRow = db.prepare(
      'SELECT id FROM categories WHERE slug = ? OR name = ? LIMIT 1'
    ).get(category, category);
    if (categoryRow) {
      clauses.push('p.category_id = ?');
      params.push(categoryRow.id);
    } else {
      clauses.push('p.category = ?');
      params.push(category);
    }
  }
  clauses.push('p.hidden = 0');
  const where = `WHERE ${clauses.join(' AND ')}`;
  // Default ranking: most reviews -> available -> sold-out last. Explicit sorts still keep sold-out last.
  const orderBy = sort === 'price_asc' ? `CASE WHEN p.stock <= 0 THEN 1 ELSE 0 END ASC, p.price_cents ASC, p.name ASC`
    : sort === 'price_desc' ? `CASE WHEN p.stock <= 0 THEN 1 ELSE 0 END ASC, p.price_cents DESC, p.name ASC`
    : sort === 'name' ? `CASE WHEN p.stock <= 0 THEN 1 ELSE 0 END ASC, p.name ASC`
    : RANKING_ORDER;
  const count = db.prepare(`SELECT COUNT(*) AS count FROM products p ${where}`).get(...params).count;
  const products = db.prepare(
    `SELECT p.id, p.name, p.description, p.category, p.category_id, p.discount_percent, p.price_cents, p.stock, p.image
     FROM products p ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`
  ).all(...params, limit, (page - 1) * limit).map(pricedProduct);
  res.json({ products, pagination: { page, limit, total: count, pages: Math.max(1, Math.ceil(count / limit)) } });
});

app.get('/api/products/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid product id.' });
  const product = db.prepare(
    'SELECT id, name, description, category, category_id, discount_percent, price_cents, stock, image FROM products WHERE id = ? AND hidden = 0'
  ).get(id);
  if (!product) return res.status(404).json({ error: 'Product not found.' });
  res.json({ product: pricedProduct(product) });
});

function cartResponse(userId) {
  const items = db.prepare(`
    SELECT ci.product_id, ci.quantity, p.id, p.category_id, p.name, p.discount_percent, p.price_cents, p.stock, p.image
    FROM cart_items ci JOIN products p ON p.id = ci.product_id
    WHERE ci.user_id = ?
    ORDER BY p.name
  `).all(userId).map(item => {
    const priced = pricedProduct(item);
    return {
      productId: item.product_id,
      quantity: item.quantity,
      name: item.name,
      priceCents: priced.discountedCents,
      originalCents: priced.originalCents,
      discountPercent: priced.discountPercent,
      stock: item.stock,
      image: item.image
    };
  });
  return {
    items,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    totalCents: items.reduce((sum, item) => sum + item.priceCents * item.quantity, 0)
  };
}

app.get('/api/cart', requireAuth, (req, res) => res.json(cartResponse(req.user.id)));

app.post('/api/cart/items', requireAuth, (req, res, next) => {
  try {
    const productId = Number(req.body?.productId);
    const quantity = Number(req.body?.quantity);
    if (!Number.isInteger(productId) || productId < 1 ||
        !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      const error = new Error('Valid product and quantity are required.');
      error.status = 400;
      throw error;
    }
    const product = db.prepare('SELECT id, stock FROM products WHERE id = ?').get(productId);
    if (!product) {
      const error = new Error('Product not found.');
      error.status = 404;
      throw error;
    }
    const existing = db.prepare(
      'SELECT quantity FROM cart_items WHERE user_id = ? AND product_id = ?'
    ).get(req.user.id, productId);
    const nextQuantity = (existing?.quantity || 0) + quantity;
    if (nextQuantity > product.stock) {
      const error = new Error(`Only ${product.stock} item(s) are available.`);
      error.status = 400;
      throw error;
    }
    db.prepare(`
      INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)
      ON CONFLICT(user_id, product_id) DO UPDATE SET quantity = excluded.quantity
    `).run(req.user.id, productId, nextQuantity);
    res.status(201).json(cartResponse(req.user.id));
  } catch (error) { next(error); }
});

app.put('/api/cart/items/:productId', requireAuth, (req, res, next) => {
  try {
    const productId = Number(req.params.productId);
    const quantity = Number(req.body?.quantity);
    if (!Number.isInteger(productId) || productId < 1 ||
        !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      const error = new Error('Valid product and quantity are required.');
      error.status = 400;
      throw error;
    }
    const product = db.prepare('SELECT stock FROM products WHERE id = ?').get(productId);
    if (!product) {
      const error = new Error('Product not found.');
      error.status = 404;
      throw error;
    }
    if (quantity > product.stock) {
      const error = new Error(`Only ${product.stock} item(s) are available.`);
      error.status = 400;
      throw error;
    }
    const result = db.prepare(
      'UPDATE cart_items SET quantity = ? WHERE user_id = ? AND product_id = ?'
    ).run(quantity, req.user.id, productId);
    if (!result.changes) {
      const error = new Error('Cart item not found.');
      error.status = 404;
      throw error;
    }
    res.json(cartResponse(req.user.id));
  } catch (error) { next(error); }
});

app.delete('/api/cart/items/:productId', requireAuth, (req, res, next) => {
  try {
    const productId = Number(req.params.productId);
    if (!Number.isInteger(productId) || productId < 1) {
      const error = new Error('Invalid product id.');
      error.status = 400;
      throw error;
    }
    db.prepare('DELETE FROM cart_items WHERE user_id = ? AND product_id = ?').run(req.user.id, productId);
    res.json(cartResponse(req.user.id));
  } catch (error) { next(error); }
});

function validatedShipping(body) {
  const shipping = {
    fullName: typeof body?.fullName === 'string' ? body.fullName.trim() : '',
    address: typeof body?.address === 'string' ? body.address.trim() : '',
    city: typeof body?.city === 'string' ? body.city.trim() : '',
    postalCode: typeof body?.postalCode === 'string' ? body.postalCode.trim() : '',
    country: typeof body?.country === 'string' ? body.country.trim() : ''
  };
  if (Object.values(shipping).some(value => !value) ||
      Object.values(shipping).some(value => value.length > 120)) {
    const error = new Error('Complete shipping information is required.');
    error.status = 400;
    throw error;
  }
  return shipping;
}

function serverCart(userId) {
  return db.prepare(`
    SELECT ci.product_id, ci.quantity, p.id, p.category_id, p.name, p.discount_percent, p.price_cents, p.stock
    FROM cart_items ci JOIN products p ON p.id = ci.product_id
    WHERE ci.user_id = ?
  `).all(userId).map(item => {
    const priced = pricedProduct(item);
    return { ...item, price_cents: priced.discountedCents };
  });
}

app.post('/api/checkout/create', requireAuth, (req, res, next) => {
  try {
    const shipping = validatedShipping(req.body?.shipping);
    const cartItems = serverCart(req.user.id);
    if (!cartItems.length) {
      const error = new Error('Cart is empty.');
      error.status = 400;
      throw error;
    }
    for (const item of cartItems) {
      if (item.quantity > item.stock) {
        const error = new Error(`Only ${item.stock} of ${item.name} are available.`);
        error.status = 400;
        throw error;
      }
    }
    if (!stripe) {
      const error = new Error('Online payments are not configured yet. Please add STRIPE_SECRET_KEY to your .env file.');
      error.status = 503;
      throw error;
    }
    const reference = `stripe-${req.user.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const order = createOrder(req.user.id, cartItems, shipping, reference);
    return stripe.checkout.sessions.create({
      mode: 'payment',
      success_url: `${process.env.APP_URL || `http://localhost:${PORT}`}/success.html?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${process.env.APP_URL || `http://localhost:${PORT}`}/cancel.html`,
      customer_email: req.user.email,
      line_items: cartItems.map(item => ({
        quantity: item.quantity,
        price_data: {
          currency: 'usd',
          unit_amount: item.price_cents,
          product_data: { name: item.name }
        }
      })),
      metadata: { orderNumber: order.orderNumber, userId: String(req.user.id) }
    }).then(session => {
      db.prepare('UPDATE orders SET payment_reference = ? WHERE id = ?').run(session.id, order.orderId);
      res.json({ url: session.url, orderNumber: order.orderNumber });
    }).catch(next);
  } catch (error) { next(error); }
});

app.get('/api/payments/verify-stripe', requireAuth, async (req, res, next) => {
  try {
    if (!stripe) return res.status(400).json({ error: 'Stripe is not configured.' });
    const session = await stripe.checkout.sessions.retrieve(req.query.session_id);
    if (session.payment_status !== 'paid') return res.status(402).json({ error: 'Payment has not completed.' });
    if (session.metadata?.userId !== String(req.user.id)) return res.status(403).json({ error: 'Payment session belongs to another user.' });
    const order = finalizePaidOrder(session.id, session.payment_intent || session.id, req.user.id);
    if (!order) {
      const existing = db.prepare("SELECT * FROM orders WHERE payment_reference = ? AND user_id = ?").get(session.id, req.user.id);
      if (!existing || existing.status !== 'paid') throw new Error('Order could not be verified.');
      return res.json({ orderNumber: existing.order_number });
    }
    res.json({ orderNumber: order.order_number });
  } catch (error) { next(error); }
});

function orderDetails(order) {
  const items = db.prepare(
    'SELECT product_id, name, quantity, unit_price_cents FROM order_items WHERE order_id = ?'
  ).all(order.id);
  return {
    id: order.id,
    orderNumber: order.order_number,
    status: order.status,
    paymentStatus: order.payment_status || (order.status === 'paid' ? 'Paid' : 'Pending'),
    deliveryStatus: order.delivery_status || 'Pending',
    totalCents: order.total_cents,
    shipping: JSON.parse(order.shipping_json),
    createdAt: order.created_at,
    items
  };
}

app.get('/api/orders', requireAuth, (req, res) => {
  const orders = db.prepare(
    'SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC'
  ).all(req.user.id).map(orderDetails);
  res.json({ orders });
});

app.get('/api/orders/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid order id.' });
  const order = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(id, req.user.id);
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  res.json({ order: orderDetails(order) });
});

app.get('/api/dashboard', requireAuth, (req, res) => {
  const orders = db.prepare(
    "SELECT * FROM orders WHERE user_id = ? AND status = 'paid' ORDER BY id DESC"
  ).all(req.user.id);
  res.json({
    orderCount: orders.length,
    totalSpentCents: orders.reduce((sum, order) => sum + order.total_cents, 0),
    pendingOrders: orders.filter(order => (order.delivery_status || 'Pending') !== 'Delivered' && (order.delivery_status || 'Pending') !== 'Cancelled').length,
    deliveredOrders: orders.filter(order => order.delivery_status === 'Delivered').length,
    memberSince: req.user.created_at,
    recentOrders: orders.slice(0, 5).map(orderDetails)
  });
});

app.put('/api/profile', requireAuth, (req, res, next) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name || name.length > 80) {
      const error = new Error('Name is required and 80 characters or fewer.');
      error.status = 400;
      throw error;
    }
    db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name, req.user.id);
    res.json({ user: publicUser(db.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(req.user.id)) });
  } catch (error) { next(error); }
});

app.put('/api/profile/password', requireAuth, (req, res, next) => {
  try {
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (newPassword.length < 8 || newPassword.length > 72) {
      const error = new Error('New password must be 8 to 72 characters.');
      error.status = 400;
      throw error;
    }
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
    if (!bcrypt.compareSync(currentPassword, row.password_hash)) {
      const error = new Error('Current password is incorrect.');
      error.status = 401;
      throw error;
    }
    db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?')
      .run(bcrypt.hashSync(newPassword, 12), req.user.id);
    issueSession(res, req.user);
    res.json({ updated: true, otherSessionsRevoked: true });
  } catch (error) { next(error); }
});

app.post('/api/profile/revoke-sessions', requireAuth, (req, res) => {
  db.prepare('UPDATE users SET token_version = token_version + 1 WHERE id = ?').run(req.user.id);
  issueSession(res, req.user);
  res.json({ revoked: true });
});

function validateProduct(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const description = typeof body?.description === 'string' ? body.description.trim() : '';
  const category = typeof body?.category === 'string' ? body.category.trim() : '';
  const priceCents = Number(body?.priceCents);
  const stock = Number(body?.stock);
  const categoryId = body?.categoryId === '' || body?.categoryId == null ? null : Number(body.categoryId);
  const showOnHome = body?.showOnHome === true || body?.showOnHome === 1 || body?.showOnHome === '1';
  const image = typeof body?.image === 'string' ? body.image.trim() : '/assets/placeholder.svg';
  const discountPercent = body?.discountPercent === '' || body?.discountPercent == null ? 0 : Number(body.discountPercent);
  if (!name || name.length > 120 || !description || description.length > 2000 ||
      !category || category.length > 80 || !Number.isInteger(priceCents) || priceCents < 0 ||
      !Number.isInteger(stock) || stock < 0 || image.length > 500 ||
      !Number.isInteger(discountPercent) || discountPercent < 0 || discountPercent > 90 ||
      (categoryId !== null && (!Number.isInteger(categoryId) || categoryId < 1))) {
    const error = new Error('Valid product name, description, category, price, stock and discount (0-90%) are required.');
    error.status = 400;
    throw error;
  }
  return { name, description, category, priceCents, stock, image, categoryId, showOnHome, discountPercent };
}

app.post('/api/admin/uploads/product-image', requireAuth, requireAdmin, (req, res, next) => {
  productUpload.single('image')(req, res, error => {
    if (error) {
      const uploadError = new Error(error.code === 'LIMIT_FILE_SIZE' ? 'Image must be 2 MB or smaller.' : 'Invalid image upload.');
      uploadError.status = 400;
      return next(uploadError);
    }
    if (!req.file) {
      const uploadError = new Error('A JPG, PNG or WebP image is required.');
      uploadError.status = 400;
      return next(uploadError);
    }
    const signatures = {
      jpg: [0xff, 0xd8, 0xff],
      png: [0x89, 0x50, 0x4e, 0x47],
      webp: [0x52, 0x49, 0x46, 0x46]
    };
    const bytes = fs.readFileSync(req.file.path).subarray(0, 12);
    let valid = false;
    if (req.file.mimetype === 'image/jpeg') valid = signatures.jpg.every((byte, index) => bytes[index] === byte);
    if (req.file.mimetype === 'image/png') valid = signatures.png.every((byte, index) => bytes[index] === byte);
    if (req.file.mimetype === 'image/webp') valid = bytes.subarray(0, 4).equals(Buffer.from(signatures.webp)) &&
      bytes.subarray(8, 12).toString() === 'WEBP';
    if (!valid) {
      fs.unlinkSync(req.file.path);
      const uploadError = new Error('Uploaded file contents are not a valid supported image.');
      uploadError.status = 400;
      return next(uploadError);
    }
    res.status(201).json({ url: `/uploads/${req.file.filename}` });
  });
});

app.post('/api/admin/products', requireAuth, requireAdmin, (req, res, next) => {
  try {
    const product = validateProduct(req.body);
    if (product.categoryId) {
      const category = db.prepare('SELECT id, name FROM categories WHERE id=?').get(product.categoryId);
      if (!category) {
        const error = new Error('Selected category not found.');
        error.status = 400;
        throw error;
      }
    }
    const result = db.prepare(
      'INSERT INTO products (name, description, category, category_id, show_on_home, discount_percent, price_cents, stock, image) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(product.name, product.description, product.category, product.categoryId, product.showOnHome ? 1 : 0, product.discountPercent, product.priceCents, product.stock, product.image);
    res.status(201).json({ product: db.prepare('SELECT * FROM products WHERE id = ?').get(result.lastInsertRowid) });
  } catch (error) { next(error); }
});

app.put('/api/admin/products/:id', requireAuth, requireAdmin, (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid product id.' });
    const product = validateProduct(req.body);
    if (product.categoryId) {
      const category = db.prepare('SELECT id FROM categories WHERE id=?').get(product.categoryId);
      if (!category) return res.status(400).json({ error: 'Selected category not found.' });
    }
    const result = db.prepare(
      'UPDATE products SET name=?, description=?, category=?, category_id=?, show_on_home=?, discount_percent=?, price_cents=?, stock=?, image=? WHERE id=?'
    ).run(product.name, product.description, product.category, product.categoryId, product.showOnHome ? 1 : 0, product.discountPercent, product.priceCents, product.stock, product.image, id);
    if (!result.changes) return res.status(404).json({ error: 'Product not found.' });
    syncStockAlerts([id]);
    res.json({ product: db.prepare('SELECT * FROM products WHERE id = ?').get(id) });
  } catch (error) { next(error); }
});

app.delete('/api/admin/products/:id', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid product id.' });
  const result = db.prepare('DELETE FROM products WHERE id = ?').run(id);
  if (!result.changes) return res.status(404).json({ error: 'Product not found.' });
  res.status(204).send();
});

app.patch('/api/admin/products/:id/stock', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const stock = Number(req.body?.stock);
  if (!Number.isInteger(id) || id < 1 || !Number.isInteger(stock) || stock < 0) {
    return res.status(400).json({ error: 'Valid product id and non-negative stock are required.' });
  }
  const result = db.prepare('UPDATE products SET stock = ? WHERE id = ?').run(stock, id);
  if (!result.changes) return res.status(404).json({ error: 'Product not found.' });
  syncStockAlerts([id]);
  res.json({ product: db.prepare('SELECT * FROM products WHERE id = ?').get(id) });
});

app.patch('/api/admin/products/:id/hidden', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || typeof req.body?.hidden !== 'boolean') {
    return res.status(400).json({ error: 'Valid product id and hidden state are required.' });
  }
  const result = db.prepare('UPDATE products SET hidden=? WHERE id=?').run(req.body.hidden ? 1 : 0, id);
  if (!result.changes) return res.status(404).json({ error: 'Product not found.' });
  res.json({ product: db.prepare('SELECT * FROM products WHERE id=?').get(id) });
});

app.post('/api/admin/products/:id/duplicate', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid product id.' });
  const p = db.prepare('SELECT * FROM products WHERE id=?').get(id);
  if (!p) return res.status(404).json({ error: 'Product not found.' });
  const name = `${p.name} (copy)`.slice(0, 120);
  const result = db.prepare(
    'INSERT INTO products (name,description,category,category_id,show_on_home,discount_percent,price_cents,stock,image,hidden) VALUES (?,?,?,?,?,?,?,?,?,0)'
  ).run(name, p.description, p.category, p.category_id, p.show_on_home, p.discount_percent, p.price_cents, p.stock, p.image);
  res.status(201).json({ product: db.prepare('SELECT * FROM products WHERE id=?').get(result.lastInsertRowid) });
});

app.post('/api/admin/products/bulk', requireAuth, requireAdmin, (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? [...new Set(req.body.ids.map(Number))].filter(id => Number.isInteger(id) && id > 0) : [];
  const action = req.body?.action;
  if (!ids.length || !['delete', 'discount', 'hide', 'show', 'duplicate'].includes(action)) {
    return res.status(400).json({ error: 'Valid product ids and action are required.' });
  }
  let discountPercent;
  if (action === 'discount') {
    discountPercent = Number(req.body?.discountPercent);
    if (!Number.isInteger(discountPercent) || discountPercent < 0 || discountPercent > 90) {
      return res.status(400).json({ error: 'Discount must be a whole number from 0 to 90.' });
    }
  }
  const placeholders = ids.map(() => '?').join(',');
  const run = db.transaction(() => {
    if (action === 'delete') return db.prepare(`DELETE FROM products WHERE id IN (${placeholders})`).run(...ids).changes;
    if (action === 'discount') return db.prepare(`UPDATE products SET discount_percent=? WHERE id IN (${placeholders})`).run(discountPercent, ...ids).changes;
    if (action === 'hide') return db.prepare(`UPDATE products SET hidden=1 WHERE id IN (${placeholders})`).run(...ids).changes;
    if (action === 'show') return db.prepare(`UPDATE products SET hidden=0 WHERE id IN (${placeholders})`).run(...ids).changes;
    if (action === 'duplicate') {
      const select = db.prepare('SELECT * FROM products WHERE id=?');
      const insert = db.prepare(
        'INSERT INTO products (name,description,category,category_id,show_on_home,discount_percent,price_cents,stock,image,hidden) VALUES (?,?,?,?,?,?,?,?,?,0)'
      );
      let count = 0;
      for (const id of ids) {
        const p = select.get(id);
        if (!p) continue;
        insert.run(`${p.name} (copy)`.slice(0, 120), p.description, p.category, p.category_id, p.show_on_home, p.discount_percent, p.price_cents, p.stock, p.image);
        count++;
      }
      return count;
    }
  });
  res.json({ affected: run() });
});

app.get('/api/admin/analytics', requireAuth, requireAdmin, (req, res) => {
  const days = Number(req.query.days) === 30 ? 30 : 7;
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - (days - 1));
  const paid = db.prepare("SELECT created_at, total_cents FROM orders WHERE status = 'paid'").all();
  const buckets = Array.from({ length: days }, (_, i) => {
    const d = new Date(start.getTime() + i * 86400000);
    return { date: d.toISOString().slice(0, 10), label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }), revenue: 0, orders: 0 };
  });
  const byDate = Object.fromEntries(buckets.map(b => [b.date, b]));
  paid.forEach(o => {
    const b = byDate[o.created_at.slice(0, 10)];
    if (b) { b.revenue += o.total_cents; b.orders += 1; }
  });
  const bestSellers = db.prepare(`
    SELECT p.id, p.name, p.image, COALESCE(SUM(oi.quantity), 0) AS qty, COALESCE(SUM(oi.unit_price_cents * oi.quantity), 0) AS revenue
    FROM products p JOIN order_items oi ON oi.product_id = p.id JOIN orders o ON o.id = oi.order_id
    WHERE o.status = 'paid' GROUP BY p.id ORDER BY qty DESC, revenue DESC LIMIT 5
  `).all();
  const lowStock = db.prepare('SELECT id, name, image, stock FROM products WHERE stock <= 5 ORDER BY stock ASC, name ASC').all();
  const recentReviews = db.prepare(`
    SELECT r.id, r.rating, r.comment, r.hidden, r.created_at, u.name AS author, p.name AS product_name
    FROM reviews r JOIN users u ON u.id = r.user_id JOIN products p ON p.id = r.product_id
    ORDER BY r.id DESC LIMIT 5
  `).all().map(r => ({
    id: r.id, rating: r.rating, comment: r.comment, hidden: Boolean(r.hidden),
    createdAt: r.created_at, author: r.author, productName: r.product_name
  }));
  res.json({ days, sales: buckets, bestSellers, lowStock, recentReviews });
});

app.get('/api/admin/alerts', requireAuth, requireAdmin, (req, res) => {
  const alerts = db.prepare(
    'SELECT id, product_id, product_name, type, message, created_at FROM stock_alerts WHERE dismissed_at IS NULL ORDER BY id DESC LIMIT 50'
  ).all().map(a => ({
    id: a.id, productId: a.product_id, productName: a.product_name, type: a.type,
    message: a.message, createdAt: a.created_at
  }));
  const soldOut = alerts.filter(a => a.type === 'sold_out').length;
  res.json({ alerts, count: alerts.length, soldOut });
});

app.post('/api/admin/alerts/:id/dismiss', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Valid alert id is required.' });
  const result = db.prepare('UPDATE stock_alerts SET dismissed_at = ? WHERE id = ? AND dismissed_at IS NULL')
    .run(new Date().toISOString(), id);
  if (!result.changes) return res.status(404).json({ error: 'Alert not found.' });
  res.status(204).send();
});

app.post('/api/admin/alerts/dismiss-all', requireAuth, requireAdmin, (req, res) => {
  db.prepare('UPDATE stock_alerts SET dismissed_at = ? WHERE dismissed_at IS NULL').run(new Date().toISOString());
  res.status(204).send();
});

app.get('/api/admin/customers', requireAuth, requireAdmin, (req, res) => {
  const customers = db.prepare("SELECT id, name, email, role, created_at, blocked FROM users WHERE role = 'user' ORDER BY id DESC").all().map(u => {
    const stats = db.prepare(`
      SELECT COUNT(*) AS order_count, COALESCE(SUM(total_cents), 0) AS spent
      FROM orders WHERE user_id = ? AND status = 'paid'
    `).get(u.id);
    return {
      id: u.id, name: u.name, email: u.email, createdAt: u.created_at,
      blocked: Boolean(u.blocked), orderCount: stats.order_count, totalSpentCents: stats.spent
    };
  });
  res.json({ customers });
});

app.patch('/api/admin/users/:id/blocked', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || typeof req.body?.blocked !== 'boolean') {
    return res.status(400).json({ error: 'Valid user id and blocked state are required.' });
  }
  if (id === req.user.id) return res.status(400).json({ error: 'You cannot block your own account.' });
  const result = db.prepare('UPDATE users SET blocked=? WHERE id=? AND role != ?').run(req.body.blocked ? 1 : 0, id, 'admin');
  if (!result.changes) return res.status(404).json({ error: 'Customer not found.' });
  res.json({ user: db.prepare('SELECT id, name, blocked FROM users WHERE id=?').get(id) });
});

app.delete('/api/admin/users/:id', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Valid user id is required.' });
  if (id === req.user.id) return res.status(400).json({ error: 'You cannot delete your own account.' });
  const user = db.prepare('SELECT id, role FROM users WHERE id=?').get(id);
  if (!user) return res.status(404).json({ error: 'Customer not found.' });
  if (user.role === 'admin') return res.status(400).json({ error: 'Administrator accounts cannot be deleted.' });
  db.transaction(() => {
    db.prepare('DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE user_id=?)').run(id);
    db.prepare('DELETE FROM orders WHERE user_id=?').run(id);
    db.prepare('DELETE FROM cart_items WHERE user_id=?').run(id);
    db.prepare('DELETE FROM reviews WHERE user_id=?').run(id);
    db.prepare('DELETE FROM users WHERE id=?').run(id);
  })();
  res.status(204).send();
});

app.get('/api/admin/orders/export.csv', requireAuth, requireAdmin, (req, res) => {
  const orders = db.prepare(
    'SELECT o.*, u.name AS customer_name, u.email AS customer_email FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.id DESC'
  ).all().map(orderDetailsWithCustomer);
  const escape = value => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const rows = [['Order', 'Date', 'Customer', 'Email', 'Payment', 'Delivery', 'Items', 'Total (USD)'].map(escape).join(',')];
  orders.forEach(o => rows.push([
    o.orderNumber, o.createdAt, o.customerName, o.customerEmail, o.paymentStatus, o.deliveryStatus,
    o.items.map(i => `${i.name} x${i.quantity}`).join('; '), (o.totalCents / 100).toFixed(2)
  ].map(escape).join(',')));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="orders.csv"');
  res.send(rows.join('\n'));
});

function orderDetailsWithCustomer(order) {
  return { ...orderDetails(order), customerName: order.customer_name, customerEmail: order.customer_email };
}

app.use(express.static(path.join(__dirname, 'public')));

app.use('/api', (req, res) => res.status(404).json({ error: 'API endpoint not found.' }));

app.use((req, res) => res.status(404).sendFile(path.join(__dirname, 'public', '404.html')));

app.use((error, req, res, next) => {
  const status = Number.isInteger(error.status) ? error.status : 500;
  if (status === 500) console.error(error);
  res.status(status).json({ error: status === 500 ? 'Internal server error.' : error.message });
});

app.listen(PORT, () => console.log(`Store Stage D server running at http://localhost:${PORT}`));
