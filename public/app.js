// CampusDoodh frontend (plain JS SPA) with micro-interactions
const $ = s => document.querySelector(s);
const app = $('#app');
let token = localStorage.getItem('cd-token') || '';
let me = null, settings = null, duty = null, tab = 'order';
let qty = { fullCream: 0, toned: 0, banana: 0, bread: 0, dahi: 0 };
/* Entrance animation state */
let hasBooted = false;
const PRODUCTS = [
  { key: 'fullCream', name: 'Full Cream Milk', unit: '500 ml' },
  { key: 'toned', name: 'Toned Milk', unit: '500 ml' },
  { key: 'banana', name: 'Kela (Banana)', unit: 'Aadha Kg (500g)' },
  { key: 'bread', name: 'Bread', unit: 'Packet' },
  { key: 'dahi', name: 'Dahi (Curd)', unit: 'Packet' }
];
function upiParams(total) {
  return `pa=${encodeURIComponent(settings.upiId)}&pn=${encodeURIComponent(settings.payeeName || 'CampusDoodh')}&am=${total}&cu=INR&tn=CampusDoodhOrder`;
}
function upiLink(total, app) {
  if (!settings || !settings.upiId || !(total > 0)) return '';
  const q = upiParams(total);
  if (app === 'gpay') return `tez://upi/pay?${q}`;
  if (app === 'phonepe') return `phonepe://pay?${q}`;
  if (app === 'paytm') return `paytmmp://pay?${q}`;
  return `upi://pay?${q}`;
}
// App-specific button: pehle usi app ka scheme try karo; agar ~1.8 sec me
// page hidden nahi hua (matlab app installed nahi / khula nahi), toh generic
// upi:// link khol do taaki UPI app chooser aa jaye.
function payWithApp(e, appUrl, fallbackUrl) {
  e.preventDefault();
  let appOpened = false;
  const onVis = () => { if (document.hidden) appOpened = true; };
  document.addEventListener('visibilitychange', onVis);
  window.location.href = appUrl;
  setTimeout(() => {
    document.removeEventListener('visibilitychange', onVis);
    if (!appOpened && !document.hidden) window.location.href = fallbackUrl;
  }, 1800);
  return false;
}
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
    // Mark as booted after first render so entrance animations don't re-trigger
    hasBooted = true;
    await loadMain();
  } catch { token = ''; localStorage.removeItem('cd-token'); renderAuth(); }
}
async function loadMain() {
  $('#topbar').classList.remove('hidden');
  $('#uname').textContent = me.name; $('#uemail').textContent = me.email;
  settings = await api('/api/settings');
  duty = await api('/api/duty');
  renderMain();
}
function logout() { token = ''; me = null; localStorage.removeItem('cd-token'); location.reload(); }

