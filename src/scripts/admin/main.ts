import * as api from '../../lib/admin-api';
import { $, el, icon, naira, toast, when, button, busy, confirmSheet, otpInputs, friendly, sheet } from './kit';
import { initOrders, renderOrders, ordersChanged } from './orders';
import { initProducts, loadProducts, productsChanged } from './products';

// The dashboard must never be shown inside another site's frame (clickjacking).
if (window.top !== window.self) { document.body.replaceChildren(); throw new Error('framed'); }

const views = ['boot', 'v-login', 'v-enrol', 'v-otp', 'v-denied', 'app'] as const;
function show(id: (typeof views)[number]) { for (const v of views) $(v).hidden = v !== id; }

// ---------------- sign in ----------------
const loginForm = $<HTMLFormElement>('login-form');
$('l-eye').addEventListener('click', () => {
  const i = $<HTMLInputElement>('l-pass');
  const showing = i.type === 'text';
  i.type = showing ? 'password' : 'text';
  $('l-eye').replaceChildren(icon(showing ? 'eye' : 'eyeoff'));
  $('l-eye').setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
});
loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $<HTMLButtonElement>('login-btn');
  const email = $<HTMLInputElement>('l-email').value.trim();
  const pass = $<HTMLInputElement>('l-pass').value;
  $('login-err').textContent = '';
  if (!email || !pass) { $('login-err').textContent = 'Enter your email and password.'; return; }
  busy(btn, true, 'Signing in…');
  try { await api.signIn(email, pass); $<HTMLInputElement>('l-pass').value = ''; await route(); }
  catch (err) { $('login-err').textContent = friendly(err); }
  busy(btn, false);
});

// ---------------- 2FA ----------------
let factorId = '';
const enrolOtp = otpInputs(document.querySelector('[data-otp="enrol"]')!, () => $('enrol-btn').click());
const loginOtp = otpInputs(document.querySelector('[data-otp="login"]')!, () => $('otp-btn').click());

async function startEnrol() {
  show('v-enrol');
  $('enrol-err').textContent = '';
  try {
    const f = await api.enroll("Salim's phone");
    factorId = f.id;
    $<HTMLImageElement>('qr').src = f.qr; // data: SVG from Supabase
    $('secret').textContent = f.secret.replace(/(.{4})/g, '$1 ').trim();
    $('copy-secret').onclick = async () => { try { await navigator.clipboard.writeText(f.secret); toast('Setup key copied'); } catch { toast('Press and hold the key to copy it'); } };
    enrolOtp.focus();
  } catch (e) { $('enrol-err').textContent = friendly(e); }
}
$('enrol-btn').addEventListener('click', async () => {
  const btn = $<HTMLButtonElement>('enrol-btn');
  if (btn.disabled) return;
  $('enrol-err').textContent = '';
  busy(btn, true, 'Checking…');
  try { await api.verifyCode(factorId, enrolOtp.value()); toast('Protection is on'); await route(); }
  catch (e) { $('enrol-err').textContent = friendly(e); enrolOtp.shake(); enrolOtp.clear(); }
  busy(btn, false);
});
$('otp-btn').addEventListener('click', async () => {
  const btn = $<HTMLButtonElement>('otp-btn');
  if (btn.disabled) return;
  $('otp-err').textContent = '';
  busy(btn, true, 'Checking…');
  try { await api.verifyCode(factorId, loginOtp.value()); await route(); }
  catch (e) { $('otp-err').textContent = friendly(e); loginOtp.shake(); loginOtp.clear(); }
  busy(btn, false);
});
for (const id of ['enrol-cancel', 'otp-cancel', 'denied-out']) $(id).addEventListener('click', async () => { await api.signOut(); show('v-login'); });

// ---------------- routing by auth state ----------------
async function route() {
  if (!(await api.hasSession())) { show('v-login'); $<HTMLInputElement>('l-email').focus(); return; }
  try {
    const level = await api.aal();
    if (level.current !== 'aal2') {
      const verified = (await api.factors()).filter((f) => f.status === 'verified');
      if (!verified.length) return startEnrol();
      factorId = verified[0].id;
      show('v-otp');
      loginOtp.clear();
      return;
    }
    const st = await api.status();
    if (!st.is_admin) {
      $('denied-msg').textContent = st.is_listed ? 'Your session has expired. Please sign in again.' : "This account can't manage the shop.";
      if (st.is_listed) { await api.signOut(); show('v-login'); $('login-err').textContent = 'Your 12-hour session ended. Please sign in again.'; return; }
      show('v-denied');
      return;
    }
    await openApp(st.session_expires_at);
  } catch (e) {
    show('v-login');
    $('login-err').textContent = friendly(e);
  }
}

