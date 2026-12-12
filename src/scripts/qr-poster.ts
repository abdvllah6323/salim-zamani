import qrcode from 'qrcode-generator';
import { BASE } from './ui';

// The address comes from where this page is open, never from the code,
// so the poster is right on github.io, a custom domain or any other host.
const target = new URL(`${BASE}order/`, location.origin).href;
const NS = 'http://www.w3.org/2000/svg';

function qrSvg(text: string): SVGSVGElement {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  const quiet = 2;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
  const svg = document.createElementNS(NS, 'svg');
  const size = n + quiet * 2;
  svg.setAttribute('xmlns', NS);
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  const bg = document.createElementNS(NS, 'rect');
  bg.setAttribute('width', String(size)); bg.setAttribute('height', String(size)); bg.setAttribute('fill', '#fff');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', d); path.setAttribute('fill', '#1c1612');
  svg.append(bg, path);
  return svg;
}

const svg = qrSvg(target);
document.getElementById('qr')!.replaceChildren(svg);
document.getElementById('qr-url')!.textContent = target;

const dl = document.getElementById('qr-dl') as HTMLAnchorElement;
dl.href = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
dl.removeAttribute('aria-disabled');

const print = document.getElementById('qr-print') as HTMLButtonElement;
print.disabled = false;
print.addEventListener('click', () => window.print());
