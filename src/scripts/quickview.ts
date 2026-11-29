// Product quick view: a bottom sheet on phones, a centred frosted card on larger screens.
// Closes with ✕, backdrop tap, Esc, the phone's back button, or a swipe down.
import { imageUrl, type Category, type Product } from '../lib/catalog';
import { addToCart, MAX_QTY } from '../lib/cart';
import { waLink } from '../lib/config';
import { el, icon, naira, productHref, toast, fadeImg } from './ui';

let root: HTMLDivElement | null = null;
let panel: HTMLDivElement;
let lastFocus: HTMLElement | null = null;
let current: Product | null = null;
let qty = 1;
let closing = false;
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function build() {
  root = el('div', 'qv', null, { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'qv-title' });
  root.hidden = true;
  const backdrop = el('div', 'qv-backdrop');
  backdrop.addEventListener('click', () => requestClose());
  panel = el('div', 'qv-panel');
  const grab = el('div', 'qv-grab', null, { 'aria-hidden': 'true' });
  const close = el('button', 'qv-close', null, { type: 'button', 'aria-label': 'Close' });
  close.append(icon('close'));
  close.addEventListener('click', () => requestClose());
  const media = el('div', 'qv-media');
  const track = el('div', 'qv-track', null, { id: 'qv-track', tabindex: '0', 'aria-label': 'Product photos' });
  const dots = el('div', 'qv-dots', null, { id: 'qv-dots', 'aria-hidden': 'true' });
  media.append(track, dots);
  const body = el('div', 'qv-body', null, { id: 'qv-body' });
  panel.append(grab, close, media, body);
  root.append(backdrop, panel);
  document.body.append(root);

  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); requestClose(); }
    if (e.key === 'Tab') trapTab(e);
  });
  window.addEventListener('popstate', () => { if (root && !root.hidden) close_(); });
  swipeToClose(grab, media, body);
}

