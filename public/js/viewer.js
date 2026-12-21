// Full-screen painting viewer (zoom and pan) and "View on wall" rooms drawn to scale.
// Loaded by site.js the first time a visitor uses either. Paintings are shown as photographed:
// no filters, no recolouring; the photo is only scaled.

const svgIcon = (path) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICON = {
  plus: svgIcon('M12 5v14M5 12h14'),
  minus: svgIcon('M5 12h14'),
  close: svgIcon('M6 6l12 12M18 6L6 18'),
  fit: svgIcon('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'),
  full: svgIcon('M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5M4 4l6 6M20 4l-6 6M4 20l6-6M20 20l-6-6'),
  prev: svgIcon('M15 5l-7 7l7 7'),
  next: svgIcon('M9 5l7 7l-7 7'),
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const art = (d) => ({
  title: d.artTitle, href: d.artHref, style: d.artStyle, win: Number(d.artWin), hin: Number(d.artHin),
  price: d.artPrice, status: d.artStatus, src: d.artSrc, sm: d.artSm, pw: Number(d.artPw), ph: Number(d.artPh), alt: d.artAlt || '',
});
const lock = (on) => document.documentElement.classList.toggle('is-locked', on);
const onThisPage = (href) => href && new URL(href, location.href).pathname === location.pathname;

// ====================================================================================
// Viewer
// ====================================================================================
let viewer = null;

function buildViewer() {
  const dlg = document.createElement('dialog');
  dlg.className = 'viewer';
  dlg.setAttribute('aria-label', 'Painting viewer');
  dlg.innerHTML = `
    <div class="viewer-bar">
      <p class="viewer-title" data-v-title></p>
      <div class="viewer-tools">
        <button type="button" class="icon-btn" data-v-out aria-label="Zoom out">${ICON.minus}</button>
        <span class="viewer-zoom" data-v-level aria-live="polite">Fit</span>
        <button type="button" class="icon-btn" data-v-in aria-label="Zoom in">${ICON.plus}</button>
        <button type="button" class="icon-btn" data-v-fit aria-label="Fit to screen">${ICON.fit}</button>
        <button type="button" class="icon-btn" data-v-full aria-label="Full screen">${ICON.full}</button>
        <button type="button" class="icon-btn" data-v-close aria-label="Close the viewer">${ICON.close}</button>
      </div>
    </div>
    <div class="viewer-stage" data-v-stage><img alt="" draggable="false" decoding="async"></div>
    <div class="viewer-foot">
      <span>Scroll, pinch or double-click to zoom. Drag to move around the painting.</span>
      <div class="viewer-nav">
        <button type="button" class="round-btn" data-v-prev aria-label="Previous">${ICON.prev}</button>
        <span data-v-count></span>
        <button type="button" class="round-btn" data-v-next aria-label="Next">${ICON.next}</button>
        <a class="text-btn" data-v-link href="#">View the painting</a>
      </div>
    </div>`;
  document.body.append(dlg);

  const stage = dlg.querySelector('[data-v-stage]');
  const img = stage.querySelector('img');
  const level = dlg.querySelector('[data-v-level]');
  const s = { items: [], index: 0, scale: 1, x: 0, y: 0, max: 4, pointers: new Map(), pinch: null, drag: null, moved: false };

  const bounds = () => ({ sw: stage.clientWidth, sh: stage.clientHeight, lx: img.offsetLeft, ly: img.offsetTop, w: img.offsetWidth, h: img.offsetHeight });
  function clamp() {
    const b = bounds();
    const W = b.w * s.scale;
    const H = b.h * s.scale;
    s.x = W <= b.sw ? (b.sw - W) / 2 - b.lx : Math.min(-b.lx, Math.max(b.sw - b.lx - W, s.x));
    s.y = H <= b.sh ? (b.sh - H) / 2 - b.ly : Math.min(-b.ly, Math.max(b.sh - b.ly - H, s.y));
  }
  function apply() {
    if (s.scale <= 1.001) { s.scale = 1; s.x = 0; s.y = 0; } else clamp();
    img.style.transform = `translate(${s.x}px, ${s.y}px) scale(${s.scale})`;
    stage.classList.toggle('is-zoomed', s.scale > 1);
    level.textContent = s.scale === 1 ? 'Fit' : `${Math.round(s.scale * 100)}%`;
  }
  // Zoom so the point under (px, py) stays where it is.
  function zoomAt(next, px, py) {
    const b = bounds();
    next = Math.min(s.max, Math.max(1, next));
    const ux = (px - b.lx - s.x) / s.scale;
    const uy = (py - b.ly - s.y) / s.scale;
    s.x = px - b.lx - ux * next;
    s.y = py - b.ly - uy * next;
    s.scale = next;
    apply();
  }
  const center = () => [stage.clientWidth / 2, stage.clientHeight / 2];
  const local = (e) => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  function show(i) {
    s.index = (i + s.items.length) % s.items.length;
    const it = art(s.items[s.index]);
    s.scale = 1; s.x = 0; s.y = 0;
    img.style.transform = '';
    img.alt = it.alt;
    img.width = it.pw; img.height = it.ph;
    img.src = it.sm || it.src;
    if (it.src && it.src !== it.sm) {
      const full = new Image();
      full.onload = () => { if (art(s.items[s.index]).src === it.src) img.src = it.src; };
      full.src = it.src;
    }
    // Allow zooming to about 1.6x the photo's own resolution.
    const fit = () => { s.max = Math.max(3, Math.min(8, (it.pw / Math.max(1, img.offsetWidth)) * 1.6)); apply(); };
    requestAnimationFrame(fit);
    dlg.querySelector('[data-v-title]').textContent = `${it.title || ''}${it.price ? ` · ${it.price}` : ''}`;
    const many = s.items.length > 1;
    dlg.querySelector('[data-v-count]').textContent = many ? `${s.index + 1} / ${s.items.length}` : '';
    dlg.querySelectorAll('[data-v-prev], [data-v-next]').forEach((b) => { b.hidden = !many; });
    const link = dlg.querySelector('[data-v-link]');
    link.hidden = !it.href || onThisPage(it.href);
    if (it.href) link.href = it.href;
  }

  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const [px, py] = local(e);
    zoomAt(s.scale * Math.exp(-e.deltaY * 0.0016), px, py);
  }, { passive: false });
  stage.addEventListener('dblclick', (e) => { const [px, py] = local(e); zoomAt(s.scale > 1.2 ? 1 : 2.5, px, py); });
  stage.addEventListener('pointerdown', (e) => {
    stage.setPointerCapture(e.pointerId);
    s.pointers.set(e.pointerId, local(e));
    s.moved = false;
    if (s.pointers.size === 2) {
      const [a, b] = [...s.pointers.values()];
      s.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), scale: s.scale };
      s.drag = null;
    } else {
      s.drag = { x: e.clientX, y: e.clientY, ox: s.x, oy: s.y };
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (!s.pointers.has(e.pointerId)) return;
    s.pointers.set(e.pointerId, local(e));
    if (s.pinch && s.pointers.size === 2) {
      const [a, b] = [...s.pointers.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      zoomAt(s.pinch.scale * (d / s.pinch.d), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      s.moved = true;
    } else if (s.drag) {
      const dx = e.clientX - s.drag.x;
      const dy = e.clientY - s.drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) s.moved = true;
      if (s.scale > 1) {
        stage.classList.add('is-dragging');
        s.x = s.drag.ox + dx; s.y = s.drag.oy + dy;
        apply();
      }
    }
  });
  const end = (e) => {
    const wasSwipe = s.drag && s.scale === 1 && s.pointers.size === 1 && e.type === 'pointerup' ? e.clientX - s.drag.x : 0;
    s.pointers.delete(e.pointerId);
    if (s.pointers.size < 2) s.pinch = null;
    if (!s.pointers.size) { s.drag = null; stage.classList.remove('is-dragging'); }
    if (Math.abs(wasSwipe) > 60 && s.items.length > 1) show(s.index + (wasSwipe < 0 ? 1 : -1));
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);

  dlg.querySelector('[data-v-in]').addEventListener('click', () => zoomAt(s.scale * 1.5, ...center()));
  dlg.querySelector('[data-v-out]').addEventListener('click', () => zoomAt(s.scale / 1.5, ...center()));
  dlg.querySelector('[data-v-fit]').addEventListener('click', () => zoomAt(1, ...center()));
  dlg.querySelector('[data-v-prev]').addEventListener('click', () => show(s.index - 1));
  dlg.querySelector('[data-v-next]').addEventListener('click', () => show(s.index + 1));
  dlg.querySelector('[data-v-close]').addEventListener('click', () => dlg.close());
  const fullBtn = dlg.querySelector('[data-v-full]');
  fullBtn.hidden = !document.fullscreenEnabled;
  fullBtn.addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : dlg.requestFullscreen()).catch(() => {}));
  dlg.addEventListener('keydown', (e) => {
    if (e.target.closest('button, a') && (e.key === 'Enter' || e.key === ' ')) return;
    const step = 60;
    const keys = {
      '+': () => zoomAt(s.scale * 1.5, ...center()),
      '=': () => zoomAt(s.scale * 1.5, ...center()),
      '-': () => zoomAt(s.scale / 1.5, ...center()),
      0: () => zoomAt(1, ...center()),
      ArrowLeft: () => (s.scale > 1 ? (s.x += step, apply()) : show(s.index - 1)),
      ArrowRight: () => (s.scale > 1 ? (s.x -= step, apply()) : show(s.index + 1)),
      ArrowUp: () => { if (s.scale > 1) { s.y += step; apply(); } },
      ArrowDown: () => { if (s.scale > 1) { s.y -= step; apply(); } },
    };
    if (keys[e.key]) { e.preventDefault(); keys[e.key](); }
  });
  dlg.addEventListener('close', () => {
    lock(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (s.opener && s.opener.isConnected) s.opener.focus();
  });
  window.addEventListener('resize', () => { if (dlg.open) apply(); });

  return { dlg, s, show, zoomAt, center };
}

