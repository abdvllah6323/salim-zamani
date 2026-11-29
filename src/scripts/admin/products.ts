import * as api from '../../lib/admin-api';
import type { AdminProduct } from '../../lib/admin-api';
import { getCategories, imageUrl, cleanSearch, type Category } from '../../lib/catalog';
import { $, el, icon, naira, toast, fadeImg, button, busy, sheet, confirmSheet, friendly } from './kit';
import { compress } from './image';

let all: AdminProduct[] = [];
let cats: Category[] = [];
let tab: 'live' | 'hidden' | 'archived' = 'live';
let q = '';
let onChange: () => void = () => {};
export const productsChanged = (cb: () => void) => { onChange = cb; };

const state = (p: AdminProduct) => (p.archived_at ? 'archived' : p.is_published ? 'live' : 'hidden');
const catName = (id: number | null) => cats.find((c) => c.id === id)?.name ?? 'No category';

function thumb(p: AdminProduct, cls = 'prow-ph') {
  const ph = el('span', cls);
  if (p.images[0]) { const img = el('img'); img.src = imageUrl(p.images[0]); img.alt = ''; img.loading = 'lazy'; ph.append(fadeImg(img)); }
  else ph.append(icon('image'));
  return ph;
}

function row(p: AdminProduct) {
  const li = el('li', 'prow');
  const open = el('button', 'prow-main', null, { type: 'button', 'aria-label': `Edit ${p.name}` });
  const txt = el('span', 'prow-txt');
  txt.append(el('strong', null, p.name), el('span', 'muted', catName(p.category_id)));
  open.append(thumb(p), txt, el('b', 'prow-price', naira(p.price_ngn)));
  open.addEventListener('click', () => editor(p));
  const star = el('button', `a-icon star${p.is_featured ? ' on' : ''}`, null, {
    type: 'button', 'aria-pressed': String(p.is_featured), 'aria-label': p.is_featured ? `Remove ${p.name} from Featured` : `Feature ${p.name} on the homepage`,
  });
  star.append(icon('star'));
  star.hidden = state(p) !== 'live';
  star.addEventListener('click', async () => {
    const next = !p.is_featured;
    star.classList.toggle('on', next);
    try {
      const maxRank = Math.max(0, ...all.filter((x) => x.is_featured).map((x) => x.featured_rank));
      await api.patchProduct(p.id, next ? { is_featured: true, featured_rank: maxRank + 1 } : { is_featured: false });
      p.is_featured = next;
      toast(next ? 'Added to Featured' : 'Removed from Featured');
      onChange();
    } catch (e) { star.classList.toggle('on', !next); toast(friendly(e)); }
  });
  li.append(open, star);
  return li;
}

export function renderProducts() {
  const list = $('plist');
  const counts = { live: 0, hidden: 0, archived: 0 };
  all.forEach((p) => counts[state(p)]++);
  $('c-live').textContent = String(counts.live);
  $('c-hidden').textContent = String(counts.hidden);
  $('c-archived').textContent = String(counts.archived);
  const rows = all.filter((p) => state(p) === tab && (!q || p.name.toLowerCase().includes(q.toLowerCase())));
  const empty = q ? `Nothing matches "${q}".` : tab === 'live' ? 'No products in the shop yet. Tap "Add product" to add your first one.' : tab === 'hidden' ? 'No hidden products.' : 'Nothing archived.';
  list.replaceChildren(...(rows.length ? rows.map(row) : [el('li', 'empty-note', empty)]));
  renderFeatured();
}

export async function loadProducts() {
  try {
    [all, cats] = await Promise.all([api.listProducts(), cats.length ? Promise.resolve(cats) : getCategories()]);
    renderProducts();
  } catch (e) {
    $('plist').replaceChildren(el('li', 'empty-note', friendly(e)));
  }
}

export function initProducts() {
  const seg = $('p-filter');
  seg.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.addEventListener('click', () => {
    tab = b.dataset.f as typeof tab;
    seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    renderProducts();
  }));
  let t: number | undefined;
  $<HTMLInputElement>('p-q').addEventListener('input', (e) => {
    clearTimeout(t);
    t = window.setTimeout(() => { q = cleanSearch((e.target as HTMLInputElement).value); renderProducts(); }, 200);
  });
  $('p-new').addEventListener('click', () => editor(null));
}

