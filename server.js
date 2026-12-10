// CampusDoodh - Hosting Version
// Node + Express, plain HTML/CSS/JS frontend in /public
// Data: MongoDB if MONGODB_URI set, otherwise local JSON file data/db.json
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const webpush = require('web-push');

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'DEV-SECRET-CHANGE-ME-campusdoodh'; // DEV DEFAULT - set JWT_SECRET in production!
const MONGODB_URI = process.env.MONGODB_URI || '';

const ROSTER = ['Satyam', 'Aryan', 'Vedant', 'Ansh', 'Shubham', 'Rohit', 'Divyanshu', 'Abhay', 'Sudhanshu', 'Alok'];
const ANCHOR = '2026-12-06'; // Satyam day 1
const DEFAULT_SETTINGS = { prices: { fullCream: 35, toned: 30, banana: 10, bread: 30, dahi: 10 }, qrUrl: null, upiId: '', payeeName: 'CampusDoodh', notice: '' };
function normalizeSettings(s) {
  s = s || {};
  return {
    prices: { ...DEFAULT_SETTINGS.prices, ...(s.prices || {}) },
    // QR image database me base64 (qrData) ki tarah save hoti hai taaki Render ke
    // restart/redeploy par file delete hone se QR gayab na ho. Purani file-wali
    // qrUrl bhi fallback ke roop me chalti rahegi.
    qrUrl: s.qrData || s.qrUrl || null,
    qrData: s.qrData || null,
    upiId: String(s.upiId || '').trim(),
    payeeName: String(s.payeeName || '').trim() || 'CampusDoodh',
    notice: String(s.notice || '').slice(0, 300),
    milkArrived: (s.milkArrived && s.milkArrived.date) ? { date: String(s.milkArrived.date), by: String(s.milkArrived.by || ''), at: String(s.milkArrived.at || '') } : null,
    vapidPublic: s.vapidPublic || null,
    vapidPrivate: s.vapidPrivate || null
  };
}
function publicSettings(s) { const { qrData, vapidPrivate, ...rest } = s; return rest; }

// ---------- Date helpers (Asia/Kolkata) ----------
function istNow() {
  return new Date(Date.now() + 5.5 * 60 * 60 * 1000); // treat shifted UTC as IST wall clock
}
function istDateStr(d) {
  const x = d || istNow();
  return x.toISOString().slice(0, 10);
}
function istHourMinute() {
  const n = istNow();
  return n.getUTCHours() * 60 + n.getUTCMinutes();
}
function daysFromStr(s) { return Math.floor(Date.UTC(+s.slice(0,4), +s.slice(5,7)-1, +s.slice(8,10)) / 86400000); }
function scheduledIndex(dateStr) {
  const diff = daysFromStr(dateStr) - daysFromStr(ANCHOR);
  return ((diff % ROSTER.length) + ROSTER.length) % ROSTER.length;
}
function firstName(name) { return String(name || '').trim().split(/\s+/)[0].toLowerCase(); }
function rosterMatch(name) {
  const fn = firstName(name);
  const m = ROSTER.find(r => r.toLowerCase() === fn) || null;
  // Divyanshu naam ke aur students bhi ho sakte hain — ₹1 fee / leave sirf
  // Divyanshu Kumar Singh ko milega, isliye uske liye full naam match zaroori hai.
  if (m === 'Divyanshu') {
    const full = String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    return full === 'divyanshu kumar singh' ? m : null;
  }
  return m;
}
function isAbhinav(name) {
  const n = String(name || '').trim().toLowerCase();
  return n === 'abhinav' || n === 'abhinav kumar';
}
function feeFor(user) {
  // Admin ne approval ke time / baad me custom fee set kiya hai toh wahi lagega
  if (typeof user.customFee === 'number' && user.customFee >= 0) return user.customFee;
  if (user.role === 'admin' || isAbhinav(user.name) || rosterMatch(user.name)) return 1;
  return 5;
}

// ---------- Data layer ----------
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
let mongo = null; // { users, orders, leaves, settings } collections
let mem = null;   // JSON fallback object

