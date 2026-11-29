import * as api from '../../lib/admin-api';
import type { Order, Status } from '../../lib/admin-api';
import { $, el, icon, naira, toast, when, ago, phoneDigits, button, busy, sheet, confirmSheet, holdButton, friendly } from './kit';

let filter: Status | 'all' = 'received';
let onChange: () => void = () => {};
export const ordersChanged = (cb: () => void) => { onChange = cb; };

const LABEL: Record<Status, string> = { received: 'New', approved: 'Approved', cancelled: 'Cancelled', delivered: 'Delivered' };
const EMPTY: Record<Status | 'all', string> = {
  received: 'No new orders right now. New ones appear here instantly.',
  approved: 'Nothing waiting for delivery.',
  delivered: 'No delivered orders yet.',
  cancelled: 'No cancelled orders.',
  all: 'No orders yet. Share your shop link to get the first one!',
};

export function pill(s: Status) {
  return el('span', `pill p-${s}`, LABEL[s]);
}

function card(o: Order) {
  const li = el('li');
  const b = el('button', `ocard s-${o.status}`, null, { type: 'button', 'aria-label': `Order ${o.ref} from ${o.customer_name}` });
  const top = el('div', 'ocard-top');
  top.append(el('span', 'oref', o.ref), pill(o.status));
  const who = el('div', 'ocard-who');
  who.append(el('strong', null, o.customer_name), el('span', 'muted', `${o.city} · ${ago(o.created_at)}`));
  const items = o.items.map((i) => `${i.quantity} × ${i.name}`).join(', ');
  const bottom = el('div', 'ocard-bottom');
  bottom.append(el('span', 'oitems', items), el('b', 'ototal', naira(o.total_ngn)));
  b.append(top, who, bottom);
  b.addEventListener('click', () => openOrder(o.id));
  li.append(b);
  return li;
}

export async function renderOrders() {
  const list = $('olist');
  if (!list.querySelector('.ocard:not(.sk)')) list.replaceChildren(...Array.from({ length: 3 }, () => { const s = el('li', 'ocard sk'); s.append(el('span', 'sk-line w40'), el('span', 'sk-line w80'), el('span', 'sk-line w30')); return s; }));
  try {
    const rows = await api.listOrders(filter);
    list.replaceChildren(...(rows.length ? rows.map(card) : [el('li', 'empty-note', EMPTY[filter])]));
  } catch (e) {
    list.replaceChildren(el('li', 'empty-note', friendly(e)));
  }
}

export function initOrders() {
  const seg = $('order-filter');
  seg.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.addEventListener('click', () => {
    filter = b.dataset.f as Status | 'all';
    seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    renderOrders();
  }));
  document.querySelectorAll<HTMLButtonElement>('[data-jump]').forEach((k) => k.addEventListener('click', () => {
    seg.querySelector<HTMLButtonElement>(`[data-f="${k.dataset.jump}"]`)?.click();
  }));
}

function timeline(o: Order) {
  const ol = el('ol', 'mini-tl');
  const row = (state: string, title: string, t: string | null) => {
    const li = el('li', state);
    li.append(el('span', 'mdot'), el('span', null, title), el('time', null, when(t)));
    return li;
  };
  ol.append(row('done', 'Received', o.created_at));
  if (o.status === 'cancelled') ol.append(row('stop', 'Cancelled', o.cancelled_at));
  else {
    ol.append(row(o.approved_at ? 'done' : 'now', o.approved_at ? 'Approved' : 'Waiting for your decision', o.approved_at));
    ol.append(row(o.delivered_at ? 'done' : o.approved_at ? 'now' : 'todo', 'Delivered', o.delivered_at));
  }
  return ol;
}

async function change(o: Order, next: Exclude<Status, 'received'>, btn: HTMLButtonElement | null, close: () => void) {
  if (btn) busy(btn, true, 'Saving…');
  try {
    await api.setStatus(o.id, next);
    toast(next === 'approved' ? `Order ${o.ref} approved` : next === 'cancelled' ? `Order ${o.ref} rejected` : `Order ${o.ref} marked as delivered`);
    navigator.vibrate?.(30);
    close();
    onChange();
  } catch (e) {
    toast(friendly(e));
    if (btn) busy(btn, false);
  }
}