export function openViewer(items, index = 0, { fullscreen = false, opener = null, zoomIn = false } = {}) {
  if (!items.length) return;
  viewer ||= buildViewer();
  viewer.s.items = items;
  viewer.s.opener = opener;
  viewer.dlg.showModal();
  lock(true);
  viewer.show(index);
  viewer.dlg.querySelector('[data-v-close]').focus();
  if (fullscreen && document.fullscreenEnabled) viewer.dlg.requestFullscreen().catch(() => {});
  if (zoomIn) {
    const img = viewer.dlg.querySelector('img');
    const go = () => requestAnimationFrame(() => viewer.zoomAt(2.5, ...viewer.center()));
    if (img.complete) go(); else img.addEventListener('load', go, { once: true });
  }
}

// ====================================================================================
// View on wall
// ====================================================================================
// Furniture drawn in inches (1 SVG unit = 1 inch), so it scales exactly like the painting.
const FURNITURE = {
  sofa: { w: 84, h: 33, label: 'Sofa, 84 in wide', svg: `
    <rect x="5" y="2" width="74" height="19" rx="3" fill="#cdbda1"/>
    <rect x="8" y="4" width="22" height="15" rx="3.5" fill="#ded2bb"/><rect x="31" y="4" width="22" height="15" rx="3.5" fill="#e1d5bf"/><rect x="54" y="4" width="22" height="15" rx="3.5" fill="#ded2bb"/>
    <rect x="13" y="10" width="11" height="9.5" rx="3" fill="#c98a6b" transform="rotate(-7 18.5 15)"/><rect x="60" y="10" width="11" height="9.5" rx="3" fill="#a9b893" transform="rotate(6 65.5 15)"/>
    <rect x="6" y="18" width="72" height="7.5" rx="2.5" fill="#e6dbc7"/>
    <rect x="0" y="12" width="9" height="17" rx="3.5" fill="#d3c4a9"/><rect x="75" y="12" width="9" height="17" rx="3.5" fill="#d3c4a9"/>
    <rect x="2" y="24.5" width="80" height="5" rx="1.5" fill="#bcaa8d"/>
    <rect x="6" y="29.5" width="2" height="3.5" fill="#5e4130"/><rect x="76" y="29.5" width="2" height="3.5" fill="#5e4130"/>` },
  plant: { w: 22, h: 54, svg: `
    <g fill="#7d9468"><path d="M11 38C9 28 3 22 1 14c6 3 10 10 10 24z"/><path d="M11 38c2-12 8-20 10-28c-6 4-10 12-10 28z"/></g>
    <path d="M11 38C10 24 11 10 11 0c3 9 3 24 0 38z" fill="#6b8459"/>
    <g fill="#8fa77a"><path d="M11 38C7 31 2 30 0 26c5 0 9 4 11 12z"/><path d="M11 38c4-6 9-8 11-11c-5 0-9 3-11 11z"/></g>
    <rect x="3.5" y="37" width="15" height="2.5" fill="#b8704f"/><path d="M4.5 39.5h13l-1.5 14.5H6z" fill="#c98a6b"/>` },
  bench: { w: 60, h: 18, label: 'Bench, 60 in wide', svg: `
    <rect x="0" y="1.5" width="60" height="3.5" fill="#a8743f"/><rect x="0" y="1.5" width="60" height="1" fill="#c39461"/>
    <rect x="5" y="5" width="2.5" height="13" fill="#7a5230"/><rect x="52.5" y="5" width="2.5" height="13" fill="#7a5230"/><rect x="5" y="12" width="50" height="1.6" fill="#7a5230"/>` },
  chair: { w: 34, h: 38, label: 'Armchair, 34 in wide', svg: `
    <rect x="4" y="0" width="26" height="24" rx="6" fill="#a9b893"/>
    <rect x="0" y="14" width="7" height="18" rx="3" fill="#98a983"/><rect x="27" y="14" width="7" height="18" rx="3" fill="#98a983"/>
    <rect x="5" y="20" width="24" height="7" rx="2.5" fill="#b9c7a4"/><rect x="2" y="27" width="30" height="5" rx="1.5" fill="#8e9f79"/>
    <path d="M5 32h2l-1 6H4.5zM27 32h2l.5 6H28z" fill="#5e4130"/>` },
  lamp: { w: 16, h: 62, svg: `
    <path d="M3 0h10l3 12H0z" fill="#f4e7cd"/><path d="M3 0h10l.6 2.4H2.4z" fill="#e8d6b3"/>
    <rect x="7.4" y="12" width="1.2" height="48" fill="#3b3632"/><ellipse cx="8" cy="61" rx="6" ry="1.2" fill="#3b3632"/>` },
  table: { w: 18, h: 22, svg: `
    <rect x="0" y="0" width="18" height="2" fill="#8f5e2e"/><rect x="2" y="2" width="1.6" height="20" fill="#6b4a32"/><rect x="14.4" y="2" width="1.6" height="20" fill="#6b4a32"/>
    <path d="M7 0c-.5-3 .5-5 2-6c1.5 1 2.5 3 2 6z" fill="#c98a6b"/>` },
};

