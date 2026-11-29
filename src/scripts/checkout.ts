import { getCart, clearCart } from '../lib/cart';
import { getProductsByIds, imageUrl, type Product } from '../lib/catalog';
import { ORDER_FUNCTION_URL, SUPABASE_PUBLISHABLE_KEY, TURNSTILE_SITE_KEY, waLink } from '../lib/config';
import { el, icon, naira, fadeImg, toast } from './ui';
import { saveOrder, trackHref, isToken } from '../lib/orders';

declare global {
  interface Window { turnstile?: { render: (el: HTMLElement, o: Record<string, unknown>) => string; reset: (id?: string) => void } }
}

const DEMO = import.meta.env.PUBLIC_DEMO === '1';
const SITE_KEY = DEMO ? 'local-preview' : TURNSTILE_SITE_KEY;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const form = $<HTMLFormElement>('co-form');
const place = $<HTMLButtonElement>('place');
const msg = $('form-msg');
let products = new Map<string, Product>();
let token = '';
let widgetId: string | undefined;
let sending = false;

const PHONE = /^\+?[0-9][0-9 ()-]{6,19}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const val = (n: string) => (form.elements.namedItem(n) as HTMLInputElement).value.trim();

function lines() {
  return getCart().map((l) => ({ ...l, p: products.get(l.id) })).filter((l): l is typeof l & { p: Product } => Boolean(l.p));
}

function skeletonSummary() {
  $('co-items').replaceChildren(...Array.from({ length: 2 }, () => {
    const li = el('li', 'co-item sk');
    li.append(el('span', 'co-thumb'), el('span', 'sk-line w80'));
    return li;
  }));
  $('co-total').replaceChildren(el('span', 'sk-line w40 inline'));
}

function renderSummary() {
  const ls = lines();
  $('co-items').replaceChildren(...ls.map((l) => {
    const li = el('li', 'co-item');
    const th = el('span', 'co-thumb');
    if (l.p.images[0]) { const img = el('img'); img.src = imageUrl(l.p.images[0]); img.alt = ''; fadeImg(img); th.append(img); }
    const t = el('span', 'co-name');
    t.append(el('span', null, l.p.name), el('small', 'muted', `${l.qty} × ${naira(l.p.price_ngn)}`));
    li.append(th, t, el('strong', null, naira(l.p.price_ngn * l.qty)));
    return li;
  }));
  $('co-total').textContent = naira(ls.reduce((s, l) => s + l.p.price_ngn * l.qty, 0));
}

function setErr(name: string, text: string) {
  const input = form.elements.namedItem(name) as HTMLInputElement;
  const e = document.getElementById(`e-${name}`);
  if (e) e.textContent = text;
  input.setAttribute('aria-invalid', String(Boolean(text)));
}

function check(forWhatsApp: boolean) {
  const errs: [string, string][] = [];
  const name = val('name'), phone = val('phone'), email = val('email'), address = val('address'), city = val('city');
  errs.push(['name', name.length < 2 ? 'Please enter your full name.' : '']);
  errs.push(['phone', forWhatsApp && !phone ? '' : PHONE.test(phone) ? '' : 'Please enter a valid phone number, e.g. 0801 234 5678.']);
  errs.push(['email', email && !EMAIL.test(email) ? 'That email address looks incomplete.' : '']);
  errs.push(['address', address.length < 5 ? 'Please enter your delivery address.' : '']);
  errs.push(['city', city.length < 2 ? 'Please enter your city or area.' : '']);
  errs.forEach(([n, t]) => setErr(n, t));
  const first = errs.find(([, t]) => t);
  if (first) (form.elements.namedItem(first[0]) as HTMLElement).focus();
  return !first;
}

function customer() {
  return { name: val('name'), phone: val('phone'), email: val('email'), address: val('address'), city: val('city'), note: val('note') };
}

function whatsappText(ref?: string, trackUrl?: string) {
  const c = customer();
  const ls = lines();
  const total = ls.reduce((s, l) => s + l.p.price_ngn * l.qty, 0);
  return [
    ref ? `Hello Salim Zamani Furnitures, I just placed order ${ref} on your website.` : `Hello Salim Zamani Furnitures, I'd like to order:`,
    '',
    ...ls.map((l) => `• ${l.qty} × ${l.p.name}: ${naira(l.p.price_ngn * l.qty)}`),
    '',
    `Estimated total: ${naira(total)} (to be confirmed)`,
    '',
    `Name: ${c.name}`,
    ...(c.phone ? [`Phone: ${c.phone}`] : []),
    `Address: ${c.address}, ${c.city}`,
    ...(c.note ? [`Note: ${c.note}`] : []),
    ...(trackUrl ? ['', `Track my order: ${trackUrl}`] : []),
  ].join('\n');
}

function tsStatus(state: 'wait' | 'ok' | 'err', text: string) {
  const st = $('ts-status');
  st.hidden = false;
  st.dataset.state = state;
  st.replaceChildren(state === 'wait' ? el('span', 'spin', null, { 'aria-hidden': 'true' }) : icon(state === 'ok' ? 'shield' : 'alert'), el('span', null, text));
  if (!sending) place.disabled = state !== 'ok';
}