function emptyDb() { return { users: [], orders: [], leaves: [], settings: null }; }
function loadJson() {
  if (mem) return mem;
  try { mem = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { mem = emptyDb(); }
  if (!Array.isArray(mem.users)) mem = emptyDb();
  return mem;
}
function saveJson() { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(DB_FILE, JSON.stringify(mem, null, 2)); }

async function initData() {
  if (MONGODB_URI) {
    const { MongoClient } = require('mongodb');
    const client = new MongoClient(MONGODB_URI);
    await client.connect();
    const db = client.db();
    mongo = { users: db.collection('users'), orders: db.collection('orders'), leaves: db.collection('leaves'), settings: db.collection('settings'), pushsubs: db.collection('pushsubs'), resets: db.collection('resets') };
    console.log('Connected to MongoDB');
  } else {
    loadJson(); saveJson();
    console.log('Using local JSON file: data/db.json');
  }
}
// Generic helpers: each collection is treated as array of docs with string `id`
const store = {
  async all(coll) {
    if (mongo) return mongo[coll].find({}).toArray().then(r => r.map(({_id, ...rest}) => rest));
    return loadJson()[coll] ? [...loadJson()[coll]] : [];
  },
  async insert(coll, doc) {
    if (mongo) { await mongo[coll].insertOne({ ...doc }); return doc; }
    const db = loadJson(); if (!db[coll]) db[coll] = []; db[coll].push(doc); saveJson(); return doc;
  },
  async update(coll, id, patch) {
    if (mongo) { await mongo[coll].updateOne({ id }, { $set: patch }); return; }
    const db = loadJson(); const it = (db[coll]||[]).find(x => x.id === id); if (it) Object.assign(it, patch); saveJson();
  },
  async remove(coll, id) {
    if (mongo) { await mongo[coll].deleteOne({ id }); return; }
    const db = loadJson(); db[coll] = (db[coll]||[]).filter(x => x.id !== id); saveJson();
  },
  async getSettings() {
    if (mongo) { const s = await mongo.settings.findOne({ id: 'main' }); return normalizeSettings(s); }
    return normalizeSettings(loadJson().settings);
  },
  async saveSettings(s) {
    const clean = normalizeSettings(s);
    if (mongo) { await mongo.settings.updateOne({ id: 'main' }, { $set: { id: 'main', ...clean } }, { upsert: true }); return; }
    const db = loadJson(); db.settings = clean; saveJson();
  }
};

// ---------- Duty logic ----------
async function dutyFor(dateStr) {
  const leaves = await store.all('leaves');
  const onLeave = new Set(leaves.filter(l => l.date === dateStr).map(l => l.memberName));
  const sIdx = scheduledIndex(dateStr);
  const scheduled = ROSTER[sIdx];
  let allotted = null, idx = sIdx;
  for (let i = 0; i < ROSTER.length; i++) {
    const cand = ROSTER[(sIdx + i) % ROSTER.length];
    if (!onLeave.has(cand)) { allotted = cand; idx = (sIdx + i) % ROSTER.length; break; }
  }
  const st = await store.getSettings();
  const arrived = st.milkArrived && st.milkArrived.date === dateStr ? st.milkArrived : null;
  return { date: dateStr, scheduled, allotted, scheduledOnLeave: onLeave.has(scheduled), passedOver: allotted !== scheduled, arrived };
}

// ---------- App ----------
const app = express();
app.use(express.json());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use(express.static(path.join(__dirname, 'public')));

const imgFilter = (req, file, cb) => {
  if (/^image\/(png|jpe?g|webp|gif)$/.test(file.mimetype)) cb(null, true);
  else cb(new Error('Sirf image file chalegi (PNG/JPG/WebP)'));
};
const upload = multer({ storage: multer.diskStorage({
  destination: path.join(__dirname, 'uploads'),
  filename: (req, file, cb) => cb(null, Date.now() + '-' + crypto.randomBytes(6).toString('hex') + path.extname(file.originalname).toLowerCase())
}), fileFilter: imgFilter, limits: { fileSize: 5 * 1024 * 1024 } });
// QR ke liye memory storage — file disk par nahi, database me base64 banke save hogi
const uploadMem = multer({ storage: multer.memoryStorage(), fileFilter: imgFilter, limits: { fileSize: 5 * 1024 * 1024 } });

function auth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Login required hai' });
  try { req.auth = jwt.verify(token, JWT_SECRET); next(); } catch { return res.status(401).json({ error: 'Session expire ho gaya, dobara login karo' }); }
}
async function currentUser(req, res, next) {
  const users = await store.all('users');
  req.user = users.find(u => u.id === req.auth.id);
  if (!req.user) return res.status(401).json({ error: 'User nahi mila' });
  next();
}
function needApproved(req, res, next) {
  if (req.user.status !== 'approved') return res.status(403).json({ error: 'Account abhi approved nahi hai' });
  next();
}
function needAdmin(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Sirf Admin ke liye hai' });
  next();
}
function publicUser(u) { return { id: u.id, name: u.name, email: u.email, role: u.role, status: u.status, fee: feeFor(u), customFee: typeof u.customFee === 'number' ? u.customFee : null, rosterName: rosterMatch(u.name) }; }

