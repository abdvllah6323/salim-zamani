import { cartCount } from '../lib/cart';
import { getFeatured, getCategories } from '../lib/catalog';
import { productCard } from './ui';

// Mobile menu: folds down over the page
const btn = document.getElementById('menuBtn');
const drawer = document.getElementById('drawer');
const scrim = document.getElementById('scrim');
if (btn && drawer && scrim) {
  const setOpen = (open: boolean) => {
    drawer.classList.toggle('open', open);
    scrim.classList.toggle('open', open);
    btn.classList.toggle('x', open);
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  };
  btn.addEventListener('click', () => setOpen(!drawer.classList.contains('open')));
  scrim.addEventListener('click', () => setOpen(false));
  drawer.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setOpen(false)));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drawer.classList.contains('open')) { setOpen(false); btn.focus(); }
  });
  matchMedia('(min-width: 961px)').addEventListener('change', (e) => { if (e.matches) setOpen(false); });
}

// Featured products: rendered only when the owner has picked some.
const section = document.getElementById('featured');
const grid = document.getElementById('prods');
if (section && grid) {
  Promise.all([getFeatured(), getCategories().catch(() => [])]).then(([items, cats]) => {
    if (!items.length) return; // no heading, no empty box: the section stays hidden
    const map = new Map(cats.map((c) => [c.id, c]));
    grid.replaceChildren(...items.map((p) => productCard(p, map)));
    section.hidden = false;
  }).catch(() => {});
}

// Cart badge
const badge = document.querySelector<HTMLElement>('[data-cart-count]');
const paint = (bump = false) => {
  if (!badge) return;
  const n = cartCount();
  badge.textContent = n > 99 ? '99+' : String(n);
  badge.closest('a')?.setAttribute('aria-label', `Cart, ${n} ${n === 1 ? 'item' : 'items'}`);
  if (bump) { badge.classList.remove('bump'); void badge.offsetWidth; badge.classList.add('bump'); }
};
paint();
window.addEventListener('cart:change', () => paint(true));
