import { getCategories, listProducts, cleanSearch, isSlug, isSort, PAGE_SIZE, type Category, type Sort } from '../lib/catalog';
import { el, productCard, skeletonCards, skeletonChips } from './ui';
import { reveal } from './motion';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const chips = $('chips'), grid = $('grid'), count = $('count'), more = $<HTMLButtonElement>('more');
const qInput = $<HTMLInputElement>('q');
const states = { empty: $('state-empty'), none: $('state-none'), error: $('state-error') };

const params = new URLSearchParams(location.search);
let cats: Category[] = [];
let catMap = new Map<number, Category>();
let slug = isSlug(params.get('category')) ? params.get('category')! : '';
let q = cleanSearch(params.get('q'));
let sort: Sort = isSort(params.get('sort')) ? (params.get('sort') as Sort) : 'newest';
let page = 0;
let total = 0;
let seq = 0; // ignore out-of-date responses

qInput.value = q;

function syncUrl() {
  const p = new URLSearchParams();
  if (slug) p.set('category', slug);
  if (q) p.set('q', q);
  if (sort !== 'newest') p.set('sort', sort);
  const s = p.toString();
  history.replaceState(null, '', s ? `?${s}` : location.pathname);
}

function renderChips() {
  chips.replaceChildren();
  const make = (label: string, value: string) => {
    const b = el('button', 'chip', label, { type: 'button', 'aria-pressed': String(value === slug) });
    b.addEventListener('click', () => { slug = value; renderChips(); load(true); });
    return b;
  };
  chips.append(make('All', ''), ...cats.map((c) => make(c.name, c.slug)));
  chips.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

function show(which: keyof typeof states | null) {
  for (const [k, n] of Object.entries(states)) n.hidden = k !== which;
}

async function load(reset: boolean) {
  const my = ++seq;
  if (reset) { page = 0; grid.replaceChildren(...skeletonCards(8)); count.textContent = ''; }
  more.hidden = true;
  show(null);
  syncUrl();
  const cat = cats.find((c) => c.slug === slug);
  try {
    const res = await listProducts({ categoryId: cat?.id ?? null, q, sort, page });
    if (my !== seq) return;
    if (reset) grid.replaceChildren();
    grid.removeAttribute('aria-busy');
    total = res.total;
    const cards = res.items.map((p) => productCard(p, catMap));
    grid.append(...cards);
    reveal(cards, 60);
    const filtered = Boolean(q || slug);
    if (total === 0) {
      show(filtered ? 'none' : 'empty');
      $('none-title').textContent = q ? `No matches for “${q}”` : `Nothing in ${cat?.name ?? 'this category'} yet`;
    }
    count.textContent = total ? `${total} ${total === 1 ? 'piece' : 'pieces'}${cat ? ` in ${cat.name}` : ''}` : '';
    more.hidden = (page + 1) * PAGE_SIZE >= total;
  } catch {
    if (my !== seq) return;
    grid.replaceChildren();
    show('error');
  }
}

let t: number | undefined;
qInput.addEventListener('input', () => {
  clearTimeout(t);
  t = window.setTimeout(() => { const v = cleanSearch(qInput.value); if (v !== q) { q = v; load(true); } }, 350);
});
more.addEventListener('click', () => { page++; load(false); });
$('retry').addEventListener('click', () => init());
$('clear').addEventListener('click', () => { slug = ''; q = ''; qInput.value = ''; renderChips(); load(true); });

async function init() {
  grid.replaceChildren(...skeletonCards(8));
  if (!cats.length) chips.replaceChildren(...skeletonChips(6));
  show(null);
  try {
    cats = await getCategories();
    catMap = new Map(cats.map((c) => [c.id, c]));
    if (slug && !cats.some((c) => c.slug === slug)) slug = '';
    renderChips();
    await load(true);
  } catch {
    grid.replaceChildren();
    show('error');
  }
}
init();

// Sort dropdown: a listbox that unfolds from its button and scrolls with the page.
{
  const dd = $('sortdd'), btn = $<HTMLButtonElement>('sort'), list = $<HTMLUListElement>('sort-list'), label = $('sort-label');
  const opts = [...list.querySelectorAll<HTMLLIElement>('[role="option"]')];
  let active = 0;
  const paintSel = () => {
    opts.forEach((o) => o.setAttribute('aria-selected', String(o.dataset.value === sort)));
    label.textContent = opts.find((o) => o.dataset.value === sort)?.textContent?.trim() ?? 'Newest first';
  };
  const setActive = (i: number) => {
    active = (i + opts.length) % opts.length;
    opts.forEach((o, k) => o.classList.toggle('active', k === active));
    list.setAttribute('aria-activedescendant', opts[active].id);
  };
  const open = () => {
    dd.classList.add('open');
    btn.setAttribute('aria-expanded', 'true');
    setActive(Math.max(0, opts.findIndex((o) => o.dataset.value === sort)));
    list.focus({ preventScroll: true });
  };
  const close = (focusBtn = true) => {
    if (!dd.classList.contains('open')) return;
    dd.classList.remove('open');
    btn.setAttribute('aria-expanded', 'false');
    if (focusBtn) btn.focus({ preventScroll: true });
  };
  const choose = (i: number) => {
    const v = opts[i]?.dataset.value;
    if (isSort(v) && v !== sort) { sort = v; paintSel(); load(true); }
    close();
  };
  btn.addEventListener('click', () => (dd.classList.contains('open') ? close() : open()));
  btn.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(); } });
  opts.forEach((o, i) => {
    o.addEventListener('click', () => choose(i));
    o.addEventListener('pointermove', () => setActive(i));
  });
  list.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(opts.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(active); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Tab') close(false);
  });
  document.addEventListener('pointerdown', (e) => { if (!dd.contains(e.target as Node)) close(false); });
  paintSel();
}