// Register / Login
app.post('/api/register', async (req, res) => {
  const { name, email, password } = req.body || {};
  const em = String(email || '').trim().toLowerCase();
  if (!name || !em || !password) return res.status(400).json({ error: 'Naam, email aur password teeno chahiye' });
  if (!em.endsWith('@glbajajgroup.org')) return res.status(400).json({ error: 'Sirf @glbajajgroup.org wali college email chalegi' });
  if (String(password).length < 6) return res.status(400).json({ error: 'Password kam se kam 6 character ka rakho' });
  const users = await store.all('users');
  if (users.some(u => u.email === em)) return res.status(400).json({ error: 'Is email se account pehle se bana hai, login karo' });
  const isFirst = users.length === 0;
  const user = { id: crypto.randomUUID(), name: String(name).trim(), email: em, passwordHash: bcrypt.hashSync(password, 10), role: isFirst ? 'admin' : 'user', status: isFirst ? 'approved' : 'pending', createdAt: new Date().toISOString() };
  await store.insert('users', user);
  const token = jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, user: publicUser(user) });
});
// Password badalna (login ke baad, purana password chahiye)
app.post('/api/change-password', auth, currentUser, async (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  if (!oldPassword || !newPassword) return res.status(400).json({ error: 'Purana aur naya dono password chahiye' });
  if (String(newPassword).length < 6) return res.status(400).json({ error: 'Naya password kam se kam 6 character ka rakho' });
  if (!bcrypt.compareSync(String(oldPassword), req.user.passwordHash)) return res.status(400).json({ error: 'Purana password galat hai' });
  await store.update('users', req.user.id, { passwordHash: bcrypt.hashSync(String(newPassword), 10) });
  res.json({ ok: true });
});
// Forgot Password: student request bhejta hai, Admin approve karke temporary
// password deta hai (email OTP ka setup nahi hai, campus group me admin sabko
// personally jaanta hai — isliye ye tareeka rakha hai).
app.post('/api/forgot-password', async (req, res) => {
  const em = String((req.body || {}).email || '').trim().toLowerCase();
  if (!em) return res.status(400).json({ error: 'Email daalo' });
  const users = await store.all('users');
  const user = users.find(u => u.email === em);
  if (!user) return res.status(404).json({ error: 'Is email se koi account nahi hai — pehle Register karo' });
  const existing = await store.all('resets');
  if (existing.some(r => r.userId === user.id && r.status === 'pending')) return res.json({ ok: true, already: true });
  await store.insert('resets', { id: crypto.randomUUID(), userId: user.id, name: user.name, email: user.email, status: 'pending', createdAt: new Date().toISOString() });
  res.json({ ok: true });
});
app.get('/api/admin/resets', auth, currentUser, needAdmin, async (req, res) => {
  const all = await store.all('resets');
  res.json(all.filter(r => r.status === 'pending').sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
});
app.post('/api/admin/resets/:id/approve', auth, currentUser, needAdmin, async (req, res) => {
  const all = await store.all('resets');
  const r = all.find(x => x.id === req.params.id && x.status === 'pending');
  if (!r) return res.status(404).json({ error: 'Request nahi mili' });
  const temp = 'CD@' + crypto.randomInt(100000, 999999);
  await store.update('users', r.userId, { passwordHash: bcrypt.hashSync(temp, 10) });
  await store.update('resets', r.id, { status: 'done' });
  res.json({ ok: true, tempPassword: temp, name: r.name });
});
app.post('/api/admin/resets/:id/reject', auth, currentUser, needAdmin, async (req, res) => {
  await store.remove('resets', req.params.id);
  res.json({ ok: true });
});
// Backup admin banana / hatana (admin khud apna role nahi badal sakta)
app.post('/api/admin/users/:id/role', auth, currentUser, needAdmin, async (req, res) => {
  const users = await store.all('users');
  const target = users.find(u => u.id === req.params.id);
  if (!target) return res.status(404).json({ error: 'User nahi mila' });
  if (target.id === req.user.id) return res.status(400).json({ error: 'Apna khud ka role nahi badal sakte' });
  const role = req.body && req.body.role === 'admin' ? 'admin' : 'user';
  await store.update('users', target.id, { role });
  res.json({ ok: true, role });
});
app.post('/api/login', async (req, res) => {
  const { email, password } = req.body || {};
  const em = String(email || '').trim().toLowerCase();
  const users = await store.all('users');
  const user = users.find(u => u.email === em);
  if (!user || !bcrypt.compareSync(String(password || ''), user.passwordHash)) return res.status(401).json({ error: 'Email ya password galat hai' });
  if (user.status === 'rejected') return res.status(403).json({ error: 'Ye account reject ho chuka hai, Admin se baat karo' });
  if (user.status === 'blocked') return res.status(403).json({ error: 'Ye account block hai, Admin se baat karo' });
  const token = jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, user: publicUser(user) });
});
app.get('/api/me', auth, currentUser, (req, res) => res.json({ user: publicUser(req.user) }));