// ---------------- featured ----------------
function renderFeatured() {
  const list = $('flist');
  const feat = all.filter((p) => p.is_featured && state(p) === 'live').sort((a, b) => a.featured_rank - b.featured_rank);
  $('f-empty').hidden = feat.length > 0;
  list.replaceChildren(...feat.map((p, i) => {
    const li = el('li', 'frow');
    const txt = el('span', 'prow-txt'); txt.append(el('strong', null, p.name), el('span', 'muted', naira(p.price_ngn)));
    const up = el('button', 'a-icon', null, { type: 'button', 'aria-label': `Move ${p.name} up` }); up.append(icon('up')); up.disabled = i === 0;
    const down = el('button', 'a-icon', null, { type: 'button', 'aria-label': `Move ${p.name} down` }); down.append(icon('down')); down.disabled = i === feat.length - 1;
    const rm = el('button', 'a-icon star on', null, { type: 'button', 'aria-label': `Remove ${p.name} from Featured` }); rm.append(icon('star'));
    const move = async (dir: -1 | 1) => {
      const order = [...feat];
      const [x] = order.splice(i, 1);
      order.splice(i + dir, 0, x);
      order.forEach((p2, k) => (p2.featured_rank = k + 1));
      renderFeatured();
      try { await Promise.all(order.map((p2) => api.patchProduct(p2.id, { featured_rank: p2.featured_rank }))); }
      catch (e) { toast(friendly(e)); loadProducts(); }
    };
    up.addEventListener('click', () => move(-1));
    down.addEventListener('click', () => move(1));
    rm.addEventListener('click', async () => {
      try { await api.patchProduct(p.id, { is_featured: false }); p.is_featured = false; renderProducts(); toast('Removed from Featured'); onChange(); }
      catch (e) { toast(friendly(e)); }
    });
    li.append(el('span', 'fnum', String(i + 1)), thumb(p), txt, up, down, rm);
    return li;
  }));
}

// ---------------- editor ----------------
interface Photo { path?: string; blob?: Blob; url: string }

