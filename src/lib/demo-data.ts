// LOCAL PREVIEW ONLY. Loaded only when PUBLIC_DEMO=1 at build time, which the
// deploy workflow never sets; CI fails the build if this text reaches dist/.
// Names and prices are placeholders for screenshots, not real listings.
import type { Category, Product } from './catalog';

const categories: Category[] = [
  { id: 1, slug: 'sofas', name: 'Sofas', sort: 10 },
  { id: 2, slug: 'chairs', name: 'Chairs', sort: 20 },
  { id: 3, slug: 'beds', name: 'Beds & bed frames', sort: 30 },
  { id: 4, slug: 'wardrobes', name: 'Wardrobes', sort: 40 },
  { id: 5, slug: 'shelves', name: 'Shelves & bookshelves', sort: 50 },
  { id: 6, slug: 'coffee-tables', name: 'Coffee tables', sort: 60 },
  { id: 7, slug: 'consoles', name: 'Consoles', sort: 70 },
  { id: 8, slug: 'kitchen-cabinets', name: 'Kitchen cabinets', sort: 80 },
  { id: 9, slug: 'doors-drawers', name: 'Doors & drawers', sort: 90 },
];

const desc = 'Sample description for the design preview. The owner writes the real description, materials and sizes in the dashboard.\n\nDelivery within Kaduna is arranged after you order.';
const mk = (n: number, name: string, price: number, cat: number, imgs: string[]): Product => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  name, description: desc, price_ngn: price, category_id: cat,
  images: imgs.map((i) => `demo/${i}`), created_at: `2026-11-${String(28 - n).padStart(2, '0')}T10:00:00Z`,
});

const products: Product[] = [
  mk(1, 'Sample: Mustard lounge sofa', 850000, 1, ['cat-sofa', 'banner']),
  mk(2, 'Sample: Marble-print sofa', 920000, 1, ['banner', 'cat-sofa']),
  mk(3, 'Sample: Upholstered bed', 680000, 3, ['cat-beds']),
  mk(4, 'Sample: Carved-panel wardrobe', 540000, 4, ['cat-wardrobe']),
  mk(5, 'Sample: Patterned three-seater', 780000, 1, ['g1']),
  mk(6, 'Sample: Royal silver sofa set', 1450000, 1, ['g2']),
  mk(7, 'Sample: Gold accent armchair', 310000, 2, ['cat-chairs']),
  mk(8, 'Sample: Grey modern sofa', 990000, 1, ['hero-tall']),
];

if (import.meta.env.PUBLIC_DEMO_XSS === '1') {
  products.unshift({
    ...mk(9, '<img src=x onerror="document.body.dataset.pwned=1">Hack sofa', 1, 1, ['cat-sofa']),
    description: '<script>document.body.dataset.pwned=1</script><b onmouseover=alert(1)>bold</b>',
    images: ['demo/cat-sofa', '"><img src=x onerror="document.body.dataset.pwned=1">'],
  });
}

export default { categories, products };