// Settings (public read: prices + QR)
app.get('/api/settings', async (req, res) => res.json(publicSettings(await store.getSettings())));

// Duty
app.get('/api/duty', async (req, res) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : istDateStr();
  res.json(await dutyFor(date));
});
app.get('/api/duty/week', async (req, res) => {
  const out = [];
  const base = istNow();
  for (let i = 0; i < 7; i++) { const d = new Date(base); d.setUTCDate(d.getUTCDate() + i); out.push(await dutyFor(istDateStr(d))); }
  res.json(out);
});

// Orders
app.post('/api/orders', auth, currentUser, needApproved, upload.single('screenshot'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Payment screenshot mandatory hai' });
  if (istHourMinute() >= 16 * 60) return res.status(400).json({ error: 'Aaj ka order band ho gaya hai (4:00 PM cutoff)' });
  let items;
  try { items = JSON.parse(req.body.items || '{}'); } catch { return res.status(400).json({ error: 'Order items galat hain' }); }
  const q = k => Math.max(0, Math.min(99, parseInt(items[k] || 0, 10) || 0));
  const order = { fullCream: q('fullCream'), toned: q('toned'), banana: q('banana'), bread: q('bread'), dahi: q('dahi') };
  if (order.fullCream + order.toned + order.banana + order.bread + order.dahi === 0) return res.status(400).json({ error: 'Kam se kam 1 item select karo' });
  const today = istDateStr();
  const all = await store.all('orders');
  const myToday = all.filter(o => o.userId === req.user.id && o.date === today && o.status !== 'cancelled');
  const milkAlready = myToday.reduce((s, o) => s + o.items.fullCream + o.items.toned, 0);
  if (milkAlready + order.fullCream + order.toned > 2) return res.status(400).json({ error: 'Ek din me max 2 milk units (1 litre) hi milenge' });
  const s = await store.getSettings();
  const subtotal = order.fullCream * s.prices.fullCream + order.toned * s.prices.toned + order.banana * s.prices.banana + order.bread * s.prices.bread + order.dahi * s.prices.dahi;
  const fee = feeFor(req.user);
  const doc = { id: crypto.randomUUID(), userId: req.user.id, studentName: req.user.name, studentEmail: req.user.email, date: today, items: order, subtotal, fee, total: subtotal + fee, paid: false, status: 'active', screenshot: '/uploads/' + req.file.filename, createdAt: new Date().toISOString() };
  await store.insert('orders', doc);
  res.json({ order: doc });
});
app.get('/api/my-orders', auth, currentUser, async (req, res) => {
  const all = await store.all('orders');
  res.json(all.filter(o => o.userId === req.user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
});

// Leaves
app.get('/api/leaves', async (req, res) => {
  const all = await store.all('leaves');
  res.json(all.sort((a, b) => a.date.localeCompare(b.date)));
});
app.post('/api/leaves', auth, currentUser, needApproved, async (req, res) => {
  const member = rosterMatch(req.user.name);
  if (!member && req.user.role !== 'admin') return res.status(403).json({ error: 'Leave sirf duty roster wale members daal sakte hain' });
  const dates = Array.isArray(req.body.dates) ? req.body.dates : [req.body.date];
  const clean = dates.filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d || ''));
  if (!clean.length) return res.status(400).json({ error: 'Leave ki date select karo' });
  const memberName = req.user.role === 'admin' && req.body.memberName && ROSTER.includes(req.body.memberName) ? req.body.memberName : member;
  if (!memberName) return res.status(400).json({ error: 'Member select karo' });
  const existing = await store.all('leaves');
  const created = [];
  for (const date of clean) {
    if (existing.some(l => l.date === date && l.memberName === memberName)) continue;
    const doc = { id: crypto.randomUUID(), memberName, userId: req.user.id, date, reason: String(req.body.reason || '').slice(0, 200), createdAt: new Date().toISOString() };
    await store.insert('leaves', doc); created.push(doc);
  }
  res.json({ created });
});
app.delete('/api/leaves/:id', auth, currentUser, needApproved, async (req, res) => {
  const all = await store.all('leaves');
  const leave = all.find(l => l.id === req.params.id);
  if (!leave) return res.status(404).json({ error: 'Leave nahi mili' });
  if (req.user.role !== 'admin' && leave.userId !== req.user.id) return res.status(403).json({ error: 'Tum sirf apni leave cancel kar sakte ho' });
  await store.remove('leaves', leave.id);
  res.json({ ok: true });
});

