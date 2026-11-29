// Runs before the page paints so a saved dark theme never flashes light.
// Light is the default; only an explicit choice switches to dark.
try {
  if (localStorage.getItem('sz_theme') === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#14110e');
  }
} catch (e) { /* storage blocked: stay light */ }
