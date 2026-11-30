import { getCart, setQty, removeFromCart, MAX_QTY } from '../lib/cart';
import { getProductsByIds, imageUrl, type Product } from '../lib/catalog';
import { el, icon, productHref, fadeImg } from './ui';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const lines = $('lines');
let products = new Map<string, Product>();

function render() {
  const cart = getCart();
  $('loading').hidden = true;
  $('state-error').hidden = true;
  if (!cart.length) { $('cart-main').hidden = true; $('state-empty').hidden = false; return; }
  $('state-empty').hidden = true;
  $('cart-main').hidden = false;
  let count = 0, unavailable = 0;
  lines.replaceChildren(...cart.map((l) => {
    const p = products.get(l.id);
    const li = el('li', 'cline');
    const rm = el('button', 'cline-rm', null, { type: 'button', 'aria-label': p ? `Remove ${p.name}` : 'Remove item' });
    rm.append(icon('trash'));
    rm.addEventListener('click', () => { li.classList.add('leaving'); setTimeout(() => removeFromCart(l.id), 260); });
    if (!p) {
      unavailable++;
      li.classList.add('gone');
      const ph = el('div', 'cline-ph'); ph.append(icon('sofa'));
      const info = el('div', 'cline-info');
      info.append(el('strong', null, 'No longer available'), el('span', 'muted', 'This piece was sold or taken down. Remove it to continue.'));
      li.append(ph, info, rm);
      return li;
    }
    count += l.qty;
    const a = el('a', 'cline-ph', null, { href: productHref(p.id), tabindex: '-1', 'aria-hidden': 'true' });
    if (p.images[0]) { const img = el('img'); img.src = imageUrl(p.images[0]); img.alt = ''; img.loading = 'lazy'; a.append(fadeImg(img)); }
    else a.append(icon('sofa'));
    const info = el('div', 'cline-info');
    const name = el('a', 'cline-name', p.name, { href: productHref(p.id) });
    info.append(name);
    const q = el('div', 'qty sm', null, { role: 'group', 'aria-label': `Quantity of ${p.name}` });
    const down = el('button', null, null, { type: 'button', 'aria-label': 'Decrease quantity' });
    const up = el('button', null, null, { type: 'button', 'aria-label': 'Increase quantity' });
    down.append(icon(l.qty === 1 ? 'trash' : 'minus')); up.append(icon('plus'));
    down.addEventListener('click', () => (l.qty === 1 ? rm.click() : setQty(l.id, l.qty - 1)));
    up.addEventListener('click', () => setQty(l.id, Math.min(MAX_QTY, l.qty + 1)));
    up.disabled = l.qty >= MAX_QTY;
    q.append(down, el('output', null, String(l.qty)), up);
    const bottom = el('div', 'cline-bottom'); bottom.append(q);
    info.append(bottom);
    li.append(a, info, rm);
    return li;
  }));
  $('sum-count').textContent = String(count);
  const go = $<HTMLAnchorElement>('to-checkout');
  const blocked = unavailable > 0 || count === 0;
  go.classList.toggle('disabled', blocked);
  go.setAttribute('aria-disabled', String(blocked));
}

async function load() {
  const cart = getCart();
  if (!cart.length) return render();
  skeletonLines(cart.length);
  try {
    products = await getProductsByIds(cart.map((l) => l.id));
    render();
  } catch {
    $('loading').hidden = true;
    $('cart-main').hidden = true;
    $('state-error').hidden = false;
  }
}
$('to-checkout').addEventListener('click', (e) => { if ((e.currentTarget as HTMLElement).classList.contains('disabled')) e.preventDefault(); });
$('retry').addEventListener('click', load);
window.addEventListener('cart:change', render);
// One placeholder per line in the cart (the cart is read from this device, so the count is known before loading).
function skeletonLines(n: number) {
  const ul = $('sk-lines');
  const first = ul.firstElementChild;
  if (!first) return;
  const want = Math.min(Math.max(n, 1), 4);
  while (ul.children.length > want) ul.lastElementChild!.remove();
  while (ul.children.length < want) ul.append(first.cloneNode(true));
}
load();