// Admin
app.get('/api/admin/users', auth, currentUser, needAdmin, async (req, res) => {
  const users = await store.all('users');
  res.json(users.map(publicUser));
});
// Admin kisi bhi user ka custom order fee set / clear kar sakta hai.
// fee = number (0 ya zyada) -> wahi fee lagega. fee = null/'' -> default rule (roster ₹1, baaki ₹5).
app.post('/api/admin/users/:id/setfee', auth, currentUser, needAdmin, async (req, res) => {
  const users = await store.all('users');
  const target = users.find(u => u.id === req.params.id);
  if (!target) return res.status(404).json({ error: 'User nahi mila' });
  const raw = req.body ? req.body.fee : undefined;
  if (raw === null || raw === '' || raw === undefined) {
    await store.update('users', target.id, { customFee: null });
    return res.json({ ok: true, fee: feeFor({ ...target, customFee: null }) });
  }
  const n = Number(raw);
  if (isNaN(n) || n < 0 || n > 1000) return res.status(400).json({ error: 'Fee 0 se 1000 ke beech ka number rakho' });
  await store.update('users', target.id, { customFee: n });
  res.json({ ok: true, fee: n });
});
app.post('/api/admin/users/:id/:action', auth, currentUser, needAdmin, async (req, res) => {
  const map = { approve: 'approved', reject: 'rejected', block: 'blocked', unblock: 'approved' };
  const st = map[req.params.action];
  if (!st) return res.status(400).json({ error: 'Galat action' });
  const users = await store.all('users');
  const target = users.find(u => u.id === req.params.id);
  if (!target) return res.status(404).json({ error: 'User nahi mila' });
  if (target.role === 'admin' && st !== 'approved') return res.status(400).json({ error: 'Admin ko block/reject nahi kar sakte' });
  const patch = { status: st };
  // Approval ke time Admin fee select kar sakta hai (e.g. 1, 5, ya koi bhi amount)
  if (req.params.action === 'approve' && req.body && req.body.fee !== undefined && req.body.fee !== '' && req.body.fee !== null) {
    const n = Number(req.body.fee);
    if (isNaN(n) || n < 0 || n > 1000) return res.status(400).json({ error: 'Fee 0 se 1000 ke beech ka number rakho' });
    patch.customFee = n;
  }
  await store.update('users', target.id, patch);
  res.json({ ok: true });
});
app.get('/api/admin/orders', auth, currentUser, needAdmin, async (req, res) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : istDateStr();
  const all = await store.all('orders');
  res.json(all.filter(o => o.date === date).sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
});
// Khata / Payment tracking: order ko paid/unpaid mark karna
app.post('/api/admin/orders/:id/paid', auth, currentUser, needAdmin, async (req, res) => {
  const all = await store.all('orders');
  const target = all.find(o => o.id === req.params.id);
  if (!target) return res.status(404).json({ error: 'Order nahi mila' });
  const paid = !!(req.body && req.body.paid);
  await store.update('orders', target.id, { paid });
  res.json({ ok: true, paid });
});
// Order reject/cancel: payment nahi aaya toh admin order cancel kar sakta hai.
// Cancelled order totals, khata, duty collection aur milk-cap — har jagah se bahar ho jata hai.
app.post('/api/admin/orders/:id/reject', auth, currentUser, needAdmin, async (req, res) => {
  const all = await store.all('orders');
  const target = all.find(o => o.id === req.params.id);
  if (!target) return res.status(404).json({ error: 'Order nahi mila' });
  const cancelled = !!(req.body && req.body.cancelled);
  await store.update('orders', target.id, { status: cancelled ? 'cancelled' : 'active' });
  res.json({ ok: true, status: cancelled ? 'cancelled' : 'active' });
});
// Khata: saare unpaid orders, student-wise summary ke saath
app.get('/api/admin/khata', auth, currentUser, needAdmin, async (req, res) => {
  const all = await store.all('orders');
  const unpaid = all.filter(o => !o.paid && o.status !== 'cancelled').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const byStudent = {};
  for (const o of unpaid) {
    const k = o.studentName || 'Unknown';
    if (!byStudent[k]) byStudent[k] = { name: k, orders: 0, total: 0 };
    byStudent[k].orders += 1; byStudent[k].total += o.total || 0;
  }
  res.json({
    totalBaki: unpaid.reduce((s, o) => s + (o.total || 0), 0),
    count: unpaid.length,
    students: Object.values(byStudent).sort((a, b) => b.total - a.total),
    orders: unpaid.slice(0, 100)
  });
});
app.get('/api/admin/totals', auth, currentUser, needAdmin, async (req, res) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : istDateStr();
  const all = await store.all('orders');
  const todays = all.filter(o => o.date === date && o.status !== 'cancelled');
  const sum = k => todays.reduce((s, o) => s + (o.items[k] || 0), 0);
  const bananaUnits = sum('banana');
  res.json({ date, fullCream: sum('fullCream'), toned: sum('toned'), bananaUnits, bananaKg: bananaUnits * 0.5, bread: sum('bread'), dahi: sum('dahi'), orderCount: todays.length, totalValue: todays.reduce((s, o) => s + o.total, 0), duty: await dutyFor(date) });
});
// Duty member ke liye: aaj ka collection total (My Orders section me dikhta hai)
// Sirf wahi member dekh sakta hai jiski aaj duty allot hui hai (leave-adjusted).
app.get('/api/duty/collection', auth, currentUser, needApproved, async (req, res) => {
  const date = istDateStr();
  const duty = await dutyFor(date);
  const mine = rosterMatch(req.user.name);
  const isDuty = !!(duty.allotted && mine && mine === duty.allotted);
  if (!isDuty) return res.json({ isDuty: false, allotted: duty.allotted, date });
  const all = await store.all('orders');
  const todays = all.filter(o => o.date === date && o.status !== 'cancelled').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const sum = k => todays.reduce((s, o) => s + (o.items[k] || 0), 0);
  const bananaUnits = sum('banana');
  res.json({
    isDuty: true, date, duty,
    totals: { fullCream: sum('fullCream'), toned: sum('toned'), bananaUnits, bananaKg: bananaUnits * 0.5, bread: sum('bread'), dahi: sum('dahi'), orderCount: todays.length, totalValue: todays.reduce((s, o) => s + o.total, 0) },
    orders: todays.map(o => ({ studentName: o.studentName, items: o.items, total: o.total, paid: !!o.paid }))
  });
});
// "Doodh Aa Gaya" — aaj ka duty member (ya admin) mark karta hai ki doodh aa gaya.
// Mark hote hi sab students ko app me banner dikhta hai + subscribed phones par push jata hai.
async function arrivedGuard(req, res) {
  const date = istDateStr();
  const duty = await dutyFor(date);
  const mine = rosterMatch(req.user.name);
  const isDuty = !!(duty.allotted && mine && mine === duty.allotted);
  if (!isDuty && req.user.role !== 'admin') { res.status(403).json({ error: 'Sirf aaj ke duty member (ya admin) hi ye kar sakte hain' }); return null; }
  return date;
}
app.post('/api/duty/arrived', auth, currentUser, needApproved, async (req, res) => {
  const date = await arrivedGuard(req, res); if (!date) return;
  const s = await store.getSettings();
  if (s.milkArrived && s.milkArrived.date === date) return res.json({ ok: true, arrived: s.milkArrived, already: true });
  const at = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date());
  s.milkArrived = { date, by: req.user.name, at };
  await store.saveSettings(s);
  sendPushAll('🥛 Doodh Aa Gaya!', `${req.user.name} doodh le aaye hain — apna order collect kar lo.`);
  res.json({ ok: true, arrived: s.milkArrived });
});
app.post('/api/duty/arrived/undo', auth, currentUser, needApproved, async (req, res) => {
  const date = await arrivedGuard(req, res); if (!date) return;
  const s = await store.getSettings();
  if (s.milkArrived && s.milkArrived.date === date) { s.milkArrived = null; await store.saveSettings(s); }
  res.json({ ok: true });
});
app.put('/api/admin/settings', auth, currentUser, needAdmin, async (req, res) => {
  const s = await store.getSettings();
  const p = req.body.prices || {};
  for (const k of ['fullCream', 'toned', 'banana', 'bread', 'dahi']) if (p[k] !== undefined && !isNaN(+p[k]) && +p[k] >= 0) s.prices[k] = +p[k];
  if (req.body.upiId !== undefined) {
    const upi = String(req.body.upiId || '').trim();
    if (upi && !/^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9]{2,}$/.test(upi)) return res.status(400).json({ error: 'UPI ID galat lag raha hai (e.g. 98xxxxxx@paytm)' });
    s.upiId = upi;
  }
  if (req.body.payeeName !== undefined) s.payeeName = String(req.body.payeeName || '').trim().slice(0, 50) || 'CampusDoodh';
  if (req.body.notice !== undefined) s.notice = String(req.body.notice || '').trim().slice(0, 300);
  await store.saveSettings(s);
  res.json(publicSettings(await store.getSettings()));
  // Naya notice laga hai toh sab subscribed phones par notification bhej do
  // (response ke baad, background me — admin ko wait nahi karna padta).
  if (req.body.notice !== undefined && s.notice) sendPushAll('📢 CampusDoodh Notice', s.notice);
});
app.post('/api/admin/qr', auth, currentUser, needAdmin, uploadMem.single('qr'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'QR image select karo' });
  const s = await store.getSettings();
  // QR ko database me data-URI ki tarah save karo — Render ki disk temporary hai,
  // restart/redeploy par wahan ki files udd jaati hain, database wali nahi udti.
  s.qrData = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;
  s.qrUrl = s.qrData;
  await store.saveSettings(s);
  res.json(publicSettings(await store.getSettings()));
});