export async function openOrder(id: string) {
  const o = await api.getOrder(id).catch(() => null);
  if (!o) { toast('This order could not be loaded.'); return; }
  sheet(`Order ${o.ref}`, (body, close) => {
    const head = el('div', 'od-head');
    head.append(pill(o.status), el('span', 'muted', `Placed ${when(o.created_at)}`));
    body.append(head);

    // customer
    const cust = el('section', 'od-block');
    cust.append(el('h3', null, 'Customer'));
    const name = el('p', 'od-name', o.customer_name);
    const addr = el('p', 'muted', `${o.address}, ${o.city}`);
    cust.append(name, el('p', 'od-phone', o.phone));
    if (o.email) cust.append(el('p', 'muted', o.email));
    cust.append(addr);
    const contact = el('div', 'contact');
    const digits = phoneDigits(o.phone);
    const call = el('a', 'a-chip', null, { href: `tel:+${digits}` }); call.append(icon('phone'), el('span', null, 'Call'));
    const wa = el('a', 'a-chip', null, { href: `https://wa.me/${digits}?text=${encodeURIComponent(`Hello ${o.customer_name.split(' ')[0]}, this is Salim Zamani Furnitures about your order ${o.ref}.`)}`, target: '_blank', rel: 'noopener noreferrer' });
    wa.append(icon('chat'), el('span', null, 'WhatsApp'));
    const map = el('a', 'a-chip', null, { href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${o.address}, ${o.city}, Nigeria`)}`, target: '_blank', rel: 'noopener noreferrer' });
    map.append(icon('map'), el('span', null, 'Map'));
    contact.append(call, wa, map);
    cust.append(contact);
    if (o.note) { const n = el('div', 'od-note'); n.append(el('b', null, 'Customer note'), el('p', null, o.note)); cust.append(n); }
    body.append(cust);

    // items
    const its = el('section', 'od-block');
    its.append(el('h3', null, 'Items'));
    const ul = el('ul', 'od-items');
    for (const i of o.items) {
      const li = el('li');
      const t = el('span'); t.append(el('span', null, i.name), el('small', 'muted', `${i.quantity} × ${naira(i.unit_price_ngn)}`));
      li.append(t, el('b', null, naira(i.line_total_ngn)));
      ul.append(li);
    }
    its.append(ul);
    const tot = el('p', 'od-total'); tot.append(el('span', null, 'Total'), el('b', null, naira(o.total_ngn)));
    its.append(tot, el('p', 'muted small', 'Prices are fixed at the moment the customer ordered. No payment was taken online.'));
    body.append(its);

    // progress
    const prog = el('section', 'od-block');
    prog.append(el('h3', null, 'Progress'), timeline(o));
    body.append(prog);

    // private note
    const noteB = el('section', 'od-block');
    noteB.append(el('h3', null, 'Your private note'));
    const ta = el('textarea', 'a-input', null, { rows: '2', maxlength: '2000', placeholder: 'e.g. Paid deposit, deliver Saturday' }) as HTMLTextAreaElement;
    ta.value = o.admin_note;
    const saveNote = button('Save note', 'a-btn small');
    saveNote.addEventListener('click', async () => {
      busy(saveNote, true, 'Saving…');
      try { await api.setOrderNote(o.id, ta.value); toast('Note saved'); } catch (e) { toast(friendly(e)); }
      busy(saveNote, false);
    });
    noteB.append(ta, saveNote);
    body.append(noteB);

    // actions
    const act = el('div', 'od-actions');
    if (o.status === 'received') {
      const rej = button('Reject', 'a-btn danger', 'close');
      const app = button('Approve order', 'a-btn gold', 'check2');
      rej.addEventListener('click', async () => {
        if (await confirmSheet('Reject this order?', `Order ${o.ref} from ${o.customer_name} will be cancelled. The customer will see "Cancelled" on their tracking page. This can't be undone.`, 'Yes, reject', 'danger')) change(o, 'cancelled', rej, close);
      });
      app.addEventListener('click', async () => {
        if (await confirmSheet('Approve this order?', `You're confirming order ${o.ref} for ${naira(o.total_ngn)}. The customer will see "Approved" and you'll arrange payment and delivery with them. Next step after this: delivery.`, 'Approve')) change(o, 'approved', app, close);
      });
      act.append(rej, app);
    } else if (o.status === 'approved') {
      const del = button('Mark as delivered', 'a-btn gold wide', 'truck');
      del.addEventListener('click', () => {
        // Two confirmations: this sheet, then a press-and-hold.
        sheet('Confirm delivery', (b2, close2) => {
          b2.append(el('p', 'sheet-text', `Has order ${o.ref} been delivered to ${o.customer_name}? The customer will see "Delivered". This can't be undone.`));
          b2.append(el('p', 'hold-hint', 'Press and hold the button for 2 seconds to confirm.'));
          const hold = holdButton('Hold to confirm delivery', 2000, () => { change(o, 'delivered', null, () => { close2(); close(); }); });
          const back = button('Not yet', 'a-btn');
          back.addEventListener('click', close2);
          const row = el('div', 'row-btns'); row.append(back, hold);
          b2.append(row);
        });
      });
      act.append(del);
    } else {
      act.append(el('p', 'muted final', o.status === 'delivered' ? 'This order is complete.' : 'This order was cancelled.'));
    }
    body.append(act);
  }, { wide: true });
}
