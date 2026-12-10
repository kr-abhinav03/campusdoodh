// CampusDoodh frontend (plain JS SPA)
const $ = s => document.querySelector(s);
const app = $('#app');
// ===== PWA: Service Worker + Install prompt =====
if ('serviceWorker' in navigator) { window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {})); }
let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (!sessionStorage.getItem('sb-install-dismissed')) document.getElementById('installbar').classList.remove('hidden');
});
window.addEventListener('appinstalled', () => { document.getElementById('installbar').classList.add('hidden'); deferredInstallPrompt = null; });
async function installApp() {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice.catch(() => {});
  deferredInstallPrompt = null;
  document.getElementById('installbar').classList.add('hidden');
}
function dismissInstall() { sessionStorage.setItem('sb-install-dismissed', '1'); document.getElementById('installbar').classList.add('hidden'); }

let token = localStorage.getItem('cd-token') || '';
let me = null, settings = null, duty = null, tab = 'order';
let qty = { fullCream: 0, toned: 0, banana: 0, bread: 0, dahi: 0 };
const PRODUCTS = [
  { key: 'fullCream', name: 'Full Cream Milk', unit: '500 ml', icon: '🥛', img: '/img/fullcream.jpg', cat: 'Milk' },
  { key: 'toned', name: 'Toned Milk', unit: '500 ml', icon: '🥛', img: '/img/toned.jpg', cat: 'Milk' },
  { key: 'banana', name: 'Kela (Banana)', unit: 'Aadha Kg (500g)', icon: '🍌', img: '/img/banana.jpg', cat: 'Fruits' },
  { key: 'bread', name: 'Bread', unit: 'Packet', icon: '🍞', img: '/img/bread.jpg', cat: 'Bakery' },
  { key: 'dahi', name: 'Dahi (Curd)', unit: 'Packet', icon: '🥣', img: '/img/dahi.jpg', cat: 'Dairy' }
];
const CATS = ['All', 'Milk', 'Fruits', 'Bakery', 'Dairy'];
let searchQ = '', activeCat = 'All';
// Note: Direct UPI app buttons (GPay/PhonePe/Paytm) 2026-12-09 ko hata diye gaye
// hain — PhonePe "security reasons" se block kar raha tha aur baaki apps bhi
// reliably nahi khul rahe the. Payment sirf QR scan (ya UPI ID manually) se hoga.
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); setTimeout(() => t.classList.add('hidden'), 3200); }
async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + token } });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Kuch galat ho gaya');
  return data;
}
function esc(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function todayStr() { return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10); }

async function boot() {
  if (!token) return renderAuth();
  try {
    me = (await api('/api/me')).user;
    if (me.status !== 'approved') return renderPending();
    await loadMain();
  } catch { token = ''; localStorage.removeItem('cd-token'); renderAuth(); }
}
async function loadMain() {
  $('#topbar').classList.remove('hidden');
  $('#uname').textContent = me.name; $('#uemail').textContent = me.email;
  settings = await api('/api/settings');
  duty = await api('/api/duty');
  renderMain();
  maybeAutoSubscribe();
}
// ===== Phone Push Notifications =====
function urlB64ToUint8(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64); const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}
async function subscribePush() {
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { publicKey } = await api('/api/push/key');
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8(publicKey) });
  }
  await api('/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: sub }) });
  return true;
}
async function enableNotifications() {
  if (!('Notification' in window) || !('PushManager' in window)) return toast('Is browser me notification support nahi hai — Chrome use karo');
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return toast('Notification ki permission nahi mili — browser settings se allow karo');
    await subscribePush();
    toast('🔔 Notification ON ho gaya! Ab har notice phone par aayega');
  } catch (e) { toast('Notification on nahi ho paya: ' + e.message); }
}
async function maybeAutoSubscribe() {
  try {
    if (!('Notification' in window) || !('PushManager' in window)) return;
    if (Notification.permission === 'granted') await subscribePush();
  } catch { /* chup chaap rehne do */ }
}
function logout() { token = ''; me = null; localStorage.removeItem('cd-token'); location.reload(); }