// WhatsApp report
app.get('/api/report', auth, currentUser, needAdmin, async (req, res) => {
  const date = istDateStr();
  const all = await store.all('orders');
  const todays = all.filter(o => o.date === date && o.status !== 'cancelled');
  const sum = k => todays.reduce((s2, o) => s2 + (o.items[k] || 0), 0);
  const bu = sum('banana');
  const duty = await dutyFor(date);
  const text = [
    `*CampusDoodh - Aaj ka Report (${date})*`,
    `Full Cream Milk: ${sum('fullCream')} x 500ml`,
    `Toned Milk: ${sum('toned')} x 500ml`,
    `Kela: ${bu} aadha kg (kul ${bu * 0.5} kg)`,
    `Bread: ${sum('bread')} packet`,
    `Dahi: ${sum('dahi')} packet`,
    `Total Orders: ${todays.length}`,
    `Total Amount: Rs ${todays.reduce((s2, o) => s2 + o.total, 0)}`,
    `Paid: ${todays.filter(o => o.paid).length} orders (Rs ${todays.filter(o => o.paid).reduce((s2, o) => s2 + o.total, 0)})`,
    `Payment Baki: ${todays.filter(o => !o.paid).length} orders (Rs ${todays.filter(o => !o.paid).reduce((s2, o) => s2 + o.total, 0)})`,
    `Aaj doodh layenge: ${duty.allotted || '-'}`
  ].join('\n');
  res.json({ text, duty });
});

