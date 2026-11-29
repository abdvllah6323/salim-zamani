import { reveal, revealBelowFold } from './motion';
import { cartCount } from '../lib/cart';
import { getFeatured, getCategories } from '../lib/catalog';
import { featuredCard, skeletonFeatured } from './ui';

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

// Featured products: one big card at a time on phones, three on desktop.
// Rendered only when the owner has picked some; otherwise the section stays hidden.
const section = document.getElementById('featured');
const track = document.getElementById('prods');
if (section && track) {
  // On slow connections show the carousel's shape while waiting; if nothing is featured it disappears.
  const slow = setTimeout(() => { track.replaceChildren(...skeletonFeatured(3)); section.hidden = false; }, 350);
  Promise.all([getFeatured(8), getCategories().catch(() => [])]).then(([items, cats]) => {
    clearTimeout(slow);
    if (!items.length) { section.hidden = true; track.replaceChildren(); return; }
    const map = new Map(cats.map((c) => [c.id, c]));
    track.replaceChildren(...items.map((p) => featuredCard(p, map)));
    section.hidden = false;
    reveal(track.children, 90);
    // The card in focus is full size; its neighbours sit slightly back until they slide in.
    const focusIO = new IntersectionObserver((es) => {
      for (const e of es) e.target.classList.toggle('in', e.intersectionRatio > 0.7);
    }, { root: track, threshold: [0, 0.7, 1] });
    [...track.children].forEach((c) => focusIO.observe(c));
    const prev = document.getElementById('fprev') as HTMLButtonElement;
    const next = document.getElementById('fnext') as HTMLButtonElement;
    const count = document.getElementById('fcount')!;
    const cards = [...track.children] as HTMLElement[];
    const step = () => (cards[1] ? cards[1].offsetLeft - cards[0].offsetLeft : track.clientWidth);
    const perView = () => Math.max(1, Math.round(track.clientWidth / step()));
    const update = () => {
      const i = Math.round(track.scrollLeft / step());
      const last = Math.max(0, cards.length - perView());
      prev.disabled = i <= 0;
      next.disabled = i >= last;
      const shown = perView();
      count.textContent = cards.length > shown ? `${Math.min(i + 1, cards.length)} / ${cards.length}` : '';
      prev.hidden = next.hidden = cards.length <= shown;
    };
    const smooth = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    prev.addEventListener('click', () => track.scrollBy({ left: -step(), behavior: smooth }));
    next.addEventListener('click', () => track.scrollBy({ left: step(), behavior: smooth }));
    track.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); next.click(); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); prev.click(); }
    });
    let raf = 0;
    track.addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(update); }, { passive: true });
    new ResizeObserver(update).observe(track);
    update();
  }).catch(() => { clearTimeout(slow); section.hidden = true; });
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

revealBelowFold('.head, .cat, .finish .ph, .finish .steps li, .show, .how > div, .gal img, .wa');

// Light / dark switch: light by default, remembered per visitor.
// The new theme spreads out in a circle from the button where supported.
const themeBtn = document.getElementById('themeBtn');
if (themeBtn) {
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  const paintBtn = () => {
    const dark = root.dataset.theme === 'dark';
    themeBtn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    themeBtn.setAttribute('aria-pressed', String(dark));
  };
  const apply = (dark: boolean) => {
    root.dataset.theme = dark ? 'dark' : 'light';
    meta?.setAttribute('content', dark ? '#14110e' : '#f7f1e9');
    try { localStorage.setItem('sz_theme', dark ? 'dark' : 'light'); } catch { /* ignore */ }
    paintBtn();
  };
  paintBtn();
  themeBtn.addEventListener('click', () => {
    const dark = root.dataset.theme !== 'dark';
    const d = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
    if (!d.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { apply(dark); return; }
    const r = themeBtn.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const t = d.startViewTransition(() => apply(dark));
    t.ready.then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
        { duration: 560, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' },
      );
    }).catch(() => {});
  });
}