const ROOMS = {
  living: { label: 'Living room', wall: '#ece3d4', main: 'sofa', side: [{ k: 'plant', x: 60 }] },
  gallery: { label: 'Gallery', wall: '#f7f4ee', main: 'bench', spot: true, side: [], floor: 'gallery' },
  reading: { label: 'Reading corner', wall: '#e3e8d8', main: 'chair', side: [{ k: 'lamp', x: 30 }, { k: 'table', x: -31 }] },
};
const WALLS = [['Warm white', '#f6f1e8'], ['Greige', '#ece3d4'], ['Sage', '#dbe2cd'], ['Peach', '#f2dccb'], ['Lavender', '#e3dcec'], ['Clay', '#d9b29a'], ['Mist blue', '#d3dbe2']];
const FRAME_IN = 1.25;
const MAT_IN = 2.5;

// Draws the room into `scene` (a .scene element). All measurements in inches, converted with one scale.
function drawScene(scene, a, opt) {
  const W = scene.clientWidth;
  const H = scene.clientHeight;
  if (!W || !H) return;
  const room = ROOMS[opt.room] || ROOMS.living;
  scene.className = `scene scene--${opt.room}`;
  scene.style.setProperty('--wall', opt.wall || room.wall);

  const border = opt.framed ? FRAME_IN + MAT_IN : 0;
  const artW = a.win;
  const artH = a.pw ? a.win * (a.ph / a.pw) : a.hin; // the photo's own proportions
  const outW = artW + 2 * border;
  const outH = artH + 2 * border;
  const main = FURNITURE[room.main];
  const centre = room.main === 'bench' ? 57 : main.h + 9 + outH / 2;
  const top = centre + outH / 2;

  const floorH = H * 0.2;
  const wallPx = H - floorH;
  let ppi = wallPx / Math.max(80, top + 14);
  ppi = Math.min(ppi, (W * 0.62) / outW);
  const floorY = wallPx;
  const cx = W / 2;
  const px = (inches) => `${(inches * ppi).toFixed(2)}px`;

  const parts = [];
  parts.push(`<div class="scene-wall" style="height:${floorY}px"></div>`);
  parts.push(`<div class="scene-sun" style="left:${W * 0.1}px"></div>`);
  parts.push(`<div class="scene-skirting" style="top:${floorY - 4 * ppi}px;height:${4 * ppi}px"></div>`);
  parts.push(`<div class="scene-floor" style="height:${floorH}px"></div>`);
  if (room.spot) parts.push(`<div class="scene-spot" style="left:${cx - outW * ppi}px;top:${floorY - top * ppi - outH * ppi * 0.5}px;width:${outW * ppi * 2}px;height:${outH * ppi * 2}px"></div>`);
  const item = (key, offsetIn) => {
    const f = FURNITURE[key];
    const left = cx + offsetIn * ppi - (f.w * ppi) / 2;
    return `<div class="scene-shadow" style="left:${left - f.w * ppi * 0.04}px;top:${floorY - 6}px;width:${f.w * ppi * 1.08}px;height:${Math.max(8, 5 * ppi)}px"></div>`
      + `<div class="scene-item" style="left:${left}px;top:${floorY - f.h * ppi + 2}px;width:${px(f.w)};height:${px(f.h)}"><svg viewBox="0 0 ${f.w} ${f.h}" aria-hidden="true">${f.svg}</svg></div>`;
  };
  for (const s of room.side) parts.push(item(s.k, s.x));
  parts.push(item(room.main, 0));
  parts.push(`<div class="scene-ruler" style="left:${cx - (artW * ppi) / 2}px;top:${floorY - top * ppi - 22}px;width:${px(artW)}">${esc(a.win)} in</div>`);

  const src = artW * ppi > 380 ? a.src : a.sm || a.src;
  const imgTag = `<img src="${esc(src)}" alt="${esc(a.alt)}" width="${a.pw}" height="${a.ph}" decoding="async">`;
  const artHtml = opt.framed
    ? `<span class="frame frame--${esc((a.style || '').toLowerCase())}" style="--fw:${px(FRAME_IN)};--mat:${px(MAT_IN)}"><span class="frame-mat">${imgTag}</span></span>`
    : imgTag;
  parts.push(`<div class="scene-art${opt.framed ? '' : ' is-bare'}" style="left:${cx - (outW * ppi) / 2}px;top:${floorY - top * ppi}px;width:${px(outW)}">${artHtml}</div>`);

  // style="" attributes are set through the DOM below, which the site's Content Security Policy allows.
  scene.innerHTML = parts.join('').replace(/ style="([^"]*)"/g, ' data-style="$1"');
  scene.querySelectorAll('[data-style]').forEach((el) => {
    for (const decl of el.dataset.style.split(';')) {
      const i = decl.indexOf(':');
      if (i > 0) el.style.setProperty(decl.slice(0, i).trim(), decl.slice(i + 1).trim());
    }
    el.removeAttribute('data-style');
  });
  return { ppi, main, centre };
}

