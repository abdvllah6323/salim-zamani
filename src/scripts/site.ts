import { supabase, imageUrl } from '../lib/supabase';

// Mobile menu
const btn = document.getElementById('menuBtn');
const drawer = document.getElementById('drawer');
if (btn && drawer) {
  btn.addEventListener('click', () => {
    const open = drawer.classList.toggle('open');
    btn.setAttribute('aria-expanded', String(open));
  });
  drawer.querySelectorAll('a').forEach((a) =>
    a.addEventListener('click', () => { drawer.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); }));
}

// Featured products: rendered only when the owner has picked some.
// All values from the database are inserted as text, never as HTML.
const naira = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 });
const section = document.getElementById('featured');
const grid = document.getElementById('prods');
if (section && grid) {
  supabase
    .from('products')
    .select('id,name,description,price_ngn,images')
    .eq('is_featured', true)
    .order('featured_rank', { ascending: true })
    .limit(8)
    .then(({ data, error }) => {
      if (error || !data?.length) return; // stays hidden
      const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        return n;
      };
      for (const p of data) {
        const card = el('article', 'prod');
        const img = el('img');
        img.loading = 'lazy';
        img.alt = String(p.name);
        if (Array.isArray(p.images) && typeof p.images[0] === 'string') img.src = imageUrl(p.images[0]);
        const bd = el('div', 'bd');
        bd.append(el('h3', undefined, String(p.name)), el('p', undefined, String(p.description ?? '').slice(0, 120)));
        const row = el('div', 'row');
        row.append(el('span', 'price', naira.format(Number(p.price_ngn))));
        bd.append(row);
        card.append(img, bd);
        grid.append(card);
      }
      section.hidden = false;
    });
}
