import { trackOrder, savedOrders, isToken, trackHref, type Tracked } from '../lib/orders';
import { waLink } from '../lib/config';
import { el, icon, naira } from './ui';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const token = new URLSearchParams(location.search).get('t') ?? '';
const when = (iso: string | null) => (iso ? new Intl.DateTimeFormat('en-NG', {
  timeZone: 'Africa/Lagos', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
}).format(new Date(iso)) : '');

type StepState = 'done' | 'now' | 'todo' | 'stop';
function step(state: StepState, iconName: string, title: string, text: string, time = '') {
  const li = el('li', `step ${state}`);
  const dot = el('span', 'dot');
  dot.append(icon(state === 'stop' ? 'close' : state === 'now' ? iconName : 'check2'));
  const body = el('div');
  const h = el('h3', null, title);
  if (state === 'now') h.append(el('span', 'badge', 'In progress'));
  body.append(h, el('p', null, text));
  if (time) body.append(el('time', null, time));
  li.append(dot, body);
  if (state === 'now') li.setAttribute('aria-current', 'step');
  return li;
}

function render(o: Tracked) {
  document.title = `Order ${o.order_ref} · Salim Zamani Furnitures`;
  $('t-title').textContent = o.first_name ? `Hello ${o.first_name}` : 'Your order';
  $('t-sub').textContent = `Order ${o.order_ref} · placed ${when(o.created_at)}`;
  const s = o.status;
  const steps = [
    step('done', 'check2', 'Received', 'We have your order. No payment has been taken.', when(o.created_at)),
    step(s === 'received' ? 'now' : 'done', 'clock', 'Processing',
      s === 'received' ? "Salim Zamani Furnitures is reviewing your order and will contact you soon." : 'Your order has been reviewed.'),
    s === 'cancelled'
      ? step('stop', 'close', 'Cancelled', 'This order was cancelled. Message us on WhatsApp if you have any questions.', when(o.cancelled_at))
      : step(s === 'received' ? 'todo' : 'done', 'check2', 'Approved',
        s === 'received' ? 'Waiting for approval.' : "Your order is confirmed. We'll arrange payment and delivery with you.", when(o.approved_at)),
  ];
  if (s !== 'cancelled') steps.push(step(s === 'delivered' ? 'done' : s === 'approved' ? 'now' : 'todo', 'truck', 'Delivered',
    s === 'delivered' ? 'Delivered. Enjoy your new furniture!' : s === 'approved' ? 'Your furniture is being prepared for delivery.' : 'Not delivered yet.',
    when(o.delivered_at)));
  $('timeline').replaceChildren(...steps);
  $('timeline').dataset.status = s;
  $('t-items').replaceChildren(...o.items.map((i) => {
    const li = el('li', 'co-item');
    const t = el('span', 'co-name');
    t.append(el('span', null, i.name), el('small', 'muted', `Qty ${i.quantity}`));
    li.append(t, el('strong', null, naira(i.line_total_ngn)));
    return li;
  }));
  $('t-total').textContent = naira(o.total_ngn);
  $<HTMLAnchorElement>('t-wa').href = waLink(`Hello Salim Zamani Furnitures, I'm asking about my order ${o.order_ref}.`);
}

let loading = false;
async function loadOne(quiet = false) {
  if (loading) return;
  loading = true;
  $('state-error').hidden = true;
  const btn = $<HTMLButtonElement>('t-refresh');
  btn.classList.add('busy');
  try {
    const o = await trackOrder(token);
    if (!o) { $('one').hidden = true; $('state-missing').hidden = false; $<HTMLAnchorElement>('missing-wa').href = waLink('Hello Salim Zamani Furnitures, I need help finding my order.'); return; }
    $('one').hidden = false;
    render(o);
  } catch {
    if (!quiet) { $('one').hidden = true; $('state-error').hidden = false; }
  } finally {
    loading = false;
    btn.classList.remove('busy');
  }
}

function showList() {
  $('list').hidden = false;
  const mine = savedOrders();
  $('list-empty').hidden = mine.length > 0;
  $('mine').replaceChildren(...mine.map((o) => {
    const li = el('li');
    const a = el('a', 'mine-row glass', null, { href: trackHref(o.token) });
    const t = el('span', 'co-name');
    t.append(el('strong', null, `Order ${o.ref}`), el('small', 'muted', o.at ? `Placed ${when(o.at)}` : ''));
    a.append(icon('truck'), t, icon('right'));
    li.append(a);
    return li;
  }));
  $<HTMLFormElement>('paste').addEventListener('submit', (e) => {
    e.preventDefault();
    const m = $<HTMLInputElement>('paste-in').value.match(/[?&]t=([0-9a-f]{64})\b/);
    if (!m) { $('paste-err').textContent = "That doesn't look like a tracking link. It should end with ?t= followed by a long code."; return; }
    location.href = trackHref(m[1]);
  });
}

if (isToken(token)) {
  $('one').hidden = false;
  loadOne();
  $('t-refresh').addEventListener('click', () => loadOne());
  $('retry').addEventListener('click', () => loadOne());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') loadOne(true); });
} else {
  showList();
}