function mountScene(host, a, opt) {
  let scene = host.querySelector('.scene');
  if (!scene) { scene = document.createElement('div'); scene.className = 'scene'; host.append(scene); }
  const draw = () => drawScene(scene, a, opt);
  const ro = new ResizeObserver(draw);
  ro.observe(scene);
  draw();
  return { scene, draw, ro };
}

// The small preview on a painting page.
export function renderPreview(host, data) {
  const a = art(data);
  const fallback = host.querySelector('.wall-preview-fallback');
  if (fallback) fallback.remove();
  mountScene(host, a, { room: 'living', framed: true });
}

let wall = null;
export function openWall(data, opener = null) {
  const a = art(data);
  if (!wall) {
    const dlg = document.createElement('dialog');
    dlg.className = 'wallview';
    dlg.setAttribute('aria-label', 'View on wall');
    dlg.innerHTML = `
      <div class="wallview-bar">
        <p class="viewer-title" data-w-title></p>
        <button type="button" class="icon-btn" data-w-close aria-label="Close the wall view">${ICON.close}</button>
      </div>
      <div class="wallview-body">
        <div class="wallview-stage" data-w-stage></div>
        <div class="wallview-side">
          <div><h3>Room</h3><div class="seg" data-w-rooms>${Object.entries(ROOMS).map(([k, r]) => `<button type="button" data-room="${k}" aria-pressed="false">${r.label}</button>`).join('')}</div></div>
          <div><h3>Wall colour</h3><div class="swatches" data-w-walls>${WALLS.map(([n, c]) => `<button type="button" data-wall-colour="${c}" aria-label="${n}" title="${n}" aria-pressed="false"></button>`).join('')}</div></div>
          <div><h3>Show it</h3><div class="seg" data-w-frame><button type="button" data-framed="1" aria-pressed="true">Framed</button><button type="button" data-framed="0" aria-pressed="false">Unframed, as it ships</button></div></div>
          <div class="wall-facts" data-w-facts></div>
          <div class="wall-links" data-w-links></div>
        </div>
      </div>`;
    document.body.append(dlg);
    dlg.querySelectorAll('[data-wall-colour]').forEach((b) => { b.style.background = b.dataset.wallColour; });
    const state = { room: 'living', wall: null, framed: true, a: null, mounted: null, opener: null };
    const stage = dlg.querySelector('[data-w-stage]');
    const refresh = () => {
      const room = ROOMS[state.room];
      dlg.querySelectorAll('[data-room]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.room === state.room)));
      dlg.querySelectorAll('[data-wall-colour]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.wallColour === (state.wall || room.wall))));
      dlg.querySelectorAll('[data-framed]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.framed === '1') === state.framed)));
      if (state.mounted) state.mounted.ro.disconnect();
      state.mounted = mountScene(stage, state.a, state);
      const f = FURNITURE[room.main];
      dlg.querySelector('[data-w-facts]').innerHTML = `
        <p><strong>${esc(state.a.title)}</strong>: ${esc(state.a.win)} × ${esc(state.a.hin)} in, unframed.</p>
        ${state.framed ? `<p>Frame shown for display only (about ${FRAME_IN} in moulding and ${MAT_IN} in mat). Paintings are sold unframed.</p>` : ''}
        <p>${esc(f.label)}, drawn to the same scale. ${room.main === 'bench'
    ? 'The painting hangs at gallery height, its centre 57 in above the floor.'
    : `The painting hangs about 9 in above the ${room.main === 'sofa' ? 'sofa' : 'chair'}, the usual spacing.`}</p>
        <p>Sizes are approximate; screens differ.</p>`;
      const links = [];
      if (state.a.href && !onThisPage(state.a.href)) links.push(`<a class="text-btn" href="${esc(state.a.href)}">View the painting</a>`);
      if (state.a.status !== 'sold' && state.a.href) links.push(`<a class="btn" href="${esc(state.a.href)}#enquire">Enquire</a>`);
      dlg.querySelector('[data-w-links]').innerHTML = links.join(' ');
    };
    dlg.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.room) { state.room = b.dataset.room; state.wall = null; }
      else if (b.dataset.wallColour) state.wall = b.dataset.wallColour;
      else if (b.dataset.framed) state.framed = b.dataset.framed === '1';
      else if (b.hasAttribute('data-w-close')) { dlg.close(); return; }
      else return;
      refresh();
    });
    dlg.addEventListener('click', (e) => { if (e.target.closest('a[href*="#enquire"]') && onThisPage(e.target.closest('a').href)) dlg.close(); });
    dlg.addEventListener('close', () => {
      lock(false);
      if (state.mounted) state.mounted.ro.disconnect();
      if (state.opener && state.opener.isConnected) state.opener.focus();
    });
    wall = { dlg, state, refresh };
  }
  wall.state.a = a;
  wall.state.opener = opener;
  wall.dlg.querySelector('[data-w-title]').textContent = `${a.title} on your wall`;
  wall.dlg.showModal();
  lock(true);
  wall.refresh();
  wall.dlg.querySelector('[data-w-close]').focus();
}
