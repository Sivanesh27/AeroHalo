/** Tiny DOM helpers (no framework, so the app deploys as plain static files). */
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** h('div.card#id', {onclick}, children...) */
export function h(tag, attrs = {}, ...kids) {
  const [, name, rest] = tag.match(/^([a-z0-9]+)(.*)$/i) || [, 'div', tag];
  const el = document.createElement(name || 'div');
  for (const part of rest.match(/[.#][^.#]+/g) || []) {
    if (part[0] === '.') el.classList.add(part.slice(1)); else el.id = part.slice(1);
  }
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = {}; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && k !== 'list') { try { el[k] = v; } catch { el.setAttribute(k, v); } }
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) {
    if (k === null || k === undefined || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}

export function toast(msg, level = 'info', ms = 4500) {
  const wrap = document.getElementById('toasts');
  if (!wrap) return;
  const t = h('div.toast.' + level, msg);
  wrap.append(t);
  setTimeout(() => t.remove(), ms);
  while (wrap.children.length > 4) wrap.firstChild.remove();
}

export const fmt = (v, d = 1, dash = '–') => (v === null || v === undefined || !Number.isFinite(+v) ? dash : (+v).toFixed(d));

/** Segmented button group */
export function seg(options, value, onChange) {
  const el = h('div.seg');
  const buttons = options.map(([v, label]) => {
    const b = h('button', { type: 'button', onclick: () => onChange(v) }, label);
    b.dataset.v = v; el.append(b); return b;
  });
  el.set = (v) => buttons.forEach((b) => b.classList.toggle('on', b.dataset.v === String(v)));
  el.set(value);
  return el;
}

export function storage(key, def) {
  try { const v = localStorage.getItem('aerohalo.' + key); return v === null ? def : JSON.parse(v); } catch { return def; }
}
export function store(key, val) { try { localStorage.setItem('aerohalo.' + key, JSON.stringify(val)); } catch { /* private mode */ } }

export function download(name, text, type = 'text/plain') {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
}
