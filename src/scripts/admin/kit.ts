// Small UI kit for the dashboard. Every value from the database or a customer
// is inserted as text (textContent / attributes), never as HTML.
import { el, icon } from '../ui';
export { el, icon, naira, toast, fadeImg } from '../ui';

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const tz = 'Africa/Lagos';
export function when(iso: string | null, withDay = true) {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-NG', { timeZone: tz, ...(withDay ? { weekday: 'short', day: 'numeric', month: 'short' } : {}), hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
}
export function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return when(iso);
}
/** Nigerian number → digits for tel: and wa.me (0803… → 234803…). */
export function phoneDigits(p: string) {
  const d = p.replace(/\D/g, '');
  if (d.startsWith('234')) return d;
  if (d.startsWith('0')) return `234${d.slice(1)}`;
  return d;
}

export function button(label: string, cls = 'a-btn', iconName?: string) {
  const b = el('button', cls, null, { type: 'button' });
  if (iconName) b.append(icon(iconName));
  b.append(el('span', null, label));
  return b;
}
const saved = new WeakMap<HTMLElement, Node[]>();
export function busy(b: HTMLButtonElement, on: boolean, label?: string) {
  b.disabled = on;
  b.classList.toggle('busy', on);
  if (on) { saved.set(b, [...b.childNodes]); b.replaceChildren(el('span', 'spin', null, { 'aria-hidden': 'true' }), el('span', null, label ?? 'Please wait…')); }
  else { const prev = saved.get(b); if (prev) b.replaceChildren(...prev); saved.delete(b); }
}

// ---------- bottom sheet / centred panel ----------
let stack: HTMLElement[] = [];
export function sheet(title: string, build: (body: HTMLElement, close: () => void) => void, opts: { wide?: boolean; onClose?: () => void } = {}) {
  const root = el('div', 'a-sheet', null, { role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
  const back = el('div', 'a-sheet-bg');
  const panel = el('div', `a-sheet-panel${opts.wide ? ' wide' : ''}`);
  const head = el('div', 'a-sheet-head');
  const x = el('button', 'a-icon', null, { type: 'button', 'aria-label': 'Close' });
  x.append(icon('close'));
  head.append(el('span', 'grab', null, { 'aria-hidden': 'true' }), el('h2', null, title), x);
  const body = el('div', 'a-sheet-body');
  panel.append(head, body);
  root.append(back, panel);
  const prevFocus = document.activeElement as HTMLElement | null;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    opts.onClose?.();
    root.classList.remove('open');
    stack = stack.filter((s) => s !== root);
    document.removeEventListener('keydown', onKey);
    setTimeout(() => { root.remove(); if (!stack.length) document.documentElement.classList.remove('qv-lock'); prevFocus?.focus?.({ preventScroll: true }); }, reduceMotion() ? 0 : 320);
  };
  const onKey = (e: KeyboardEvent) => {
    if (stack[stack.length - 1] !== root) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'Tab') {
      const f = [...panel.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input,textarea,select,[tabindex="0"]')].filter((n) => n.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  };
  back.addEventListener('click', close);
  x.addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  build(body, close);
  document.body.append(root);
  stack.push(root);
  document.documentElement.classList.add('qv-lock');
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('open')));
  setTimeout(() => x.focus({ preventScroll: true }), 60);
  return close;
}

/** Simple yes/no confirmation. Resolves true only if the person confirms. */
export function confirmSheet(title: string, text: string, yes: string, tone: 'gold' | 'danger' = 'gold'): Promise<boolean> {
  return new Promise((resolve) => {
    let answer = false;
    sheet(title, (body, close) => {
      body.append(el('p', 'sheet-text', text));
      const row = el('div', 'row-btns');
      const no = button('Go back', 'a-btn');
      const ok = button(yes, `a-btn ${tone}`);
      no.addEventListener('click', close);
      ok.addEventListener('click', () => { answer = true; close(); });
      row.append(no, ok);
      body.append(row);
    }, { onClose: () => resolve(answer) }); // ✕, Esc or tapping outside count as "no"
  });
}

/** A button that must be held down for `ms` before it fires. Prevents accidental taps. */
export function holdButton(label: string, ms: number, onDone: () => void) {
  const b = el('button', 'a-btn hold', null, { type: 'button' });
  const fill = el('span', 'hold-fill', null, { 'aria-hidden': 'true' });
  const txt = el('span', 'hold-txt', label);
  b.append(fill, txt);
  b.style.setProperty('--hold', `${ms}ms`);
  let t: number | undefined;
  let done = false;
  const start = (e: Event) => {
    if (done || b.disabled) return;
    e.preventDefault();
    b.classList.add('holding');
    txt.textContent = 'Keep holding…';
    navigator.vibrate?.(15);
    t = window.setTimeout(() => {
      done = true;
      b.classList.remove('holding');
      b.classList.add('held');
      txt.textContent = 'Confirmed';
      navigator.vibrate?.([30, 40, 60]);
      onDone();
    }, ms);
  };
  const stop = () => {
    if (done) return;
    clearTimeout(t);
    if (b.classList.contains('holding')) txt.textContent = label;
    b.classList.remove('holding');
  };
  b.addEventListener('pointerdown', start);
  b.addEventListener('pointerup', stop);
  b.addEventListener('pointerleave', stop);
  b.addEventListener('pointercancel', stop);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
  b.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) start(e); });
  b.addEventListener('keyup', (e) => { if (e.key === 'Enter' || e.key === ' ') stop(); });
  return b;
}