// ---------------- the app ----------------
let started = false;
let expiryTimer: number | undefined;
async function refreshStats() {
  try {
    const s = await api.stats();
    $('k-new').textContent = String(s.new_orders);
    $('k-go').textContent = String(s.to_deliver);
    $('k-done').textContent = String(s.delivered_month);
    $('k-rev').textContent = naira(s.revenue_month);
    const badge = $('badge-orders');
    badge.hidden = s.new_orders === 0;
    badge.textContent = String(s.new_orders);
    document.title = `${s.new_orders ? `(${s.new_orders}) ` : ''}Dashboard · Salim Zamani`;
    $('kpis').classList.toggle('attention', s.new_orders > 0);
  } catch (e) { if (/session|not allowed|42501/i.test(friendly(e))) route(); }
}

function greet() {
  const h = Number(new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', hour: 'numeric', hour12: false }).format(new Date()));
  $('hello').textContent = `${h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'}, Salim`;
  $('today').textContent = new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
}

function sessionClock(expiresAt: string | null) {
  clearTimeout(expiryTimer);
  if (!expiresAt) return;
  const end = new Date(expiresAt).getTime();
  $('session-txt').textContent = `Until ${when(expiresAt, false)}`;
  $('acct-session').textContent = `For your security you'll be asked to sign in again at ${when(expiresAt)}.`;
  expiryTimer = window.setTimeout(async () => {
    await api.signOut();
    show('v-login');
    $('login-err').textContent = 'Your 12-hour session ended. Please sign in again.';
  }, Math.max(0, end - Date.now()));
}

function switchTab(name: string) {
  document.querySelectorAll<HTMLButtonElement>('.tab').forEach((t) => {
    const on = t.dataset.tab === name;
    if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  });
  for (const v of ['orders', 'products', 'featured', 'settings']) $(`t-${v}`).hidden = v !== name;
  if (name === 'settings') renderAccount();
  $('app').scrollTo?.({ top: 0 });
  window.scrollTo({ top: 0 });
}

async function renderAccount() {
  $('acct-email').textContent = await api.userEmail();
  const list = $('devs');
  const fs = (await api.factors().catch(() => [])).filter((f) => f.status === 'verified');
  list.replaceChildren(...fs.map((f) => {
    const li = el('li');
    const t = el('span', 'prow-txt'); t.append(el('strong', null, f.friendly_name), el('span', 'muted', `Added ${when(f.created_at)}`));
    li.append(icon('device'), t);
    if (fs.length > 1) {
      const rm = button('Remove', 'a-btn small danger');
      rm.addEventListener('click', async () => {
        if (!(await confirmSheet('Remove this device?', `"${f.friendly_name}" will no longer be able to give sign-in codes.`, 'Remove', 'danger'))) return;
        try { await api.removeFactor(f.id); toast('Device removed'); renderAccount(); } catch (e) { toast(friendly(e)); }
      });
      li.append(rm);
    }
    return li;
  }));
}

function addBackupDevice() {
  sheet('Add a backup device', async (body, close) => {
    body.append(el('p', 'sheet-text', 'On the second phone, open an authenticator app, tap + and scan this code. Then type the 6-digit code it shows.'));
    const qr = el('img', 'qr-img', null, { alt: 'QR code for the backup device', width: '176', height: '176' }) as HTMLImageElement;
    const key = el('code', 'key', '…');
    const wrap = el('div', 'qr-wrap'); wrap.append(qr);
    const group = el('div', 'otp');
    for (let i = 0; i < 6; i++) group.append(el('input', null, null, { inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '1', 'aria-label': `Digit ${i + 1}` }));
    const err = el('p', 'a-err', null, { role: 'alert' });
    const ok = button('Add device', 'a-btn gold wide');
    body.append(wrap, key, group, err, ok);
    let id = '';
    const otp = otpInputs(group, () => ok.click());
    try {
      const f = await api.enroll('Backup device');
      id = f.id; qr.src = f.qr; key.textContent = f.secret.replace(/(.{4})/g, '$1 ').trim();
    } catch (e) { err.textContent = friendly(e); }
    ok.addEventListener('click', async () => {
      busy(ok, true, 'Checking…');
      try { await api.verifyCode(id, otp.value()); toast('Backup device added'); close(); renderAccount(); }
      catch (e) { err.textContent = friendly(e); otp.shake(); otp.clear(); }
      busy(ok, false);
    });
  });
}

function strength(pw: string, email: string): string {
  if (pw.length < 12) return 'Use at least 12 characters.';
  if (pw.length > 72) return 'Use 72 characters or fewer.';
  if (!/[a-z]/i.test(pw) || !/\d/.test(pw)) return 'Mix letters and numbers.';
  const local = email.split('@')[0].toLowerCase();
  if (local.length > 3 && pw.toLowerCase().includes(local)) return "Don't use your email in the password.";
  if (/^(.)\1+$/.test(pw) || /(password|123456|qwerty|salim|zamani|furniture)/i.test(pw)) return 'That password is too easy to guess.';
  return '';
}

function changePassword() {
  let step: 'form' | 'code' | 'done' = 'form';
  sheet('Change password', (body, close) => {
    const field = (label: string, id: string, auto: string) => {
      const f = el('div', 'a-field');
      const i = el('input', null, null, { id, type: 'password', autocomplete: auto, maxlength: '72' }) as HTMLInputElement;
      f.append(el('label', null, label, { for: id }), i);
      return { f, i };
    };
    const cur = field('Current password', 'cp-cur', 'current-password');
    const nw = field('New password', 'cp-new', 'new-password');
    const again = field('Type the new password again', 'cp-again', 'new-password');
    const hint = el('p', 'muted small', 'At least 12 characters, with letters and numbers. A short sentence works well, e.g. "my blue gate 1984".');
    const group = el('div', 'otp');
    for (let i = 0; i < 6; i++) group.append(el('input', null, null, { inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '1', 'aria-label': `Digit ${i + 1}` }));
    const codeBox = el('div', 'cp-code');
    codeBox.append(el('p', 'sheet-text', 'Now enter the 6-digit code from your authenticator app.'), group);
    codeBox.hidden = true;
    const err = el('p', 'a-err', null, { role: 'alert' });
    const go = button('Continue', 'a-btn gold wide');
    body.append(cur.f, nw.f, again.f, hint, codeBox, err, go);
    const otp = otpInputs(group, () => go.click());
    let next = '';
    go.addEventListener('click', async () => {
      err.textContent = '';
      if (step === 'form') {
        next = nw.i.value;
        const weak = strength(next, await api.userEmail());
        if (!cur.i.value) { err.textContent = 'Enter your current password.'; cur.i.focus(); return; }
        if (weak) { err.textContent = weak; nw.i.focus(); return; }
        if (next !== again.i.value) { err.textContent = "The two new passwords don't match."; again.i.focus(); return; }
        if (next === cur.i.value) { err.textContent = 'The new password must be different.'; nw.i.focus(); return; }
        busy(go, true, 'Checking…');
        try {
          await api.checkPassword(cur.i.value);
          step = 'code';
          cur.f.hidden = nw.f.hidden = again.f.hidden = hint.hidden = true;
          codeBox.hidden = false;
          busy(go, false);
          go.replaceChildren(el('span', null, 'Change password'));
          otp.focus();
        } catch (e) { err.textContent = friendly(e); busy(go, false); }
        cur.i.value = '';
        return;
      }
      if (step === 'code') {
        busy(go, true, 'Changing…');
        try {
          await api.verifyAnyFactor(otp.value());
          await api.setNewPassword(next);
          next = '';
          step = 'done';
          toast('Password changed. Other devices were signed out.');
          close();
        } catch (e) { err.textContent = friendly(e); otp.shake(); otp.clear(); busy(go, false); }
      }
    });
    setTimeout(() => cur.i.focus(), 300);
  }, {
    // Closing after the password check but before the code leaves a half-verified session:
    // send them through the normal code screen.
    onClose: () => { if (step === 'code') setTimeout(route, 350); },
  });
}

async function openApp(expiresAt: string | null) {
  show('app');
  greet();
  sessionClock(expiresAt);
  if (!started) {
    started = true;
    initOrders();
    initProducts();
    document.querySelectorAll<HTMLButtonElement>('.tab').forEach((t) => t.addEventListener('click', () => switchTab(t.dataset.tab!)));
    $('add-device').addEventListener('click', addBackupDevice);
    $('change-pass').addEventListener('click', changePassword);
    $('out').addEventListener('click', async () => { await api.signOut(); location.reload(); });
    $('out-all').addEventListener('click', async () => {
      if (!(await confirmSheet('Sign out on all devices?', 'Every phone or computer signed in to this dashboard will be signed out, including this one.', 'Sign out everywhere', 'danger'))) return;
      await api.signOut(true);
      location.reload();
    });
    ordersChanged(() => { refreshStats(); renderOrders(); });
    productsChanged(() => refreshStats());
    // New orders arrive live; a gentle poll covers flaky connections.
    api.onNewOrder(() => {
      toast('New order received!');
      navigator.vibrate?.([80, 60, 80]);
      refreshStats();
      renderOrders();
    });
    setInterval(() => { if (document.visibilityState === 'visible') { refreshStats(); } }, 60_000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { refreshStats(); renderOrders(); } });
  }
  refreshStats();
  renderOrders();
  loadProducts();
}

route();
