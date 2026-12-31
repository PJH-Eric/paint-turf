/* ===== ui.js — 自訂元件：元素建立、彈窗、分段選擇、開關、滑桿、提示、語言選單 =====
 * 文字節點用 data-t 記住翻譯 key，切換語言時只更新文字，不重建畫面，所以不會打斷對局或清掉輸入。
 */
(function (root) {
  'use strict';
  const doc = root.document, T = (k, v) => root.I18N.t(k, v);
  const ICON = root.Art.ICON;

  function setText(el, key, vars) { el.dataset.t = key; el._v = vars; el.textContent = T(key, vars); return el; }
  function setLabel(el, key, vars) { el.dataset.ta = key; el._va = vars; el.setAttribute('aria-label', T(key, vars)); return el; }
  function relabel() {
    doc.querySelectorAll('[data-t]').forEach(e => { e.textContent = T(e.dataset.t, e._v); });
    doc.querySelectorAll('[data-ta]').forEach(e => e.setAttribute('aria-label', T(e.dataset.ta, e._va)));
    doc.querySelectorAll('[data-tp]').forEach(e => { e.placeholder = T(e.dataset.tp); });
  }

  /** h('div.card', { t:'key', v:{}, ta:'aria key', on:{click}, html, ... }, ...children) */
  function h(tag, a, ...kids) {
    const [name, ...cls] = tag.split('.');
    const el = doc.createElement(name || 'div');
    if (cls.length) el.className = cls.join(' ');
    a = a || {};
    for (const k in a) {
      const v = a[k];
      if (v == null || v === false) continue;
      if (k === 't') setText(el, v, a.v); else if (k === 'ta') setLabel(el, v, a.v);
      else if (k === 'tp') { el.dataset.tp = v; el.placeholder = T(v); }
      else if (k === 'v') continue;
      else if (k === 'on') for (const e in v) el.addEventListener(e, v[e]);
      else if (k === 'html') el.innerHTML = v;                  /* 只用於程式內建的 SVG */
      else if (k === 'text') el.textContent = v;
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) el.append(c);
    return el;
  }
  const click = fn => ({ click: e => { root.Sound.play('tap'); fn(e); } });
  const btn = (key, fn, cls, more) => h('button.btn' + (cls ? '.' + cls : ''), Object.assign({ type: 'button', t: key, on: click(fn) }, more));
  const iconBtn = (icon, label, fn, cls) => h('button.icon-btn' + (cls ? '.' + cls : ''), { type: 'button', ta: label, html: ICON[icon], on: click(fn) });

  /* ---------- 選項 ---------- */
  let gid = 0;
  /** opts: [{ v, t|text, icon }]；回傳的元素有 set(v)、disable(bool) */
  function seg(label, opts, value, onChange) {
    const id = 'g' + (++gid);
    const box = h('div.seg', { role: 'radiogroup', 'aria-labelledby': id });
    const items = opts.map(o => {
      const b = h('button.seg-b', { type: 'button', role: 'radio', on: click(() => { if (el.off) return; el.set(o.v); onChange(o.v); }) });
      if (o.icon) { b.append(o.icon); b.classList.add('pic'); }
      b.append(o.t ? h('span', { t: o.t, v: o.vars }) : h('span', { text: o.text }));
      box.append(b);
      return b;
    });
    box.addEventListener('keydown', e => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d || el.off) return;
      e.preventDefault(); e.stopPropagation();
      const i = (opts.findIndex(o => o.v === el.value) + d + opts.length) % opts.length;
      el.set(opts[i].v); items[i].focus(); onChange(opts[i].v);
    });
    const el = h('div.field', {}, h('div.field-l', { id, t: label }), box);
    el.set = v => { el.value = v; items.forEach((b, i) => { const on = opts[i].v === v; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; }); };
    el.disable = off => { el.off = off; items.forEach(b => b.setAttribute('aria-disabled', !!off)); };
    el.set(value);
    return el;
  }
  function toggle(label, value, onChange) {
    const el = h('button.switch', { type: 'button', role: 'switch', on: click(() => { if (el.getAttribute('aria-disabled') === 'true') return; el.set(!el.on_); onChange(el.on_); }) }, h('span.switch-l', { t: label }), h('span.switch-k', { 'aria-hidden': 'true' }));
    el.set = v => { el.on_ = !!v; el.setAttribute('aria-checked', !!v); };
    el.disable = off => el.setAttribute('aria-disabled', !!off);
    el.set(value);
    return el;
  }
  function slider(label, value, onChange) {
    const fill = h('span.sl-f'), knob = h('span.sl-k'), out = h('span.sl-v');
    const bar = h('div.sl', { role: 'slider', tabindex: 0, ta: label, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('span.sl-t', {}, fill), knob);
    const el = h('div.field.sl-row', {}, h('div.field-l', { t: label }), h('div.sl-w', {}, bar, out));
    el.set = v => { v = Math.max(0, Math.min(1, v)); el.value = v; const p = Math.round(v * 100); fill.style.width = p + '%'; knob.style.left = p + '%'; out.textContent = p; bar.setAttribute('aria-valuenow', p); };
    const at = e => { const r = bar.getBoundingClientRect(); el.set(Math.round((e.clientX - r.left - 12) / (r.width - 24) * 20) / 20); onChange(el.value); };
    bar.addEventListener('pointerdown', e => { bar.setPointerCapture(e.pointerId); at(e); });
    bar.addEventListener('pointermove', e => { if (bar.hasPointerCapture(e.pointerId)) at(e); });
    bar.addEventListener('pointerup', () => root.Sound.play('tap'));
    bar.addEventListener('keydown', e => { const d = { ArrowRight: 0.05, ArrowUp: 0.05, ArrowLeft: -0.05, ArrowDown: -0.05 }[e.key]; if (d) { e.preventDefault(); el.set(el.value + d); onChange(el.value); } });
    el.set(value);
    return el;
  }

  /* ---------- 彈窗 ---------- */
  const stack = [];
  function dialog(titleKey, body, o) {
    o = o || {};
    const prev = doc.activeElement, id = 'd' + (++gid);
    const close = why => {
      const i = stack.indexOf(d);
      if (i < 0) return;
      stack.splice(i, 1); mask.remove(); fix();
      if (prev && prev.isConnected && !prev.closest('[inert]')) prev.focus({ preventScroll: true });
      if (o.onClose) o.onClose(why);
    };
    const head = h('div.dialog-head', {}, h('h2', { id, t: titleKey, v: o.vars }), o.locked ? null : iconBtn('close', 'close', () => close('x')));
    const panel = h('section.dialog' + (o.cls ? '.' + o.cls : ''), { role: o.role || 'dialog', 'aria-modal': 'true', 'aria-labelledby': id, tabindex: -1 }, head, h('div.dialog-body', {}, body), o.foot ? h('div.dialog-foot', {}, o.foot) : null);
    const mask = h('div.mask' + (o.clear ? '.clear' : ''), {}, panel);
    mask.addEventListener('pointerdown', e => { if (e.target === mask && !o.locked) close('mask'); });
    const d = { el: mask, panel, close, locked: o.locked, title: head.firstChild };
    stack.push(d); doc.getElementById('dialogs').append(mask); fix();
    panel.focus({ preventScroll: true });
    return d;
  }
  function fix() { const top = stack[stack.length - 1]; doc.getElementById('app').inert = !!top; stack.forEach(d => { d.el.inert = d !== top; }); guardBack(); }
  /* 手機的「上一頁」先關最上層彈窗：有彈窗時多放一筆歷史紀錄，彈窗都關掉就收回 */
  let guard = false, skip = false;
  function guardBack() {
    setTimeout(() => {
      const hs = root.history;
      if (skip) return;
      try {
        if (stack.length && !guard) { hs.pushState(Object.assign({}, hs.state, { ptDialog: 1 }), ''); guard = true; }
        else if (!stack.length && guard) { guard = false; if (hs.state && hs.state.ptDialog) { skip = true; hs.back(); } }
      } catch (e) { guard = skip = false; }
    });
  }
  root.addEventListener('popstate', () => {
    if (skip) { skip = false; guardBack(); return; }
    if (!guard) return;
    guard = false;
    const d = stack[stack.length - 1];
    if (d && !d.locked) d.close('back');
    guardBack();
  });
  doc.addEventListener('keydown', e => {
    const d = stack[stack.length - 1];
    if (!d) return;
    if (e.key === 'Escape' && !d.locked && !doc.querySelector('.lang-menu:not([hidden])')) { e.preventDefault(); d.close('esc'); }
    if (e.key === 'Tab') {
      const list = [...d.panel.querySelectorAll('button,input,[tabindex="0"]')].filter(x => !x.disabled && x.tabIndex >= 0 && x.offsetParent);
      if (!list.length) return;
      const i = list.indexOf(doc.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); list[list.length - 1].focus(); } else if (!e.shiftKey && (i < 0 || i === list.length - 1)) { e.preventDefault(); list[0].focus(); }
    }
  });
  function closeAll() { while (stack.length) stack[stack.length - 1].close('all'); }
  function confirm(titleKey, textKey, okKey, fn, vars) {
    const d = dialog(titleKey, h('p', { t: textKey, v: vars }), { role: 'alertdialog', cls: 'small', foot: [btn('cancel', () => d.close(), 'ghost'), btn(okKey, () => { d.close(); fn(); }, 'danger')] });
    return d;
  }

  function toast(key, vars) {
    const el = h('div.toast', { role: 'status', t: key, v: vars });
    const box = doc.getElementById('toasts'); box.append(el);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => el.remove(), 3600);
  }

  /* ---------- 語言選單 ---------- */
  function langButton() {
    const names = { 'zh-Hant': '繁中', 'zh-Hans': '简中', en: 'English' }, codes = Object.keys(names);
    const menu = h('div.lang-menu', { role: 'listbox', hidden: true, ta: 'language' });
    const b = h('button.icon-btn', { type: 'button', ta: 'language', 'aria-haspopup': 'listbox', 'aria-expanded': 'false', html: ICON.globe });
    const opts = codes.map(c => h('button.lang-o', { type: 'button', role: 'option', lang: c, text: names[c], on: click(() => { root.I18N.set(c); show(false); }) }));
    menu.append(...opts);
    const mark = () => opts.forEach((o, i) => o.setAttribute('aria-selected', codes[i] === root.I18N.lang));
    const show = on => { menu.hidden = !on; b.setAttribute('aria-expanded', on); mark(); if (on) opts[codes.indexOf(root.I18N.lang)].focus(); else b.focus({ preventScroll: true }); };
    b.addEventListener('click', () => { root.Sound.play('tap'); show(menu.hidden); });
    menu.addEventListener('keydown', e => {
      const i = opts.indexOf(doc.activeElement), d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (d) { e.preventDefault(); opts[(i + d + 3) % 3].focus(); }
      if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); show(false); }
      if (e.key === 'Tab') menu.hidden = true;
    });
    doc.addEventListener('pointerdown', e => { if (!menu.hidden && !wrap.contains(e.target)) { menu.hidden = true; b.setAttribute('aria-expanded', 'false'); } });
    const wrap = h('div.lang', {}, b, menu);
    return wrap;
  }

  root.UI = { h, T, btn, iconBtn, seg, toggle, slider, dialog, confirm, closeAll, toast, langButton, setText, setLabel, relabel, click, stack };
})(typeof self !== 'undefined' ? self : this);