app.get('/api/push/key', async (req, res) => { res.json({ publicKey: await ensureVapid() }); });
app.post('/api/push/subscribe', auth, currentUser, async (req, res) => {
  const sub = req.body && req.body.subscription ? req.body.subscription : req.body;
  if (!sub || !sub.endpoint) return res.status(400).json({ error: 'Subscription galat hai' });
  const all = await store.all('pushsubs');
  const existing = all.find(x => x.endpoint === sub.endpoint);
  if (existing) { await store.update('pushsubs', existing.id, { userId: req.user.id, subscription: sub }); return res.json({ ok: true }); }
  await store.insert('pushsubs', { id: crypto.randomUUID(), userId: req.user.id, endpoint: sub.endpoint, subscription: sub, createdAt: new Date().toISOString() });
  res.json({ ok: true });
});


app.use((err, req, res, next) => {
  if (err) return res.status(400).json({ error: err.message || 'Kuch galat ho gaya' });
  next();
});
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// ---------- Web Push (phone notifications) ----------
// VAPID keys pehli baar apne aap ban jati hain aur settings me save rehti hain —
// koi manual setup nahi chahiye. Private key kabhi API se bahar nahi jati.
async function ensureVapid() {
  const s = await store.getSettings();
  if (!s.vapidPublic || !s.vapidPrivate) {
    const keys = webpush.generateVAPIDKeys();
    s.vapidPublic = keys.publicKey; s.vapidPrivate = keys.privateKey;
    await store.saveSettings(s);
  }
  webpush.setVapidDetails('mailto:admin@campusdoodh.app', s.vapidPublic, s.vapidPrivate);
  return s.vapidPublic;
}
async function sendPushAll(title, body) {
  try {
    const subs = await store.all('pushsubs');
    const payload = JSON.stringify({ title, body });
    await Promise.all(subs.map(async (sub) => {
      try { await webpush.sendNotification(sub.subscription, payload); }
      catch (e) { if (e.statusCode === 404 || e.statusCode === 410) await store.remove('pushsubs', sub.id); }
    }));
  } catch (e) { console.log('Push bhejne me dikkat:', e.message); }
}
initData().then(async () => { await ensureVapid().catch(e => console.log('VAPID setup error:', e.message)); app.listen(PORT, () => console.log(`CampusDoodh running on http://localhost:${PORT}`)); })
  .catch(e => { console.error('Data init failed:', e); process.exit(1); });
