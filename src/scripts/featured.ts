import { getFeatured, getCategories } from '../lib/catalog';
import { featuredCard, skeletonFeatured } from './ui';
import { reveal } from './motion';

const grid = document.getElementById('fgrid')!;
const empty = document.getElementById('state-empty')!;
const error = document.getElementById('state-error')!;

const skeleton = () => grid.replaceChildren(...skeletonFeatured(3));

async function load() {
  empty.hidden = error.hidden = true;
  skeleton();
  try {
    const [items, cats] = await Promise.all([getFeatured(48), getCategories().catch(() => [])]);
    const map = new Map(cats.map((c) => [c.id, c]));
    grid.replaceChildren(...items.map((p) => featuredCard(p, map)));
    reveal(grid.children, 90);
    empty.hidden = items.length > 0;
  } catch {
    grid.replaceChildren();
    error.hidden = false;
  }
}
document.getElementById('retry')!.addEventListener('click', load);
load();
