// Gentle scroll-in motion. Content already on screen at load is never hidden,
// and everything is skipped when the visitor prefers reduced motion.
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const io = reduce ? null : new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (e.isIntersecting) { e.target.classList.add('shown'); io!.unobserve(e.target); }
  }
}, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });

/** Animate elements in as they scroll into view, staggered by `stepMs`. */
export function reveal(nodes: Iterable<Element>, stepMs = 70) {
  if (!io) return;
  let i = 0;
  for (const n of nodes) {
    if (!(n instanceof HTMLElement)) continue;
    n.classList.add('reveal');
    n.style.setProperty('--d', `${Math.min(i++, 6) * stepMs}ms`);
    io.observe(n);
  }
}

/** Static page sections: only those below the fold at load. */
export function revealBelowFold(selector: string) {
  if (!io) return;
  const below = [...document.querySelectorAll<HTMLElement>(selector)].filter((n) => n.getBoundingClientRect().top > innerHeight);
  reveal(below);
}