function trapTab(e: KeyboardEvent) {
  const f = [...panel.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],[tabindex="0"]')].filter((n) => n.offsetParent !== null);
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

function fill(p: Product, cat?: Category) {
  const track = document.getElementById('qv-track')!, dots = document.getElementById('qv-dots')!, body = document.getElementById('qv-body')!;
  // photos
  const imgs = p.images.length ? p.images : [];
  track.replaceChildren(...(imgs.length ? imgs : ['']).map((path, i) => {
    const s = el('div', 'qv-slide');
    if (path) {
      const img = el('img');
      img.src = imageUrl(path);
      img.alt = i === 0 ? p.name : `${p.name}, photo ${i + 1}`;
      img.decoding = 'async';
      s.append(fadeImg(img));
    } else s.append(icon('sofa', 'ic pcard-noimg'));
    return s;
  }));
  const dotEls = imgs.length > 1 ? imgs.map(() => el('span')) : [];
  dots.replaceChildren(...dotEls);
  if (dotEls.length) {
    dotEls[0].classList.add('on');
    const slides = [...track.children];
    const io = new IntersectionObserver((es) => {
      for (const e of es) if (e.isIntersecting) {
        const i = slides.indexOf(e.target);
        dotEls.forEach((d, k) => d.classList.toggle('on', k === i));
      }
    }, { root: track, threshold: 0.6 });
    slides.forEach((s) => io.observe(s));
  }
  track.scrollLeft = 0;

  // details
  qty = 1;
  const kids: HTMLElement[] = [];
  if (cat) kids.push(el('span', 'qv-cat', cat.name));
  kids.push(el('h2', null, p.name, { id: 'qv-title' }));
  kids.push(el('p', 'qv-price', naira(p.price_ngn)));
  kids.push(el('div', 'qv-desc', p.description || 'Message us on WhatsApp for sizes, colours and materials.'));

  const buy = el('div', 'buy-row');
  const q = el('div', 'qty', null, { role: 'group', 'aria-label': 'Quantity' });
  const down = el('button', null, null, { type: 'button', 'aria-label': 'Decrease quantity' });
  const out = el('output', null, '1', { 'aria-live': 'polite' });
  const up = el('button', null, null, { type: 'button', 'aria-label': 'Increase quantity' });
  down.append(icon('minus')); up.append(icon('plus'));
  const paint = () => { out.textContent = String(qty); down.disabled = qty <= 1; up.disabled = qty >= MAX_QTY; };
  down.addEventListener('click', () => { qty = Math.max(1, qty - 1); paint(); });
  up.addEventListener('click', () => { qty = Math.min(MAX_QTY, qty + 1); paint(); });
  q.append(down, out, up);
  const add = el('button', 'btn btn-add', null, { type: 'button' });
  const addLabel = () => add.replaceChildren(icon('cartplus'), el('span', null, 'Add to cart'));
  addLabel();
  add.addEventListener('click', () => {
    if (!addToCart(p.id, qty)) { toast('Your cart is full (20 different pieces). Place this order first.'); return; }
    toast(`Added to cart: ${qty} × ${p.name}`);
    add.classList.add('done');
    add.replaceChildren(icon('check'), el('span', null, 'Added'));
    setTimeout(() => { add.classList.remove('done'); addLabel(); }, 1500);
    qty = 1; paint();
  });
  paint();
  buy.append(q, add);
  kids.push(buy);

  const url = new URL(productHref(p.id), location.origin).href;
  const ask = el('a', 'btn btn-soft', null, {
    href: waLink(`Hello Salim Zamani Furnitures, I'm interested in "${p.name}" (${naira(p.price_ngn)}).\n${url}`),
    rel: 'noopener noreferrer', target: '_blank',
  });
  ask.append(icon('chat', ''), el('span', null, 'Ask on WhatsApp'));
  const full = el('a', 'qv-full', null, { href: productHref(p.id) });
  full.append(el('span', null, 'Open full page'), icon('arrow', ''));
  kids.push(ask, full);
  body.replaceChildren(...kids);
  body.scrollTop = 0;
}

export function openQuickView(p: Product, cat?: Category) {
  if (!root) build();
  current = p;
  closing = false;
  fill(p, cat);
  lastFocus = document.activeElement as HTMLElement;
  const sbw = innerWidth - document.documentElement.clientWidth;
  document.documentElement.style.setProperty('--sbw', `${sbw}px`);
  document.documentElement.classList.add('qv-lock');
  for (const n of document.body.children) if (n !== root && n instanceof HTMLElement) n.inert = true;
  root!.hidden = false;
  panel.style.removeProperty('transform');
  requestAnimationFrame(() => requestAnimationFrame(() => root!.classList.add('open')));
  history.pushState({ qv: p.id }, '');
  setTimeout(() => (panel.querySelector('.qv-close') as HTMLElement).focus({ preventScroll: true }), 50);
}

function requestClose() {
  if (history.state?.qv) history.back(); // popstate does the closing, so Back and ✕ behave the same
  else close_();
}

function close_() {
  if (!root || root.hidden || closing) return;
  closing = true;
  root.classList.remove('open');
  panel.style.removeProperty('transform');
  const done = () => {
    root!.hidden = true;
    closing = false;
    document.documentElement.classList.remove('qv-lock');
    for (const n of document.body.children) if (n instanceof HTMLElement) n.inert = false;
    lastFocus?.focus?.({ preventScroll: true });
    current = null;
  };
  if (reduce()) done(); else setTimeout(done, 380);
}

function swipeToClose(...areas: HTMLElement[]) {
  let startY = 0, dy = 0, t0 = 0, active = false;
  const body = areas[2];
  for (const a of areas) {
    a.addEventListener('touchstart', (e) => {
      if (innerWidth > 600) return;
      if (a === body && body.scrollTop > 0) return; // let the text scroll first
      startY = e.touches[0].clientY; dy = 0; t0 = performance.now(); active = true;
      panel.classList.add('dragging');
    }, { passive: true });
    a.addEventListener('touchmove', (e) => {
      if (!active) return;
      dy = Math.max(0, e.touches[0].clientY - startY);
      if (dy > 0) panel.style.transform = `translateY(${dy}px)`;
    }, { passive: true });
    a.addEventListener('touchend', () => {
      if (!active) return;
      active = false;
      panel.classList.remove('dragging');
      const v = dy / Math.max(1, performance.now() - t0);
      if (dy > 120 || v > 0.6) requestClose();
      else panel.style.removeProperty('transform');
    });
  }
}

export const quickViewOpen = () => Boolean(current);