function renderAuth(mode = 'login') {
  $('#topbar').classList.add('hidden');
  app.innerHTML = `<div class="authwrap">
    <div class="logo">🥛</div>
    <h2 style="text-align:center">CampusDoodh</h2>
    <p class="muted" style="text-align:center;margin-bottom:16px">Doodh aur daily essentials, bina jhanjhat ke order karo.</p>
    <div class="card">
      <div class="tabs">
        <button class="tab ${mode === 'login' ? 'active' : ''}" onclick="renderAuth('login')">Login</button>
        <button class="tab ${mode === 'register' ? 'active' : ''}" onclick="renderAuth('register')">Register</button>
      </div>
      <div id="aerr"></div>
      ${mode === 'register' ? '<input id="aname" placeholder="Poora Naam (e.g. Vedant Kumar)">' : ''}
      <input id="aemail" type="email" placeholder="College Email (@glbajajgroup.org)">
      <input id="apass" type="password" placeholder="Password">
      <button class="btn" onclick="doAuth('${mode}')">${mode === 'register' ? 'Register Karo' : 'Login Karo'}</button>
      ${mode === 'login' ? '<p style="text-align:center;margin-top:12px"><a href="#" onclick="renderForgot();return false">🔑 Password bhool gaye?</a></p>' : ''}
      ${mode === 'register' ? '<p class="muted" style="margin-top:10px">Note: Sabse pehla account Admin (owner) banega. Baaki accounts Admin approval ke baad chalenge.</p>' : ''}
    </div></div>`;
}
function renderForgot() {
  $('#topbar').classList.add('hidden');
  app.innerHTML = `<div class="authwrap">
    <div class="logo">🔑</div>
    <h2 style="text-align:center">Password Bhool Gaye?</h2>
    <p class="muted" style="text-align:center;margin-bottom:16px">Apni college email daalo — Admin ko reset request chali jayegi. Admin tumhe ek temporary password dega, usse login karke My Orders page se apna naya password set kar lena.</p>
    <div class="card">
      <div id="aerr"></div>
      <input id="femail" type="email" placeholder="College Email (@glbajajgroup.org)">
      <button class="btn" onclick="doForgot()">Reset Request Bhejo</button>
      <p style="text-align:center;margin-top:12px"><a href="#" onclick="renderAuth('login');return false">← Login par wapas</a></p>
    </div></div>`;
}
async function doForgot() {
  const email = $('#femail').value.trim();
  try {
    const r = await api('/api/forgot-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
    $('#aerr').innerHTML = `<div class="success">${r.already ? 'Tumhari request pehle se Admin ke paas hai — thoda wait karo, Admin temporary password dega.' : '✅ Request Admin ke paas chali gayi hai! Admin tumhe temporary password dega — usse login karke turant apna password badal lena.'}</div>`;
  } catch (e) { $('#aerr').innerHTML = `<div class="error">${esc(e.message)}</div>`; }
}
async function doAuth(mode) {
  const email = $('#aemail').value.trim(), password = $('#apass').value;
  const body = mode === 'register' ? { name: $('#aname').value.trim(), email, password } : { email, password };
  try {
    const r = await fetch('/api/' + mode, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || 'Error');
    token = d.token; localStorage.setItem('cd-token', token); me = d.user;
    if (me.status !== 'approved') return renderPending();
    await loadMain(); toast('Welcome, ' + me.name.split(' ')[0] + '!');
  } catch (e) { $('#aerr').innerHTML = `<div class="error">${esc(e.message)}</div>`; }
}
function renderPending() {
  $('#topbar').classList.remove('hidden');
  $('#uname').textContent = me.name; $('#uemail').textContent = me.email;
  app.innerHTML = `<div class="card" style="text-align:center;margin-top:6vh">
    <div style="font-size:44px">⏳</div><h2>Approval Pending Hai</h2>
    <p class="muted">Tumhara account Admin ke approval ka wait kar raha hai.<br>Approve hote hi tum order aur leave daal paoge.</p></div>`;
}

function tabsHtml() {
  const t = [['order', '🛒 Order'], ['leave', '🏠 Leave'], ['history', '📦 My Orders']];
  if (me.role === 'admin') t.push(['admin', '⚙️ Admin']);
  return `<div class="tabs">${t.map(([k, l]) => `<button class="tab ${tab === k ? 'active' : ''}" onclick="setTab('${k}')">${l}</button>`).join('')}</div>`;
}
function setTab(k) { tab = k; renderMain(); }
function dutyHero() {
  if (!duty) return '';
  const left = duty.scheduledOnLeave ? `<div><span class="strike">${esc(duty.scheduled)}</span><span class="badge">On Leave</span></div>` : '';
  return `<div class="card hero"><p style="opacity:.9">📅 Aaj ka Duty — ${esc(duty.date)}</p>${left}
    <p style="margin-top:6px">Aaj doodh layenge:</p><div class="big">${esc(duty.allotted || '—')}</div></div>`;
}
function renderMain() {
  if (tab === 'order') renderOrder();
  else if (tab === 'leave') renderLeave();
  else if (tab === 'history') renderHistory();
  else if (tab === 'admin') renderAdmin();
}
function totals() {
  const sub = PRODUCTS.reduce((s, p) => s + qty[p.key] * settings.prices[p.key], 0);
  return { sub, fee: me.fee, total: sub + (sub > 0 ? me.fee : 0) };
}
// ---------- Blinkit-style shop UI ----------
function dutyStrip() {
  if (!duty) return '';
  return `<div class="dutystrip"><span>🥛 Aaj doodh layenge: <b>${esc(duty.allotted || '—')}</b>${duty.scheduledOnLeave ? ` <span class="badge">On Leave: ${esc(duty.scheduled)}</span>` : ''}${duty.arrived ? ` <span class="badge green">✅ Doodh Aa Gaya (${esc(duty.arrived.at)})</span>` : ''}</span><span class="muted">${esc(duty.date)}</span></div>`;
}
function visibleProducts() {
  return PRODUCTS.filter(p => (activeCat === 'All' || p.cat === activeCat) && p.name.toLowerCase().includes(searchQ.toLowerCase()));
}
function addBtnHtml(p) {
  const n = qty[p.key];
  if (!n) return `<button class="addbtn" onclick="chQty('${p.key}',1)">ADD</button>`;
  return `<div class="addstep"><button onclick="chQty('${p.key}',-1)" aria-label="kam karo">−</button><span>${n}</span><button onclick="chQty('${p.key}',1)" aria-label="badhao">+</button></div>`;
}
function gridHtml() {
  const list = visibleProducts();
  if (!list.length) return '<div class="card" style="text-align:center"><p class="muted">Kuch nahi mila — search ya category badal kar dekho.</p></div>';
  return `<div class="pgrid">${list.map(p => `<div class="pcard">
    <div class="pimgwrap"><img src="${p.img}" alt="${esc(p.name)}" loading="lazy" onerror="this.outerHTML='<div class=pimgfallback>${p.icon}</div>'"></div>
    <div class="pname">${p.name}</div>
    <div class="punit">${p.unit}</div>
    <div class="prow"><span class="pprice">₹${settings.prices[p.key]}</span>${addBtnHtml(p)}</div>
  </div>`).join('')}</div>`;
}
function totalsHtml() {
  const t = totals();
  return `<div class="totalrow"><span>Subtotal</span><span>₹${t.sub}</span></div>
    <div class="totalrow"><span>Order Fee <small class="muted">(ek order par ek baar)</small></span><span>₹${t.sub > 0 ? t.fee : 0}</span></div>
    <div class="totalrow grand"><span>Total</span><span>₹${t.total}</span></div>
    ${qty.banana ? `<p class="muted">Kela: ${qty.banana} aadha kg (kul ${qty.banana * 0.5} kg)</p>` : ''}`;
}
function cartBarHtml() {
  const t = totals();
  const count = PRODUCTS.reduce((s, p) => s + qty[p.key], 0);
  if (!count) return '';
  return `<div class="cartbar"><span><b>${count} item${count > 1 ? 's' : ''}</b> • ₹${t.total}</span><button onclick="document.getElementById('paycard').scrollIntoView({behavior:'smooth'})">Payment Par Jao →</button></div>`;
}
function payHtml() {
  const t = totals();
  return `<h3>💳 Payment</h3>
    <p class="muted" style="margin-bottom:10px">Payment screenshot reference ke liye liya jata hai — ye automatic bank verification nahi hai.</p>
    ${settings.qrUrl ? `<img class="qrimg" src="${settings.qrUrl}" alt="UPI QR"><p class="muted" style="text-align:center">UPI QR scan karke <b>₹${t.total}</b> pay karo — kisi bhi UPI app se (GPay / PhonePe / Paytm).</p>` : '<p class="muted">Admin ne abhi UPI QR nahi lagaya hai.</p>'}
    ${settings.upiId ? `<p class="muted" style="text-align:center;margin-top:8px">Phone se hi pay karna hai toh apne UPI app me ye ID manually daalo:<br><b style="color:var(--deep);font-size:15px">${esc(settings.upiId)}</b> — amount ₹${t.total}</p>` : ''}
    <label class="muted">Payment Screenshot (mandatory)</label>
    <input type="file" id="shot" accept="image/*">
    <button class="btn" onclick="placeOrder()">✅ Order Place Karo</button>`;
}
function updateShopUI() {
  const g = document.getElementById('pgrid'); if (g) g.innerHTML = gridHtml();
  const tb = document.getElementById('totalsBox'); if (tb) tb.innerHTML = totalsHtml();
  const cb = document.getElementById('cartBarWrap'); if (cb) cb.innerHTML = cartBarHtml();
  const pc = document.getElementById('paycard'); if (pc) pc.innerHTML = payHtml();
}
function onSearch(v) { searchQ = v; const g = document.getElementById('pgrid'); if (g) g.innerHTML = gridHtml(); }
function setCat(c) { activeCat = c; document.querySelectorAll('.chip').forEach(el => el.classList.toggle('active', el.dataset.cat === c)); const g = document.getElementById('pgrid'); if (g) g.innerHTML = gridHtml(); }
function renderOrder() {
  app.innerHTML = tabsHtml() + noticeHtml() + dutyStrip() + `
    <div class="strip-yellow"><span>⚡ Shaam ko delivery — GL Bajaj Campus</span><span>Order closes 4:00 PM</span></div>
    <div class="searchwrap"><span class="sicon">🔍</span><input id="search" type="text" placeholder="Search karo — doodh, kela, bread..." value="${esc(searchQ)}" oninput="onSearch(this.value)"></div>
    <div class="chips">${CATS.map(c => `<button class="chip ${activeCat === c ? 'active' : ''}" data-cat="${c}" onclick="setCat('${c}')">${c}</button>`).join('')}</div>
    <p class="muted" style="margin:2px 2px 10px">Ek din me max 2 milk units — dono doodh milakar kul 1 litre tak.</p>
    <div id="pgrid">${gridHtml()}</div>
    <div id="oerr"></div>
    <div class="card"><h3>🧾 Bill Summary</h3><div id="totalsBox">${totalsHtml()}</div></div>
    <div id="cartBarWrap">${cartBarHtml()}</div>
    <div class="card" id="paycard">${payHtml()}</div>`;
}
function chQty(k, d) {
  const next = Math.max(0, Math.min(99, qty[k] + d));
  const milk = (k === 'fullCream' ? next : qty.fullCream) + (k === 'toned' ? next : qty.toned);
  if (milk > 2) { toast('Max 2 milk units (1 litre) per day!'); return; }
  qty[k] = next;
  updateShopUI();
}
async function placeOrder() {
  const f = $('#shot').files[0];
  if (!f) { $('#oerr').innerHTML = '<div class="error">Payment screenshot mandatory hai — pehle pay karke screenshot select karo.</div>'; return; }
  const fd = new FormData(); fd.append('items', JSON.stringify(qty)); fd.append('screenshot', f);
  try {
    await api('/api/orders', { method: 'POST', body: fd });
    qty = { fullCream: 0, toned: 0, banana: 0, bread: 0, dahi: 0 };
    app.innerHTML = tabsHtml() + `<div class="card" style="text-align:center"><div class="successTick">✅</div><h2>Order Ho Gaya!</h2><p class="muted">Tumhara order aaj shaam ke liye note ho gaya hai.</p><br><button class="btn" onclick="setTab('history')">My Orders Dekho</button></div>`;
    toast('Order place ho gaya 🎉');
  } catch (e) { $('#oerr').innerHTML = `<div class="error">${esc(e.message)}</div>`; }
}
async function renderLeave() {
  app.innerHTML = tabsHtml() + dutyHero() + '<div class="card"><div class="skeleton short"></div></div>';
  const [leaves, week] = await Promise.all([api('/api/leaves'), api('/api/duty/week')]);
  const mine = me.rosterName;
  app.innerHTML = tabsHtml() + noticeHtml() + dutyHero() + `
    <div class="card"><h2>🏠 Leave Daalo</h2>
    ${mine ? `<p class="muted">Tum roster member ho: <b>${esc(mine)}</b>. Ghar ja rahe ho toh date select karke leave daal do — duty automatic next bande ko chali jayegi.</p><br>
    <label class="muted">Date</label><input type="date" id="ldate" value="${todayStr()}" min="${todayStr()}">
    <input id="lreason" placeholder="Reason (optional) — e.g. Ghar ja raha hu">
    <button class="btn" onclick="addLeave()">Leave Daalo</button>` : '<p class="muted">Leave sirf duty roster wale 9 members daal sakte hain.</p>'}
    <div id="lerr"></div></div>
    <div class="card"><h3>📅 Aane Wale 7 Din ki Duty</h3>
    ${week.map(d => `<div class="totalrow"><span>${esc(d.date)}</span><span>${d.scheduledOnLeave ? `<s>${esc(d.scheduled)}</s> <span class="badge">On Leave</span> → ` : ''}<b>${esc(d.allotted || '—')}</b></span></div>`).join('')}</div>
    <div class="card"><h3>📋 Leaves List</h3>
    ${leaves.length ? leaves.map(l => `<div class="totalrow"><span><b>${esc(l.memberName)}</b> — ${esc(l.date)}${l.reason ? `<br><small class="muted">${esc(l.reason)}</small>` : ''}</span>${(l.userId === me.id || me.role === 'admin') ? `<button class="btn danger" onclick="cancelLeave('${l.id}')">Cancel</button>` : ''}</div>`).join('') : '<p class="muted">Abhi koi leave nahi hai.</p>'}
    </div>`;
}
async function addLeave() {
  try { await api('/api/leaves', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date: $('#ldate').value, reason: $('#lreason').value }) }); duty = await api('/api/duty'); toast('Leave lag gayi — duty next bande ko allot ho gayi'); renderLeave(); }
  catch (e) { $('#lerr').innerHTML = `<div class="error">${esc(e.message)}</div>`; }
}
async function cancelLeave(id) { try { await api('/api/leaves/' + id, { method: 'DELETE' }); duty = await api('/api/duty'); toast('Leave cancel ho gayi'); renderLeave(); } catch (e) { toast(e.message); } }
async function renderHistory() {
  app.innerHTML = tabsHtml() + '<div class="card"><div class="skeleton short"></div></div>';
  const [orders, col] = await Promise.all([api('/api/my-orders'), api('/api/duty/collection').catch(() => null), api('/api/duty').then(d => { duty = d; }).catch(() => {})]);
  const arrivedBanner = duty && duty.arrived ? `<div class="arrivedbox" style="margin-bottom:14px">🥛 <b>Doodh Aa Gaya hai!</b> ${esc(duty.arrived.by)} le aaye hain (${esc(duty.arrived.at)}) — apna order collect kar lo.</div>` : '';
  const dutyCard = col && col.isDuty ? `<div class="card dutycollect"><h2>🧺 Aaj Tumhari Duty Hai — Itna Laana Hai</h2>
    <p class="muted">Aaj ke saare orders ka total — dukaan se bas itna hi laana hai:</p><br>
    <div class="kpis">
      <div class="kpi"><div class="n">${col.totals.fullCream}</div>Full Cream (500ml)</div>
      <div class="kpi"><div class="n">${col.totals.toned}</div>Toned (500ml)</div>
      <div class="kpi"><div class="n">${col.totals.bananaUnits}</div>Kela aadha kg (kul ${col.totals.bananaKg} kg)</div>
      <div class="kpi"><div class="n">${col.totals.bread}</div>Bread Packet</div>
      <div class="kpi"><div class="n">${col.totals.dahi}</div>Dahi Packet</div>
      <div class="kpi"><div class="n">${col.totals.orderCount}</div>Total Orders</div>
      <div class="kpi"><div class="n">₹${col.totals.totalValue}</div>Total Amount</div>
    </div>
    ${col.orders.length ? `<h4 style="margin:14px 0 4px">Kis ko kya dena hai</h4>` + col.orders.map(o => `<div style="border-bottom:1px solid var(--border);padding:7px 0"><b>${esc(o.studentName)}</b> — <small>${itemsShort(o)}</small> — <b>₹${o.total}</b> ${o.paid ? '<span class="badge green">💰 Paid</span>' : '<span class="badge">⏳ Baki</span>'}</div>`).join('') : '<p class="muted">Abhi tak aaj koi order nahi aaya hai.</p>'}
    <br>${col.duty && col.duty.arrived ? `<div class="arrivedbox">✅ <b>Doodh aa gaya hai</b> — sabko bata diya gaya hai (${esc(col.duty.arrived.at)})<br><button class="btn secondary small" style="margin-top:8px" onclick="undoArrived()">↩ Galti se dab gaya? Wapas lo</button></div>` : `<button class="btn bigarrive" onclick="markArrived()">🥛 Doodh Aa Gaya — Sabko Batao</button><p class="muted" style="margin-top:6px">Doodh le aane ke baad ye button dabana — sab students ko app me dikhega aur jin ke phone par notification on hai unhe 📲 push bhi jayega.</p>`}
    </div>` : '';
  app.innerHTML = tabsHtml() + noticeHtml() + arrivedBanner + dutyCard + `<div class="card"><h2>📦 My Orders</h2>
    ${orders.length ? orders.map(o => `<div style="border-bottom:1px solid var(--border);padding:10px 0">
      <b>${esc(o.date)}</b> — ₹${o.total} <span class="badge green">Fee ₹${o.fee}</span> ${o.status === 'cancelled' ? '<span class="badge red">❌ Cancel — Payment Nahi Mila</span>' : (o.paid ? '<span class="badge green">💰 Paid</span>' : '<span class="badge">⏳ Payment Baki</span>')}<br>
      ${o.status === 'cancelled' ? '<small style="color:#b91c1c">Ye order admin ne cancel kar diya hai kyunki payment confirm nahi hua. Doodh chahiye ho toh naya order lagao.</small><br>' : ''}
      <small class="muted">${o.items.fullCream ? `Full Cream x${o.items.fullCream} • ` : ''}${o.items.toned ? `Toned x${o.items.toned} • ` : ''}${o.items.banana ? `Kela ${o.items.banana} aadha kg (kul ${o.items.banana * 0.5} kg) • ` : ''}${o.items.bread ? `Bread x${o.items.bread} • ` : ''}${o.items.dahi ? `Dahi x${o.items.dahi} packet` : ''}</small><br>
      <a href="${o.screenshot}" target="_blank">Screenshot dekho</a></div>`).join('') : '<p class="muted">Abhi tak koi order nahi hai.</p>'}
    </div>
    <div class="card"><h3>🔑 Password Badlo</h3>
      <label class="muted">Purana Password</label><input type="password" id="cp-old" autocomplete="current-password">
      <label class="muted">Naya Password (kam se kam 6 character)</label><input type="password" id="cp-new" autocomplete="new-password">
      <button class="btn" onclick="changePassword()">Password Change Karo</button>
      <div id="cperr"></div></div>`;
}
async function changePassword() {
  const oldPassword = $('#cp-old').value, newPassword = $('#cp-new').value;
  try { await api('/api/change-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ oldPassword, newPassword }) }); toast('Password badal gaya ✓ Ab se naya password chalega'); renderHistory(); }
  catch (e) { $('#cperr').innerHTML = `<div class="error">${esc(e.message)}</div>`; }
}
async function renderAdmin() {
  app.innerHTML = tabsHtml() + '<div class="card"><div class="skeleton"></div></div>';
  const [totals, users, orders, khata, resets] = await Promise.all([api('/api/admin/totals'), api('/api/admin/users'), api('/api/admin/orders'), api('/api/admin/khata'), api('/api/admin/resets')]);
  const pending = users.filter(u => u.status === 'pending'), others = users.filter(u => u.status !== 'pending');
  app.innerHTML = tabsHtml() + adminNavHtml(pending.length, orders.length, khata.count) + `
    <div class="asec" data-sec="hisaab">
    <div class="card"><h2>⚙️ Admin — Aaj ka Hisaab (${esc(totals.date)})</h2>
      <p>🥛 Aaj doodh layenge: <b>${esc(totals.duty.allotted || '—')}</b>${totals.duty.scheduledOnLeave ? ` <span class="muted">(<s>${esc(totals.duty.scheduled)}</s> On Leave)</span>` : ''}</p>
      <p style="margin-top:6px">Doodh status: ${totals.duty.arrived ? `<span class="badge green">✅ Aa gaya (${esc(totals.duty.arrived.at)})</span>` : '<span class="badge">⏳ Abhi nahi aaya</span>'}</p><br>
      <div class="kpis">
        <div class="kpi"><div class="n">${totals.fullCream}</div>Full Cream (500ml)</div>
        <div class="kpi"><div class="n">${totals.toned}</div>Toned (500ml)</div>
        <div class="kpi"><div class="n">${totals.bananaUnits}</div>Kela aadha kg (kul ${totals.bananaKg} kg)</div>
        <div class="kpi"><div class="n">${totals.bread}</div>Bread Packet</div>
        <div class="kpi"><div class="n">${totals.dahi || 0}</div>Dahi Packet</div>
        <div class="kpi"><div class="n">${totals.orderCount}</div>Total Orders</div>
        <div class="kpi"><div class="n">₹${totals.totalValue}</div>Total Amount</div>
      </div><br><button class="btn" onclick="copyReport()">📋 WhatsApp Report Copy Karo</button></div>
    </div>
    <div class="asec" data-sec="users">
    <div class="card"><h3>👥 Pending Approvals (${pending.length})</h3>
      <p class="muted" style="margin-bottom:10px">Approve karne se pehle bande ka order fee select karo — default rule se rakhna hai toh box khaali chhod do.</p>
      ${pending.length ? pending.map(u => `<div class="userrow"><div class="uinfo2"><b>${esc(u.name)}</b><br><small class="muted">${esc(u.email)}</small><br><span class="badge">Pending</span> <small class="muted">Default fee: ₹${u.fee}</small></div>
      <div class="uact"><label class="muted">Fee ₹</label><input type="number" class="feeinput" id="fee-${u.id}" min="0" max="1000" placeholder="${u.fee}"><span><button class="btn secondary" onclick="userAct('${u.id}','approve')">Approve</button> <button class="btn danger" onclick="userAct('${u.id}','reject')">Reject</button></span></div></div>`).join('') : '<p class="muted">Koi pending nahi hai.</p>'}
      <h3 style="margin-top:16px">Sab Users</h3>
      ${others.map(u => `<div class="userrow"><div class="uinfo2"><b>${esc(u.name)}</b> ${u.role === 'admin' ? '<span class="badge green">ADMIN</span>' : ''}<br><small class="muted">${esc(u.email)}</small><br><span class="badge ${u.status === 'approved' ? 'green' : 'red'}">${esc(u.status)}</span> <small class="muted">Fee ₹${u.fee}${u.customFee !== null && u.customFee !== undefined ? ' (custom set)' : ' (default rule)'}</small></div>
      ${u.role !== 'admin' ? `<div class="uact"><label class="muted">Fee ₹</label><input type="number" class="feeinput" id="fee-${u.id}" min="0" max="1000" placeholder="${u.fee}"><span><button class="btn secondary" onclick="setFee('${u.id}')">Fee Set Karo</button> <button class="btn secondary" onclick="clearFee('${u.id}')">Auto</button> ${u.status === 'blocked' ? `<button class="btn secondary" onclick="userAct('${u.id}','unblock')">Unblock</button>` : `<button class="btn danger" onclick="userAct('${u.id}','block')">Block</button>`} <button class="btn secondary" onclick="setRole('${u.id}','admin','${esc(u.name)}')">👑 Admin Banao</button></span></div>` : (u.id !== me.id ? `<div class="uact"><span><button class="btn danger" onclick="setRole('${u.id}','user','${esc(u.name)}')">Admin Hatao</button></span></div>` : '')}</div>`).join('')}</div>
    <div class="card"><h3>🔑 Password Reset Requests (${resets.length})</h3>
      ${window._lastReset ? `<div class="tempbox">✅ <b>${esc(window._lastReset.name)}</b> ka temporary password: <b style="font-size:17px">${esc(window._lastReset.temp)}</b><br><small>Ye password us bande ko bata do (WhatsApp par bhej sakte ho). Wo isse login karke My Orders page se apna password badal lega. Ye box dobara nahi dikhega — password abhi note kar lo.</small></div>` : ''}
      ${resets.length ? resets.map(r => `<div class="userrow"><div class="uinfo2"><b>${esc(r.name)}</b><br><small class="muted">${esc(r.email)} • ${esc(r.createdAt.slice(0, 10))}</small></div>
      <div class="uact"><span><button class="btn" onclick="resetAct('${r.id}','approve')">Reset Karo</button> <button class="btn danger" onclick="resetAct('${r.id}','reject')">Reject</button></span></div></div>`).join('') : '<p class="muted">Koi reset request nahi hai.</p>'}</div>
    </div>
    <div class="asec" data-sec="orders">
    <div class="card"><h3>🧾 Aaj ke Orders</h3>
      ${orders.length ? orders.map(o => o.status === 'cancelled'
        ? `<div style="border-bottom:1px solid var(--border);padding:8px 0;opacity:.75"><b><s>${esc(o.studentName)}</s></b> <span class="badge red">❌ Cancelled — Payment Nahi Aaya</span><br><small>${itemsShort(o)}</small> — <s>₹${o.total}</s> • <button class="btn secondary small" onclick="toggleReject('${o.id}', false, '${esc(o.studentName)}')">↩ Wapas Active Karo</button></div>`
        : `<div style="border-bottom:1px solid var(--border);padding:8px 0"><b>${esc(o.studentName)}</b> <small class="muted">${esc(o.studentEmail)}</small> ${o.paid ? '<span class="badge green">💰 Paid</span>' : '<span class="badge">⏳ Payment Baki</span>'}<br><small>${itemsShort(o)}</small> — <b>₹${o.total}</b> (fee ₹${o.fee}) • <a href="${o.screenshot}" target="_blank">Screenshot</a> • <button class="btn ${o.paid ? 'secondary' : ''} small" onclick="togglePaid('${o.id}', ${!o.paid})">${o.paid ? '↩ Unpaid Karo' : '✓ Paid Mark Karo'}</button> <button class="btn danger small" onclick="toggleReject('${o.id}', true, '${esc(o.studentName)}')">❌ Reject</button></div>`).join('') : '<p class="muted">Aaj abhi koi order nahi aaya.</p>'}</div>
    </div>
    <div class="asec" data-sec="khata">
    <div class="card"><h3>📒 Khata — Payment Tracking</h3>
      ${khataHtml(khata)}</div>
    </div>
    <div class="asec" data-sec="settings">
    <div class="card"><h3>💰 Prices Settings (₹)</h3>
      ${PRODUCTS.map(p => `<label class="muted">${p.name} / ${p.unit}</label><input type="number" id="pr-${p.key}" value="${settings.prices[p.key]}">`).join('')}
      <button class="btn" onclick="savePrices()">Prices Save Karo</button>
      <h3 style="margin-top:18px">📱 UPI App Payment (Direct)</h3>
      <label class="muted">UPI ID (e.g. 98xxxxxx@paytm)</label>
      <input id="upiId" placeholder="e.g. 98xxxxxx@paytm" value="${esc(settings.upiId || '')}">
      <label class="muted">Payee Name (payment app me dikhega)</label>
      <input id="payeeName" placeholder="CampusDoodh" value="${esc(settings.payeeName || 'CampusDoodh')}">
      ${settings.upiId ? '<p class="muted">UPI ID set hai — checkout par QR ke neeche students ko ye UPI ID text me dikhegi, taaki wo apne UPI app me manually daalkar pay kar sakein. (Direct app buttons hata diye gaye hain — payment sirf QR se hoga.)</p>' : '<p class="muted">Note: UPI ID daalne par checkout par QR ke neeche ye ID text me bhi dikhegi (manual payment ke liye).</p>'}
      <button class="btn" onclick="saveUpi()">UPI Settings Save Karo</button>
      <h3 style="margin-top:18px">📷 UPI QR Upload</h3>
      ${settings.qrUrl ? `<img class="qrimg" src="${settings.qrUrl}">` : '<p class="muted">Abhi QR nahi laga hai.</p>'}
      <input type="file" id="qrfile" accept="image/*"><button class="btn secondary" onclick="uploadQr()">QR Upload Karo</button>
      <h3 style="margin-top:18px">📢 Notice Board</h3>
      <p class="muted">Jo notice yahan likhoge, wo sab students ko Order, Leave aur My Orders — teeno pages ke upar dikhega. Khaali karke save karne se notice hat jayega.</p>
      <textarea id="noticeText" rows="2" maxlength="300" placeholder="e.g. Aaj doodh 6 baje milega — dukaan par bheed hai">${esc(settings.notice || '')}</textarea>
      <span><button class="btn" onclick="saveNotice()">Notice Lagao</button> ${settings.notice ? '<button class="btn danger" onclick="clearNotice()">Notice Hatao</button>' : ''}</span></div>
    </div>`;
  adminGo(adminSec, true);
}
let adminSec = 'hisaab';
function adminNavHtml(pendingCount, orderCount, khataCount) {
  const chip = (sec, label, count) => `<button class="achip ${adminSec === sec ? 'active' : ''}" data-chip="${sec}" onclick="adminGo('${sec}')">${label}${count ? ` <span class="achipcount">${count}</span>` : ''}</button>`;
  return `<div class="adminnav">${chip('hisaab', '📊 Hisaab')}${chip('users', '👥 Users', pendingCount)}${chip('orders', '🧾 Orders', orderCount)}${chip('khata', '📒 Khata', khataCount)}${chip('settings', '⚙️ Settings')}</div>`;
}
function adminGo(sec, stay) {
  adminSec = sec;
  document.querySelectorAll('.asec').forEach(el => { el.style.display = el.dataset.sec === sec ? '' : 'none'; });
  document.querySelectorAll('.achip').forEach(el => { el.classList.toggle('active', el.dataset.chip === sec); });
  if (!stay) window.scrollTo({ top: 0, behavior: 'smooth' });
}
async function markArrived() {
  try { await api('/api/duty/arrived', { method: 'POST' }); duty = await api('/api/duty'); toast('🥛 Ho gaya! Sab students ko bata diya — Doodh Aa Gaya'); renderHistory(); }
  catch (e) { toast(e.message); }
}
async function undoArrived() {
  try { await api('/api/duty/arrived/undo', { method: 'POST' }); duty = await api('/api/duty'); toast('Wapas le liya — doodh abhi nahi aaya wala status'); renderHistory(); }
  catch (e) { toast(e.message); }
}
async function userAct(id, act) {
  const opts = { method: 'POST' };
  if (act === 'approve') {
    const inp = document.getElementById('fee-' + id);
    if (inp && inp.value !== '') { opts.headers = { 'Content-Type': 'application/json' }; opts.body = JSON.stringify({ fee: Number(inp.value) }); }
  }
  try { await api(`/api/admin/users/${id}/${act}`, opts); toast('Ho gaya: ' + act); renderAdmin(); } catch (e) { toast(e.message); }
}
async function setFee(id) {
  const inp = document.getElementById('fee-' + id);
  if (!inp || inp.value === '') return toast('Pehle fee ka amount likho (₹ me)');
  try { const r = await api(`/api/admin/users/${id}/setfee`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fee: Number(inp.value) }) }); toast('Fee set ho gaya: ₹' + r.fee); renderAdmin(); } catch (e) { toast(e.message); }
}
async function clearFee(id) {
  try { await api(`/api/admin/users/${id}/setfee`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fee: null }) }); toast('Fee wapas default rule par ho gaya'); renderAdmin(); } catch (e) { toast(e.message); }
}
async function savePrices() {
  const prices = {}; PRODUCTS.forEach(p => prices[p.key] = +$('#pr-' + p.key).value || 0);
  try { settings = await api('/api/admin/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prices }) }); toast('Prices save ho gaye'); } catch (e) { toast(e.message); }
}
async function saveUpi() {
  const upiId = $('#upiId').value.trim(), payeeName = $('#payeeName').value.trim();
  try { settings = await api('/api/admin/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ upiId, payeeName }) }); toast('UPI settings save ho gayi'); renderAdmin(); } catch (e) { toast(e.message); }
}
// QR photo ko upload se pehle chhota karo (max 600px, JPEG) taaki database me
// save hone wali copy halki rahe aur page fast load ho.
function resizedBlob(file, max = 600, q = 0.85) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => { const sc = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); c.toBlob(b => b ? resolve(b) : reject(new Error('Image process nahi hui')), 'image/jpeg', q); };
    img.onerror = reject; img.src = url;
  });
}
async function uploadQr() {
  const f = $('#qrfile').files[0]; if (!f) return toast('QR image select karo');
  try {
    const blob = await resizedBlob(f).catch(() => f);
    const fd = new FormData(); fd.append('qr', blob, 'qr.jpg');
    settings = await api('/api/admin/qr', { method: 'POST', body: fd }); toast('QR upload ho gaya — ab ye permanent save hai'); renderAdmin();
  } catch (e) { toast(e.message); }
}
function noticeHtml() {
  if (!settings || !settings.notice) return '';
  return `<div class="noticebar">📢 <span>${esc(settings.notice)}</span></div>`;
}
function itemsShort(o) {
  return `${o.items.fullCream ? `FC x${o.items.fullCream} ` : ''}${o.items.toned ? `Toned x${o.items.toned} ` : ''}${o.items.banana ? `Kela ${o.items.banana} aadha kg (${o.items.banana * 0.5} kg) ` : ''}${o.items.bread ? `Bread x${o.items.bread} ` : ''}${o.items.dahi ? `Dahi x${o.items.dahi} packet` : ''}`;
}
async function togglePaid(id, paid) {
  try { await api('/api/admin/orders/' + id + '/paid', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paid }) }); toast(paid ? 'Paid mark ho gaya ✓' : 'Unpaid mark ho gaya'); renderAdmin(); }
  catch (e) { toast(e.message); }
}
async function toggleReject(id, cancelled, name) {
  if (cancelled && !confirm(`${name} ka order cancel kar dein? Payment nahi aaya ho tabhi karo — order hisaab aur khata se hat jayega, aur student ko "Cancel" dikhega.`)) return;
  try { await api('/api/admin/orders/' + id + '/reject', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cancelled }) }); toast(cancelled ? '❌ Order cancel ho gaya' : '↩ Order wapas active ho gaya'); renderAdmin(); }
  catch (e) { toast(e.message); }
}
function khataHtml(k) {
  if (!k || !k.count) return '<p class="muted">🎉 Koi payment baki nahi hai — sab clear!</p>';
  const studs = k.students.map(s => `<div class="totalrow"><span><b>${esc(s.name)}</b> <small class="muted">(${s.orders} order)</small></span><b>₹${s.total}</b></div>`).join('');
  const ords = k.orders.map(o => `<div style="border-bottom:1px solid var(--border);padding:8px 0"><b>${esc(o.studentName)}</b> <small class="muted">${esc(o.date)}</small><br><small>${itemsShort(o)}</small> — <b>₹${o.total}</b> <button class="btn small" onclick="togglePaid('${o.id}', true)">✓ Paid Mark Karo</button> <button class="btn danger small" onclick="toggleReject('${o.id}', true, '${esc(o.studentName)}')">❌ Reject (Payment Nahi Aaya)</button></div>`).join('');
  return `<div class="totalrow" style="font-size:16px"><span><b>Kul Payment Baki</b> <small class="muted">(${k.count} orders)</small></span><b>₹${k.totalBaki}</b></div>
  <h4 style="margin:14px 0 4px">Student-wise Baki</h4>${studs}
  <h4 style="margin:16px 0 4px">Baki Orders (naye pehle)</h4>${ords}`;
}
async function saveNotice() {
  const notice = $('#noticeText').value.trim();
  try { settings = await api('/api/admin/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ notice }) }); toast(notice ? 'Notice lag gaya 📢' : 'Notice hat gaya'); renderAdmin(); }
  catch (e) { toast(e.message); }
}
async function clearNotice() {
  try { settings = await api('/api/admin/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ notice: '' }) }); toast('Notice hat gaya'); renderAdmin(); }
  catch (e) { toast(e.message); }
}
async function resetAct(id, act) {
  try {
    const r = await api(`/api/admin/resets/${id}/${act}`, { method: 'POST' });
    if (act === 'approve' && r.tempPassword) { window._lastReset = { name: r.name, temp: r.tempPassword }; toast('Password reset ho gaya — temporary password note kar lo'); }
    else toast('Request reject ho gayi');
    renderAdmin();
  } catch (e) { toast(e.message); }
}
async function setRole(id, role, name) {
  if (!confirm(role === 'admin' ? `${name} ko Admin banana hai? Wo poora admin panel use kar payega.` : `${name} ka Admin hatana hai?`)) return;
  try { await api(`/api/admin/users/${id}/role`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role }) }); toast(role === 'admin' ? '👑 Admin bana diya' : 'Admin hata diya'); renderAdmin(); }
  catch (e) { toast(e.message); }
}
async function copyReport() {
  try { const r = await api('/api/report'); await navigator.clipboard.writeText(r.text); toast('WhatsApp report copy ho gaya 📋'); }
  catch (e) { toast(e.message); }
}
boot();