function loadTurnstile() {
  const box = $('ts');
  if (!SITE_KEY) {
    place.disabled = true;
    box.append(el('p', 'muted', 'Online ordering opens soon. You can send your order on WhatsApp right now.'));
    return;
  }
  if (DEMO) { token = 'local-preview'; tsStatus('ok', 'Secure checkout verified'); return; } // local screenshots only
  tsStatus('wait', 'Checking your connection is secure…');
  const s = document.createElement('script');
  s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  s.async = true;
  s.onload = () => {
    widgetId = window.turnstile?.render(box, {
      sitekey: SITE_KEY, action: 'order', theme: 'auto', appearance: 'interaction-only',
      callback: (t: string) => { token = t; tsStatus('ok', 'Secure checkout verified'); },
      'before-interactive-callback': () => tsStatus('wait', 'Please tick the box below to continue'),
      'expired-callback': () => { token = ''; tsStatus('wait', 'Re-checking…'); try { window.turnstile?.reset(widgetId); } catch { /* ignore */ } },
      'error-callback': () => { token = ''; tsStatus('err', "Security check didn't load. Refresh the page, or send your order on WhatsApp."); },
    });
  };
  s.onerror = () => tsStatus('err', "Security check couldn't load. Refresh the page, or send your order on WhatsApp.");
  document.head.append(s);
}

async function submit(e: Event) {
  e.preventDefault();
  if (sending) return;
  msg.textContent = '';
  if (!check(false)) return;
  if (!lines().length) { msg.textContent = 'Your cart is empty.'; return; }
  if (!token) { msg.textContent = 'Please wait a moment for the security check, then try again.'; return; }
  sending = true;
  place.disabled = true;
  place.classList.add('busy');
  place.replaceChildren(el('span', 'spin', null, { 'aria-hidden': 'true' }), el('span', null, 'Placing order…'));
  const payload = {
    customer: customer(),
    items: getCart().map((l) => ({ product_id: l.id, quantity: l.qty })),
    turnstileToken: token,
    website: (form.elements.namedItem('website') as HTMLInputElement).value,
  };
  try {
    let res: { ok: boolean; ref?: string; total_ngn?: number; items?: any[]; error?: string; track?: string };
    let status = 200;
    if (DEMO) {
      await new Promise((r) => setTimeout(r, 900));
      const ls = lines();
      res = { ok: true, track: '0'.repeat(64), ref: 'SZ-DEMO0000', total_ngn: ls.reduce((s, l) => s + l.p.price_ngn * l.qty, 0),
        items: ls.map((l) => ({ name: l.p.name, quantity: l.qty, line_total_ngn: l.p.price_ngn * l.qty })) };
    } else {
      const r = await fetch(ORDER_FUNCTION_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}` },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(20000),
      });
      status = r.status;
      res = await r.json().catch(() => ({ ok: false }));
    }
    if (!res.ok || !res.ref) {
      msg.textContent = typeof res.error === 'string' ? res.error.slice(0, 200)
        : status >= 500 ? 'We could not place your order. Please try again or send it on WhatsApp.' : 'Something went wrong. Please try again.';
      throw new Error('order failed');
    }
    showDone(res.ref, Number(res.total_ngn), Array.isArray(res.items) ? res.items : [], isToken(res.track) ? res.track : '');
  } catch (err) {
    if (!msg.textContent) msg.textContent = 'We could not reach the shop. Check your connection and try again, or send your order on WhatsApp.';
    token = '';
    place.classList.remove('busy');
    place.replaceChildren(icon('check', ''), el('span', null, 'Place order'));
    tsStatus('wait', 'Re-checking…');
    try { window.turnstile?.reset(widgetId); } catch { /* ignore */ }
  } finally {
    sending = false;
  }
}

function showDone(ref: string, total: number, items: any[], token: string) {
  const c = customer();
  const url = token ? new URL(trackHref(token), location.origin).href : '';
  if (token) {
    saveOrder(ref, token);
    $<HTMLAnchorElement>('done-track').href = trackHref(token);
    $('done-link').textContent = url;
    $('done-trackbox').hidden = false;
    $('done-copy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(url); toast('Tracking link copied'); }
      catch { toast('Press and hold the link to copy it'); }
    });
  }
  $('done-wa').setAttribute('href', waLink(whatsappText(ref, url)));
  clearCart();
  $('co-main').hidden = true;
  document.querySelector('.page-title')!.textContent = 'Thank you!';
  $('done-ref').textContent = ref;
  $('done-msg').textContent = `We'll call or WhatsApp you on ${c.phone} to confirm the price, payment and delivery. No payment has been taken.`;
  $('done-items').replaceChildren(...items.slice(0, 20).map((i) => {
    const li = el('li', 'co-item');
    const t = el('span', 'co-name');
    t.append(el('span', null, String(i.name ?? '')), el('small', 'muted', `Qty ${Number(i.quantity) || 1}`));
    li.append(t, el('strong', null, naira(Number(i.line_total_ngn) || 0)));
    return li;
  }));
  $('done-total').textContent = naira(total);
  const done = $('done');
  done.hidden = false;
  done.focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

$('wa-order').addEventListener('click', () => {
  msg.textContent = '';
  if (!check(true)) return;
  if (!lines().length) { msg.textContent = 'Your cart is empty.'; return; }
  const w = window.open(waLink(whatsappText()), '_blank', 'noopener');
  if (!w) location.href = waLink(whatsappText());
});
form.addEventListener('submit', submit);
form.addEventListener('input', (e) => {
  const t = e.target as HTMLInputElement;
  if (t.getAttribute('aria-invalid') === 'true') setErr(t.name, '');
});

async function init() {
  const cart = getCart();
  if (!cart.length) { $('co-main').hidden = true; $('state-empty').hidden = false; return; }
  skeletonSummary();
  loadTurnstile();
  try {
    products = await getProductsByIds(cart.map((l) => l.id));
    if (lines().length !== cart.length) { location.replace(`${import.meta.env.BASE_URL}cart/`); return; } // something became unavailable
    renderSummary();
  } catch {
    $('co-items').replaceChildren(el('li', 'muted', "We couldn't load your items. Check your connection and refresh."));
    place.disabled = true;
  }
}
init();
