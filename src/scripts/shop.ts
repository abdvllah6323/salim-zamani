import { getCategories, listProducts, cleanSearch, isSlug, isSort, PAGE_SIZE, type Category, type Sort } from '../lib/catalog';
import { el, productCard, skeletonCards } from './ui';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const chips = $('chips'), grid = $('grid'), count = $('count'), more = $<HTMLButtonElement>('more');
const qInput = $<HTMLInputElement>('q'), sortSel = $<HTMLSelectElement>('sort');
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
sortSel.value = sort;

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
    total = res.total;
    grid.append(...res.items.map((p) => productCard(p, catMap)));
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
sortSel.addEventListener('change', () => { sort = isSort(sortSel.value) ? sortSel.value : 'newest'; load(true); });
more.addEventListener('click', () => { page++; load(false); });
$('retry').addEventListener('click', () => init());
$('clear').addEventListener('click', () => { slug = ''; q = ''; qInput.value = ''; renderChips(); load(true); });

async function init() {
  grid.replaceChildren(...skeletonCards(8));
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