function editor(p: AdminProduct | null) {
  const isNew = !p;
  const id = p?.id ?? crypto.randomUUID();
  let photos: Photo[] = (p?.images ?? []).map((path) => ({ path, url: imageUrl(path) }));
  const original = new Set(p?.images ?? []);
  let processing = 0;

  sheet(isNew ? 'New product' : 'Edit product', (body, close) => {
    // photos
    const ph = el('section', 'ed-block');
    ph.append(el('h3', null, 'Photos'), el('p', 'muted small', 'Up to 8. The first photo is the cover. Photos are resized automatically; your furniture is never changed.'));
    const strip = el('div', 'ed-photos');
    const file = el('input', null, null, { type: 'file', accept: 'image/*', multiple: '', hidden: '' }) as HTMLInputElement;
    const add = el('button', 'ed-add', null, { type: 'button', 'aria-label': 'Add photos' });
    add.append(icon('plus'), el('span', null, 'Add photos'));
    add.addEventListener('click', () => file.click());
    const paint = () => {
      strip.replaceChildren(...photos.map((ph2, i) => {
        const t = el('div', `ed-photo${i === 0 ? ' cover' : ''}`);
        const img = el('img'); img.src = ph2.url; img.alt = `Photo ${i + 1}`; t.append(fadeImg(img));
        if (i === 0) t.append(el('span', 'cover-tag', 'Cover'));
        const tools = el('div', 'ed-tools');
        if (i > 0) { const l = el('button', null, null, { type: 'button', 'aria-label': 'Make this the cover photo' }); l.append(icon('star')); l.addEventListener('click', () => { photos.unshift(...photos.splice(i, 1)); paint(); }); tools.append(l); }
        const x = el('button', null, null, { type: 'button', 'aria-label': `Remove photo ${i + 1}` }); x.append(icon('close'));
        x.addEventListener('click', () => { photos.splice(i, 1); paint(); });
        tools.append(x);
        t.append(tools);
        return t;
      }), ...Array.from({ length: processing }, () => el('div', 'ed-photo sk')), ...(photos.length + processing < 8 ? [add] : []));
    };
    file.addEventListener('change', async () => {
      const files = [...(file.files ?? [])].slice(0, 8 - photos.length);
      file.value = '';
      processing += files.length; paint();
      for (const f of files) {
        try { const blob = await compress(f); photos.push({ blob, url: URL.createObjectURL(blob) }); }
        catch (e) { toast(friendly(e)); }
        processing--; paint();
      }
    });
    ph.append(strip, file);
    paint();
    body.append(ph);

    // fields
    const form = el('section', 'ed-block');
    const field = (label: string, input: HTMLElement, hint?: string) => {
      const f = el('label', 'a-field');
      f.append(el('span', null, label), input);
      if (hint) f.append(el('small', 'muted', hint));
      return f;
    };
    const name = el('input', 'a-input', null, { maxlength: '120', autocomplete: 'off', placeholder: 'e.g. Royal velvet 3-seater sofa' }) as HTMLInputElement;
    name.value = p?.name ?? '';
    const priceWrap = el('div', 'price-in'); priceWrap.append(el('span', null, '₦'));
    const price = el('input', 'a-input', null, { inputmode: 'numeric', autocomplete: 'off', placeholder: '450,000' }) as HTMLInputElement;
    price.value = p ? p.price_ngn.toLocaleString('en-NG') : '';
    price.addEventListener('input', () => {
      const d = price.value.replace(/\D/g, '').slice(0, 10);
      price.value = d ? Number(d).toLocaleString('en-NG') : '';
    });
    priceWrap.append(price);
    const cat = el('select', 'a-input') as HTMLSelectElement;
    cat.append(el('option', null, 'Choose a category', { value: '' }), ...cats.map((c) => el('option', null, c.name, { value: String(c.id) })));
    cat.value = p?.category_id ? String(p.category_id) : '';
    const desc = el('textarea', 'a-input', null, { rows: '5', maxlength: '2000', placeholder: 'Materials, size, colours, delivery time…' }) as HTMLTextAreaElement;
    desc.value = p?.description ?? '';
    const count = el('small', 'muted ed-count', `${desc.value.length} / 2000`);
    desc.addEventListener('input', () => { count.textContent = `${desc.value.length} / 2000`; });
    form.append(field('Name', name), field('Price', priceWrap, 'The price customers see and order at.'), field('Category', cat));
    const df = field('Description', desc); df.append(count); form.append(df);
    body.append(form);

    // switches
    const sw = el('section', 'ed-block');
    const toggle = (label: string, hint: string, on: boolean) => {
      const l = el('label', 'switch');
      const i = el('input', null, null, { type: 'checkbox', role: 'switch' }) as HTMLInputElement;
      i.checked = on;
      const t = el('span', 'sw-txt'); t.append(el('b', null, label), el('small', 'muted', hint));
      l.append(t, i, el('span', 'sw', null, { 'aria-hidden': 'true' }));
      return { l, i };
    };
    const live = toggle('Show in shop', 'Turn off to hide it without deleting.', p ? p.is_published : true);
    const feat = toggle('Feature on homepage', 'Shows in the big carousel.', p?.is_featured ?? false);
    sw.append(live.l, feat.l);
    body.append(sw);

    const err = el('p', 'a-err', null, { role: 'alert' });
    body.append(err);

    // actions
    const actions = el('div', 'ed-actions');
    const save = button(isNew ? 'Add to shop' : 'Save changes', 'a-btn gold wide', 'check2');
    save.addEventListener('click', async () => {
      err.textContent = '';
      const n = name.value.trim();
      const pr = Number(price.value.replace(/\D/g, ''));
      if (n.length < 2) { err.textContent = 'Please give the product a name.'; name.focus(); return; }
      if (!pr || pr < 1 || pr > 1_000_000_000) { err.textContent = 'Please enter a price.'; price.focus(); return; }
      if (processing) { err.textContent = 'Photos are still being prepared. One moment…'; return; }
      if (!photos.length && !(await confirmSheet('Save without a photo?', 'Products with photos sell much better. You can add photos later.', 'Save anyway'))) return;
      busy(save, true, 'Saving…');
      try {
        const paths: string[] = [];
        for (const ph2 of photos) paths.push(ph2.path ?? await api.uploadImage(id, ph2.blob!));
        await api.saveProduct({
          id, name: n, description: desc.value.trim(), price_ngn: pr, category_id: cat.value ? Number(cat.value) : null,
          images: paths, is_published: live.i.checked, is_featured: feat.i.checked && live.i.checked,
        }, isNew);
        await api.removeImages([...original].filter((x) => !paths.includes(x)));
        toast(isNew ? 'Product added to your shop' : 'Changes saved');
        close();
        await loadProducts();
        onChange();
      } catch (e) {
        err.textContent = friendly(e);
        busy(save, false);
      }
    });
    actions.append(save);
    if (p) {
      const more = el('div', 'row-btns');
      if (!p.archived_at) {
        const arch = button('Archive', 'a-btn', 'archive');
        arch.addEventListener('click', async () => {
          if (!(await confirmSheet('Archive this product?', 'It disappears from the shop but stays in your records and past orders. You can restore it later.', 'Archive'))) return;
          try { await api.patchProduct(p.id, { archived_at: new Date().toISOString(), is_featured: false }); toast('Archived'); close(); await loadProducts(); onChange(); }
          catch (e) { toast(friendly(e)); }
        });
        more.append(arch);
      } else {
        const rest = button('Restore', 'a-btn', 'refresh');
        rest.addEventListener('click', async () => {
          try { await api.patchProduct(p.id, { archived_at: null }); toast('Restored to Hidden or Shop'); close(); await loadProducts(); onChange(); }
          catch (e) { toast(friendly(e)); }
        });
        const del = button('Delete forever', 'a-btn danger', 'trash');
        del.addEventListener('click', async () => {
          if (!(await confirmSheet('Delete forever?', `"${p.name}" and its photos will be permanently deleted. Past orders keep their own copy of the name and price.`, 'Delete', 'danger'))) return;
          if (!(await confirmSheet('Are you completely sure?', 'This cannot be undone.', 'Yes, delete forever', 'danger'))) return;
          try { await api.deleteProduct(p); toast('Deleted'); close(); await loadProducts(); onChange(); }
          catch (e) { toast(friendly(e)); }
        });
        more.append(rest, del);
      }
      actions.append(more);
    }
    body.append(actions);
    if (isNew) setTimeout(() => name.focus(), 350);
  }, { wide: true });
}
