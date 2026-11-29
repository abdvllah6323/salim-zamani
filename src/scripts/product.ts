import { getProduct, getRelated, getCategories, imageUrl, isUuid, type Product } from '../lib/catalog';
import { waLink } from '../lib/config';
import { el, naira, productCard, productHref, BASE, icon, toast, fadeImg, skeletonCards } from './ui';
import { addToCart, MAX_QTY } from '../lib/cart';
import { reveal } from './motion';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const id = new URLSearchParams(location.search).get('id');
const main = $('pdp-main');

function showState(which: 'missing' | 'error') {
  main.hidden = true;
  $(`state-${which}`).hidden = false;
}

function gallery(p: Product) {
  const track = $('track'), dots = $('dots'), thumbs = $('thumbs');
  const prev = $<HTMLButtonElement>('prev'), next = $<HTMLButtonElement>('next');
  const imgs = p.images.length ? p.images : [];
  track.replaceChildren();
  dots.replaceChildren();
  thumbs.replaceChildren();
  if (!imgs.length) {
    const s = el('div', 'g-slide g-empty');
    s.append(el('span', null, 'Photo coming soon'));
    track.append(s);
    return;
  }
  const slides = imgs.map((path, i) => {
    const s = el('div', 'g-slide', null, { 'aria-roledescription': 'slide', 'aria-label': `Photo ${i + 1} of ${imgs.length}` });
    const img = el('img');
    img.src = imageUrl(path);
    img.alt = i === 0 ? p.name : `${p.name}, photo ${i + 1}`;
    img.decoding = 'async';
    if (i > 0) img.loading = 'lazy';
    s.append(fadeImg(img));
    return s;
  });
  track.append(...slides);
  if (imgs.length < 2) return;

  const go = (i: number) => {
    const n = Math.max(0, Math.min(imgs.length - 1, i));
    track.scrollTo({ left: slides[n].offsetLeft, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const dotEls = imgs.map(() => el('span'));
  dots.append(...dotEls);
  const thumbEls = imgs.map((path, i) => {
    const t = el('button', 'g-thumb', null, { type: 'button', 'aria-label': `Show photo ${i + 1}` });
    const im = el('img');
    im.src = imageUrl(path);
    im.alt = '';
    im.loading = 'lazy';
    t.append(im);
    t.addEventListener('click', () => go(i));
    return t;
  });
  thumbs.append(...thumbEls);
  prev.hidden = next.hidden = false;
  let current = 0;
  const setActive = (i: number) => {
    current = i;
    dotEls.forEach((d, k) => d.classList.toggle('on', k === i));
    thumbEls.forEach((t, k) => t.setAttribute('aria-current', String(k === i)));
    prev.disabled = i === 0;
    next.disabled = i === imgs.length - 1;
  };
  setActive(0);
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) setActive(slides.indexOf(e.target as HTMLDivElement));
  }, { root: track, threshold: 0.6 });
  slides.forEach((s) => io.observe(s));
  prev.addEventListener('click', () => go(current - 1));
  next.addEventListener('click', () => go(current + 1));
  track.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(current - 1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(current + 1); }
  });
}

async function load() {
  main.hidden = false;
  $('state-error').hidden = true;
  if (!isUuid(id)) return showState('missing');
  try {
    const [p, cats] = await Promise.all([getProduct(id), getCategories().catch(() => [])]);
    if (!p) return showState('missing');
    const cat = cats.find((c) => c.id === p.category_id);

    document.title = `${p.name} · Salim Zamani Furnitures`;
    $('name').textContent = p.name;
    $('price').textContent = naira(p.price_ngn);
    $('desc').textContent = p.description || 'Message us on WhatsApp for sizes, colours and materials.';
    const catEl = $('cat');
    catEl.textContent = cat?.name ?? '';
    catEl.hidden = !cat;
    if (cat) {
      const crumb = $<HTMLAnchorElement>('crumb-cat');
      crumb.textContent = cat.name;
      crumb.href = `${BASE}shop/?category=${encodeURIComponent(cat.slug)}`;
      crumb.hidden = false;
      $('crumb-sep').hidden = false;
    }
    const url = new URL(productHref(p.id), location.origin).href;
    $<HTMLAnchorElement>('ask').href = waLink(
      `Hello Salim Zamani Furnitures, I'm interested in "${p.name}" (${naira(p.price_ngn)}).\n${url}`);
    gallery(p);
    setupBuy(p);

    $('related-grid').replaceChildren(...skeletonCards(4));
    $('related').hidden = false;
    const related = await getRelated(p);
    if (!related.length) $('related').hidden = true;
    if (related.length) {
      const map = new Map(cats.map((c) => [c.id, c]));
      $('related-grid').replaceChildren(...related.map((r) => productCard(r, map)));
      reveal($('related-grid').children, 70);
      $('related').hidden = false;
    }
  } catch {
    showState('error');
  }
}
let buyReady = false;
function setupBuy(p: Product) {
  if (buyReady) return;
  buyReady = true;
  let qty = 1;
  const out = $('qty'), down = $<HTMLButtonElement>('qty-down'), up = $<HTMLButtonElement>('qty-up'), add = $<HTMLButtonElement>('add');
  const paint = () => { out.textContent = String(qty); down.disabled = qty <= 1; up.disabled = qty >= MAX_QTY; };
  down.addEventListener('click', () => { qty = Math.max(1, qty - 1); paint(); });
  up.addEventListener('click', () => { qty = Math.min(MAX_QTY, qty + 1); paint(); });
  add.disabled = false;
  add.addEventListener('click', () => {
    if (!addToCart(p.id, qty)) { toast('Your cart is full (20 different pieces). Place this order first.'); return; }
    toast(`Added to cart: ${qty} × ${p.name}`);
    add.classList.add('done');
    add.replaceChildren(icon('check'), el('span', null, 'Added'));
    setTimeout(() => { add.classList.remove('done'); add.replaceChildren(icon('cartplus'), el('span', null, 'Add to cart')); }, 1500);
    qty = 1; paint();
  });
  paint();
}
$('retry').addEventListener('click', load);
load();