/** Wires up a row of single-digit inputs: auto-advance, backspace, paste of the whole code. */
export function otpInputs(group: HTMLElement, onComplete: (code: string) => void) {
  const boxes = [...group.querySelectorAll<HTMLInputElement>('input')];
  const code = () => boxes.map((b) => b.value).join('');
  const fill = (digits: string) => {
    digits.replace(/\D/g, '').slice(0, 6).split('').forEach((d, i) => { boxes[i].value = d; });
    const n = Math.min(code().length, 5);
    boxes[n].focus();
    if (code().length === 6) onComplete(code());
  };
  boxes.forEach((b, i) => {
    b.addEventListener('input', () => {
      const v = b.value.replace(/\D/g, '');
      if (v.length > 1) { fill(v); return; }
      b.value = v;
      if (v && i < 5) boxes[i + 1].focus();
      if (code().length === 6) onComplete(code());
    });
    b.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !b.value && i > 0) { boxes[i - 1].focus(); boxes[i - 1].value = ''; }
      if (e.key === 'ArrowLeft' && i > 0) boxes[i - 1].focus();
      if (e.key === 'ArrowRight' && i < 5) boxes[i + 1].focus();
    });
    b.addEventListener('paste', (e) => { e.preventDefault(); fill(e.clipboardData?.getData('text') ?? ''); });
    b.addEventListener('focus', () => b.select());
  });
  return {
    value: code,
    clear: () => { boxes.forEach((b) => (b.value = '')); boxes[0].focus(); },
    focus: () => boxes[0].focus(),
    shake: () => { group.classList.remove('shake'); void group.offsetWidth; group.classList.add('shake'); },
  };
}

/** Friendlier messages for common auth errors. */
export function friendly(e: unknown) {
  const m = String((e as any)?.message ?? e ?? '');
  if (/invalid login|invalid credentials/i.test(m)) return 'Wrong email or password.';
  if (/totp|invalid.*code|mfa/i.test(m)) return "That code didn't work. Check the app and try the newest code.";
  if (/rate|too many/i.test(m)) return 'Too many attempts. Please wait a few minutes and try again.';
  if (/not allowed|permission|42501|jwt|session/i.test(m)) return 'Your session has ended. Please sign in again.';
  if (/failed to fetch|network/i.test(m)) return 'No internet connection. Check your network and try again.';
  return m.slice(0, 160) || 'Something went wrong. Please try again.';
}