function renderAuth(mode = 'login') {
  $('#topbar').classList.add('hidden');
  const isRegister = mode === 'register';
  app.innerHTML = `<div class="authwrap stagger">
    <div class="logo" style="font-size:48px;margin-bottom:12px">🥛</div>
    <h2 style="text-align:center;margin-bottom:8px">CampusDoodh</h2>
    <p class="muted" style="text-align:center;margin-bottom:16px">Doodh aur daily essentials, bina jhanjhat ke order karo.</p>
    <div class="card">
      <div class="tabs">
        <button class="tab ${mode === 'login' ? 'active' : ''}" onclick="renderAuth('login')">Login</button>
        <button class="tab ${mode === 'register' ? 'active' : ''}" onclick="renderAuth('register')">Register</button>
      </div>
      <div id="aerr"></div>
      ${isRegister ? '<input id="aname" placeholder="Poora Naam (e.g. Vedant Kumar)">' : ''}
      <input id="aemail" type="email" placeholder="College Email (@glbajajgroup.org)">
      <input id="apass" type="password" placeholder="Password">
      <button class="btn" onclick="doAuth('${mode}')">${isRegister ? 'Register Karo' : 'Login Karo'}</button>
      ${isRegister ? '<p class="muted" style="margin-top:10px">Note: Sabse pehla account Admin (owner) banega. Baaki accounts Admin approval ke baad chalenge.</p>' : ''}
    </div></div>`;
  // Trigger staggered entrance on next microtask
  requestAnimationFrame(() => {
    const items = app.querySelectorAll('.authwrap .card > *');
    items.forEach((item, i) => {
      item.style.transitionDelay = `${0.1 + i * 0.1}s`;
      item.style.opacity = '0';
      item.style.transform = 'translateY(10px)';
      setTimeout(() => {
        item.style.opacity = '';
        item.style.transform = '';
        item.style.transitionDelay = '';
      }, 300);
    });
  });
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
  // Add staggered entrance to main content
  if (!hasBooted) {
    requestAnimationFrame(() => {
      const cards = app.querySelectorAll('.card');
      cards.forEach((card, i) => {
        card.style.transitionDelay = `${0.1 + i * 0.08}s`;
        card.style.opacity = '0';
        card.style.transform = 'translateY(15px)';
        setTimeout(() => {
          card.style.opacity = '';
          card.style.transform = '';
          card.style.transitionDelay = '';
        }, 280);
      });
    });
  }
  if (tab === 'order') renderOrder();
  else if (tab === 'leave') renderLeave();
  else if (tab === 'history') renderHistory();
  else if (tab === 'admin') renderAdmin();
}
function totals() {
  const sub = PRODUCTS.reduce((s, p) => s + qty[p.key] * settings.prices[p.key], 0);
  return { sub, fee: me.fee, total: sub + (sub > 0 ? me.fee : 0) };
}
function renderOrder() {
  const t = totals();
  const productHtml = PRODUCTS.map(p => {
    const q = qty[p.key];
    const stepperCls = 'stepper';
    return `<div class="product product-${p.key}" onmouseenter="this.style.background='var(--cream)'" onmouseleave="this.style.background='transparent'">
      <div class="pinfo">
        <b>${p.name}</b>
        <br><small class="muted">₹${settings.prices[p.key]} / ${p.unit}</small>
      </div>
      <div class="stepper">
        <button onclick="chQty('${p.key}',-1)" ${q <= 0 ? 'disabled' : ''} aria-label="Decrease ${p.name} quantity">−</button>
        <span class="qty" id="q-${p.key}">${q}</span>
        <button onclick="chQty('${p.key}',1)" ${q >= 99 ? 'disabled' : ''} aria-label="Increase ${p.name} quantity">+</button>
      </div>
    </div>`;
  }).join('');

  app.innerHTML = tabsHtml() + dutyHero() + `<div id="oerr"></div>
    <div class="card order-card">
      <h2>🛒 Aaj ka Order</h2>
      <p class="muted">Cutoff: 4:00 PM • Ek din me max 2 milk units (1 litre)</p><br>
      ${productHtml}
      <div class="totalrow"><span>Subtotal</span><span>₹${t.sub}</span></div>
      <div class="totalrow"><span>Order Fee ${me.fee === 1 ? '(Duty/Admin ₹1)' : '(₹5)'}</span><span>₹${t.sub > 0 ? t.fee : 0}</span></div>
      <div class="totalrow grand"><span>Total</span><span>₹${t.total}</span></div>
      ${qty.banana ? `<p class="muted">Kela: ${qty.banana} aadha kg (kul ${qty.banana * 0.5} kg)</p>` : ''}
    </div>
    <div class="card">
      <h3>💳 Payment</h3>
      ${settings.qrUrl ? `<img class="qrimg" src="${settings.qrUrl}" alt="UPI QR"><p class="muted" style="text-align:center">UPI QR scan karke ₹${t.total} pay karo</p>` : '<p class="muted">Admin ne abhi UPI QR nahi lagaya hai.</p>'}
      ${upiLink(t.total) ? `<div class="upibox">
        <a class="btn" href="${upiLink(t.total)}">📱 UPI App se Pay Karo — ₹${t.total}<br><small>(GPay / PhonePe / Paytm)</small></a>
        <div class="upirow">
          <a class="btn secondary" href="${upiLink(t.total, 'gpay')}" onclick="return payWithApp(event, '${upiLink(t.total, 'gpay')}', '${upiLink(t.total)}')">GPay</a>
          <a class="btn secondary" href="${upiLink(t.total, 'phonepe')}" onclick="return payWithApp(event, '${upiLink(t.total, 'phonepe')}', '${upiLink(t.total)}')">PhonePe</a>
          <a class="btn secondary" href="${upiLink(t.total, 'paytm')}" onclick="return payWithApp(event, '${upiLink(t.total, 'paytm')}', '${upiLink(t.total)}')">Paytm</a>
        </div>
        <p class="muted" style="text-align:center">Apne app wala button dabao — wahi app ₹${t.total} ke saath khulega. Woh app na ho toh UPI chooser khul jayega. Pay karke screenshot yahi upload karo.</p>
      </div>` : ''}
      <label class="muted">Payment Screenshot (mandatory)</label>
      <input type="file" id="shot" accept="image/*">
      <button class="btn" onclick="placeOrder()">✅ Order Place Karo</button>
    </div>`;
}
function chQty(k, d) {
  const prev = qty[k];
  qty[k] = Math.max(0, Math.min(99, qty[k] + d));
  if ((qty.fullCream + qty.toned) > 2) { qty[k] = prev; toast('Max 2 milk units (1 litre) per day!'); return; }
  renderOrder();
  // Re-apply focus-visible styles after render
  requestAnimationFrame(() => {
    const stepper = document.querySelector('.stepper');
    if (stepper) {
      const inputs = stepper.querySelectorAll('span.qty');
      inputs.forEach(inp => {
        inp.style.outcome = 'auto';  // reset
      });
    }
  });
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
  app.innerHTML = tabsHtml() + dutyHero() + `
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
  const orders = await api('/api/my-orders');
  app.innerHTML = tabsHtml() + `<div class="card"><h2>📦 My Orders</h2>
    ${orders.length ? orders.map(o => `<div style="border-bottom:1px solid var(--border);padding:10px 0">
      <b>${esc(o.date)}</b> — ₹${o.total} <span class="badge green">Fee ₹${o.fee}</span><br>
      <small class="muted">${o.items.fullCream ? `Full Cream x${o.items.fullCream} • ` : ''}${o.items.toned ? `Toned x${o.items.toned} • ` : ''}${o.items.banana ? `Kela ${o.items.banana} aadha kg (kul ${o.items.banana * 0.5} kg) • ` : ''}${o.items.bread ? `Bread x${o.items.bread} • ` : ''}${o.items.dahi ? `Dahi x${o.items.dahi} packet` : ''}</small><br>
      <a href="${o.screenshot}" target="_blank">Screenshot dekho</a></div>`).join('') : '<p class="muted">Abhi tak koi order nahi hai.</p>'}
    </div>`;
}
async function renderAdmin() {
  app.innerHTML = tabsHtml() + '<div class="card"><div class="skeleton"></div></div>';
  const [totals, users, orders] = await Promise.all([api('/api/admin/totals'), api('/api/admin/users'), api('/api/admin/orders')]);
  const pending = users.filter(u => u.status === 'pending'), others = users.filter(u => u.status !== 'pending');
  app.innerHTML = tabsHtml() + `
    <div class="card"><h2>⚙️ Admin — Aaj ka Hisaab (${esc(totals.date)})</h2>
      <p>🥛 Aaj doodh layenge: <b>${esc(totals.duty.allotted || '—')}</b>${totals.duty.scheduledOnLeave ? ` <span class="muted">(<s>${esc(totals.duty.scheduled)}</s> On Leave)</span>` : ''}</p><br>
      <div class="kpis">
        <div class="kpi"><div class="n">${totals.fullCream}</div>Full Cream (500ml)</div>
        <div class="kpi"><div class="n">${totals.toned}</div>Toned (500ml)</div>
        <div class="kpi"><div class="n">${totals.bananaUnits}</div>Kela aadha kg (kul ${totals.bananaKg} kg)</div>
        <div class="kpi"><div class="n">${totals.bread}</div>Bread Packet</div>
        <div class="kpi"><div class="n">${totals.dahi || 0}</div>Dahi Packet</div>
        <div class="kpi"><div class="n">${totals.orderCount}</div>Total Orders</div>
        <div class="kpi"><div class="n">₹${totals.totalValue}</div>Total Amount</div>
      </div><br><button class="btn" onclick="copyReport()">📋 WhatsApp Report Copy Karo</button></div>
    <div class="card"><h3>👥 Pending Approvals (${pending.length})</h3>
      ${pending.length ? pending.map(u => `<div class="totalrow"><span><b>${esc(u.name)}</b><br><small class="muted">${esc(u.email)} • Fee ₹${u.fee}</small></span><span><button class="btn secondary" onclick="userAct('${u.id}','approve')">Approve</button> <button class="btn danger" onclick="userAct('${u.id}','reject')">Reject</button></span></div>`).join('') : '<p class="muted">Koi pending nahi hai.</p>'}
      <h3 style="margin-top:16px">Sab Users</h3>
      ${others.map(u => `<div class="totalrow"><span><b>${esc(u.name)}</b> ${u.role === 'admin' ? '<span class="badge green">ADMIN</span>' : ''}<br><small class="muted">${esc(u.email)} • ${esc(u.status)} • Fee ₹${u.fee}</small></span>${u.role !== 'admin' ? (u.status === 'blocked' ? `<button class="btn secondary" onclick="userAct('${u.id}','unblock')">Unblock</button>` : `<button class="btn danger" onclick="userAct('${u.id}','block')">Block</button>`) : ''}</div>`).join('')}</div>
    <div class="card"><h3>🧾 Aaj ke Orders</h3>
      ${orders.length ? orders.map(o => `<div style="border-bottom:1px solid var(--border);padding:8px 0"><b>${esc(o.studentName)}</b> <small class="muted">${esc(o.studentEmail)}</small><br><small>${o.items.fullCream ? `FC x${o.items.fullCream} ` : ''}${o.items.toned ? `Toned x${o.items.toned} ` : ''}${o.items.banana ? `Kela ${o.items.banana} aadha kg (${o.items.banana * 0.5} kg) ` : ''}${o.items.bread ? `Bread x${o.items.bread} ` : ''}${o.items.dahi ? `Dahi x${o.items.dahi} packet` : ''}</small> — <b>₹${o.total}</b> (fee ₹${o.fee}) • <a href="${o.screenshot}" target="_blank">Screenshot</a></div>`).join('') : '<p class="muted">Aaj abhi koi order nahi aaya.</p>'}</div>
    <div class="card"><h3>💰 Prices Settings (₹)</h3>
      ${PRODUCTS.map(p => `<label class="muted">${p.name} / ${p.unit}</label><input type="number" id="pr-${p.key}" value="${settings.prices[p.key]}">`).join('')}
      <button class="btn" onclick="savePrices()">Prices Save Karo</button>
      <h3 style="margin-top:18px">📱 UPI App Payment (Direct)</h3>
      <label class="muted">UPI ID (e.g. 98xxxxxx@paytm)</label>
      <input id="upiId" placeholder="e.g. 98xxxxxx@paytm" value="${esc(settings.upiId || '')}">
      <label class="muted">Payee Name (payment app me dikhega)</label>
      <input id="payeeName" placeholder="CampusDoodh" value="${esc(settings.payeeName || 'CampusDoodh')}">
      ${settings.upiId ? '<p class="muted">UPI ID set hai — checkout par students ko GPay / PhonePe / Paytm direct pay buttons dikhenge.</p>' : '<p class="muted">Note: UPI ID daalne ke baad hi checkout par direct UPI app pay buttons dikhenge.</p>'}
      <button class="btn" onclick="saveUpi()">UPI Settings Save Karo</button>
      <h3 style="margin-top:18px">📷 UPI QR Upload</h3>
      ${settings.qrUrl ? `<img class="qrimg" src="${settings.qrUrl}">` : '<p class="muted">Abhi QR nahi laga hai.</p>'}
      <input type="file" id="qrfile" accept="image/*"><button class="btn secondary" onclick="uploadQr()">QR Upload Karo</button></div>`;
}
async function userAct(id, act) { try { await api(`/api/admin/users/${id}/${act}`, { method: 'POST' }); toast('Ho gaya: ' + act); renderAdmin(); } catch (e) { toast(e.message); } }
async function savePrices() {
  const prices = {}; PRODUCTS.forEach(p => prices[p.key] = +$('#pr-' + p.key).value || 0);
  try { settings = await api('/api/admin/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prices }) }); toast('Prices save ho gaye'); } catch (e) { toast(e.message); }
}
async function saveUpi() {
  const upiId = $('#upiId').value.trim(), payeeName = $('#payeeName').value.trim();
  try { settings = await api('/api/admin/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ upiId, payeeName }) }); toast('UPI settings save ho gayi'); renderAdmin(); } catch (e) { toast(e.message); }
}
async function uploadQr() {
  const f = $('#qrfile').files[0]; if (!f) return toast('QR image select karo');
  const fd = new FormData(); fd.append('qr', f);
  try { settings = await api('/api/admin/qr', { method: 'POST', body: fd }); toast('QR upload ho gaya'); renderAdmin(); } catch (e) { toast(e.message); }
}
async function copyReport() {
  try { const r = await api('/api/report'); await navigator.clipboard.writeText(r.text); toast('WhatsApp report copy ho gaya 📋'); }
  catch (e) { toast(e.message); }
}
boot();
