// PREETISINGHARTS site behaviour. Plain JS, no build step. Each part runs only on pages that have its markup.
// The full-screen viewer, wall view and 3D gallery are separate files, loaded only when first used.

const VERSION = (() => {
  try { return new URL(document.currentScript.src).searchParams.get('v') || ''; } catch { return ''; }
})();
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
const motionOK = () => !reducedMotion.matches;
const run = (fn) => { try { fn(); } catch (err) { console.error(err); } };
const loadViewer = () => import(`/js/viewer.js?v=${VERSION}`);

// ---------- Scroll reveals (runs first, so content never stays hidden) ----------
run(() => {
  const items = [...document.querySelectorAll('.reveal')];
  if (!items.length) return;
  if (!('IntersectionObserver' in window) || !motionOK()) {
    items.forEach((el) => el.classList.add('is-in'));
    return;
  }
  const io = new IntersectionObserver((entries) => {
    let n = 0;
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.style.setProperty('--d', `${Math.min(n++, 6) * 90}ms`);
      entry.target.classList.add('is-in');
      io.unobserve(entry.target);
    }
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.06 });
  items.forEach((el) => io.observe(el));
});

// ---------- Header: compact on scroll, menu on phones ----------
run(() => {
  const header = document.querySelector('[data-header]');
  if (!header) return;
  let ticking = false;
  const update = () => { header.classList.toggle('is-scrolled', window.scrollY > 24); ticking = false; };
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  update();

  const toggle = header.querySelector('[data-menu-toggle]');
  const nav = header.querySelector('.site-nav');
  const setOpen = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('is-open', open);
    document.documentElement.classList.toggle('is-locked', open);
  };
  toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav.classList.contains('is-open')) { setOpen(false); toggle.focus(); }
  });
  window.matchMedia('(min-width: 861px)').addEventListener('change', (e) => { if (e.matches) setOpen(false); });
});

// ---------- Home: page colour follows the section in view ----------
run(() => {
  const sections = document.querySelectorAll('body.page-home section[data-tone]');
  if (!sections.length || !('IntersectionObserver' in window)) return;
  document.body.classList.add('tones');
  document.body.dataset.tone = 'ivory';
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) if (entry.isIntersecting) document.body.dataset.tone = entry.target.dataset.tone;
  }, { rootMargin: '-48% 0px -48% 0px' });
  sections.forEach((s) => io.observe(s));
});

// ---------- Home: hero slideshow ----------
run(() => {
  const hero = document.querySelector('[data-hero]');
  const slides = hero ? [...hero.querySelectorAll('[data-slide]')] : [];
  if (slides.length < 2) return;
  const DURATION = 6500;
  const stage = hero.querySelector('.hero-stage');
  const num = hero.querySelector('[data-slide-num]');
  const bar = hero.querySelector('[data-slide-bar]');
  const pauseBtn = hero.querySelector('[data-slide-pause]');
  let index = 0;
  let timer = null;
  let userPaused = !motionOK();
  let hovering = false;
  let inView = true;
  bar.parentElement.style.setProperty('--slide-ms', `${DURATION}ms`);
  pauseBtn.setAttribute('aria-pressed', String(userPaused));
  pauseBtn.setAttribute('aria-label', userPaused ? 'Play the slideshow' : 'Pause the slideshow');

  const prepare = (i) => { const img = slides[i % slides.length].querySelector('img'); if (img) img.loading = 'eager'; };
  const show = (next) => {
    next = (next + slides.length) % slides.length;
    if (next === index) return;
    const prev = slides[index];
    prev.classList.remove('is-active');
    prev.classList.add('is-leaving');
    prev.setAttribute('aria-hidden', 'true');
    prev.querySelector('.hero-art').tabIndex = -1;
    setTimeout(() => prev.classList.remove('is-leaving'), 1300);
    const slide = slides[next];
    slide.classList.add('is-active');
    slide.removeAttribute('aria-hidden');
    slide.querySelector('.hero-art').removeAttribute('tabindex');
    index = next;
    num.textContent = String(index + 1);
    prepare(index + 1);
    schedule();
  };
  const running = () => !userPaused && !hovering && inView && !document.hidden;
  function schedule() {
    clearTimeout(timer);
    bar.classList.remove('is-running');
    if (!running()) return;
    void bar.offsetWidth; // restart the progress line
    bar.classList.add('is-running');
    timer = setTimeout(() => show(index + 1), DURATION);
  }

  hero.querySelector('[data-slide-next]').addEventListener('click', () => show(index + 1));
  hero.querySelector('[data-slide-prev]').addEventListener('click', () => show(index - 1));
  pauseBtn.addEventListener('click', () => {
    userPaused = !userPaused;
    pauseBtn.setAttribute('aria-pressed', String(userPaused));
    pauseBtn.setAttribute('aria-label', userPaused ? 'Play the slideshow' : 'Pause the slideshow');
    schedule();
  });
  stage.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { hovering = true; schedule(); } });
  stage.addEventListener('pointerleave', () => { hovering = false; schedule(); });
  stage.addEventListener('focusin', () => { hovering = true; schedule(); });
  stage.addEventListener('focusout', () => { hovering = false; schedule(); });
  document.addEventListener('visibilitychange', schedule);
  new IntersectionObserver(([e]) => { inView = e.isIntersecting; schedule(); }).observe(hero);

  // Swipe on touch screens.
  let startX = null;
  stage.addEventListener('touchstart', (e) => { startX = e.touches[0].clientX; }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (startX === null) return;
    const dx = e.changedTouches[0].clientX - startX;
    if (Math.abs(dx) > 45) show(index + (dx < 0 ? 1 : -1));
    startX = null;
  });

  window.addEventListener('load', () => prepare(1));
  schedule();
});

// ---------- Home: parallax (mouse depth + gentle scroll drift) ----------
run(() => {
  if (!motionOK()) return;
  const hero = document.querySelector('[data-hero]');
  const layers = hero ? [...hero.querySelectorAll('[data-depth]')] : [];
  const copy = hero && hero.querySelector('.hero-copy');
  const drifts = [...document.querySelectorAll('[data-parallax]')];
  if (!layers.length && !drifts.length) return;
  const target = { x: 0, y: 0 };
  const now = { x: 0, y: 0 };
  let raf = null;

  const frame = () => {
    now.x += (target.x - now.x) * 0.075;
    now.y += (target.y - now.y) * 0.075;
    const sy = Math.min(window.scrollY, window.innerHeight * 1.2);
    for (const el of layers) {
      const d = Number(el.dataset.depth);
      el.style.transform = `translate3d(${(now.x * d).toFixed(2)}px, ${(now.y * d + sy * d * 0.012).toFixed(2)}px, 0)`;
    }
    if (copy) copy.style.transform = sy > 0 ? `translate3d(0, ${(sy * 0.12).toFixed(1)}px, 0)` : '';
    for (const el of drifts) {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) continue;
      const offset = (r.top + r.height / 2 - window.innerHeight / 2) * Number(el.dataset.parallax);
      el.style.setProperty('--py', `${(-offset).toFixed(1)}px`);
    }
    const settling = Math.abs(target.x - now.x) + Math.abs(target.y - now.y) > 0.01;
    raf = settling ? requestAnimationFrame(frame) : null;
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
  if (hero && finePointer.matches) {
    hero.addEventListener('pointermove', (e) => {
      const r = hero.getBoundingClientRect();
      target.x = ((e.clientX - r.left) / r.width - 0.5) * 2;
      target.y = ((e.clientY - r.top) / r.height - 0.5) * 2;
      kick();
    });
    hero.addEventListener('pointerleave', () => { target.x = 0; target.y = 0; kick(); });
  }
  window.addEventListener('scroll', kick, { passive: true });
  kick();
});

// ---------- 3D tilt: frames lean toward the pointer ----------
run(() => {
  if (!finePointer.matches || !motionOK()) return;
  document.addEventListener('pointermove', (e) => {
    const frame = e.target.closest && e.target.closest('[data-tilt]');
    if (!frame) return;
    const r = frame.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width - 0.5;
    const ny = (e.clientY - r.top) / r.height - 0.5;
    frame.classList.add('is-tilting');
    frame.style.setProperty('--ry', `${(nx * 7).toFixed(2)}deg`);
    frame.style.setProperty('--rx', `${(-ny * 5).toFixed(2)}deg`);
  }, { passive: true });
  document.addEventListener('pointerout', (e) => {
    const frame = e.target.closest && e.target.closest('[data-tilt]');
    if (!frame || frame.contains(e.relatedTarget)) return;
    frame.classList.remove('is-tilting');
    frame.style.removeProperty('--rx');
    frame.style.removeProperty('--ry');
  });
});

// ---------- Collection: filter rooms in place ----------
run(() => {
  const rooms = document.querySelector('[data-rooms]');
  const filters = document.querySelector('[data-filters]');
  if (!rooms || !filters || rooms.hasAttribute('data-server-filtered')) return;
  const list = [...rooms.querySelectorAll('[data-room]')];
  const title = document.querySelector('[data-shop-title]');
  const siteName = document.title.split(' | ').pop();
  let busy = null;

  const apply = (style, push) => {
    const valid = list.some((r) => r.dataset.room === style) ? style : '';
    filters.querySelectorAll('[data-filter]').forEach((a) => {
      if (a.dataset.filter === valid) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    title.textContent = valid ? `${valid} paintings` : title.dataset.allTitle;
    document.title = `${valid ? `${valid} paintings` : 'Collection'} | ${siteName}`;
    if (push) history.pushState({ style: valid }, '', valid ? `/shop?style=${encodeURIComponent(valid)}` : '/shop');

    clearTimeout(busy);
    const visible = list.filter((r) => !r.hidden);
    visible.forEach((r) => r.classList.add('is-out'));
    busy = setTimeout(() => {
      list.forEach((r) => {
        const show = !valid || r.dataset.room === valid;
        r.hidden = !show;
        if (show) {
          r.classList.add('is-out');
          r.querySelectorAll('.reveal').forEach((el) => el.classList.add('is-in'));
        }
      });
      const top = filters.getBoundingClientRect().top;
      if (top < 0) window.scrollTo({ top: window.scrollY + top - 90, behavior: motionOK() ? 'smooth' : 'auto' });
      requestAnimationFrame(() => requestAnimationFrame(() => list.forEach((r) => r.classList.remove('is-out'))));
    }, visible.length && motionOK() ? 320 : 0);
  };

  filters.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-filter]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
    e.preventDefault();
    apply(a.dataset.filter, true);
  });
  window.addEventListener('popstate', () => apply(new URLSearchParams(location.search).get('style') || '', false));
});

// ---------- Painting page: thumbnails swap the main photo ----------
run(() => {
  const main = document.querySelector('[data-gallery-main]');
  if (!main) return;
  const img = main.querySelector('img');
  const exhibit = document.querySelector('[data-exhibit]');
  const thumbs = [...document.querySelectorAll('.thumb')];
  thumbs.forEach((btn) => {
    btn.addEventListener('click', () => {
      img.srcset = btn.dataset.srcset || '';
      img.src = btn.dataset.full;
      img.alt = btn.dataset.alt;
      img.width = Number(btn.dataset.w);
      img.height = Number(btn.dataset.h);
      main.href = btn.dataset.full;
      Object.assign(exhibit.dataset, { artSrc: btn.dataset.full, artSm: btn.dataset.sm, artPw: btn.dataset.w, artPh: btn.dataset.h, artAlt: btn.dataset.alt });
      thumbs.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    });
  });
});

// ---------- Full-screen viewer and wall view (loaded on first use) ----------
run(() => {
  const artOf = (el) => el.closest('[data-art-src]') || document.querySelector('[data-exhibit]');

  // What the viewer can step through: every photo of this painting, or the visible paintings in the list.
  const viewerItems = (source) => {
    if (source.matches('[data-exhibit]')) {
      const thumbs = [...document.querySelectorAll('.thumb')];
      if (thumbs.length) {
        const items = thumbs.map((t) => ({ ...source.dataset, artSrc: t.dataset.full, artSm: t.dataset.sm, artPw: t.dataset.w, artPh: t.dataset.h, artAlt: t.dataset.alt }));
        return { items, index: Math.max(0, thumbs.findIndex((t) => t.getAttribute('aria-pressed') === 'true')) };
      }
      return { items: [{ ...source.dataset }], index: 0 };
    }
    const group = [...document.querySelectorAll('.card[data-art-src]')].filter((c) => !c.closest('[hidden]'));
    return { items: group.map((c) => ({ ...c.dataset })), index: Math.max(0, group.indexOf(source)) };
  };

  document.addEventListener('click', async (e) => {
    const zoom = e.target.closest('[data-zoom], [data-fullscreen], [data-gallery-main]');
    const wall = e.target.closest('[data-wall]');
    if (!zoom && !wall) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    const source = artOf(zoom || wall);
    if (!source) return;
    e.preventDefault();
    const viewer = await loadViewer();
    if (wall) viewer.openWall({ ...source.dataset }, wall);
    else {
      const { items, index } = viewerItems(source);
      viewer.openViewer(items, index, { fullscreen: zoom.hasAttribute('data-fullscreen'), opener: zoom, zoomIn: zoom.hasAttribute('data-zoom') && zoom.classList.contains('tool-btn') });
    }
  });

  const preview = document.querySelector('[data-wall-preview]');
  if (preview) loadViewer().then((v) => v.renderPreview(preview, { ...document.querySelector('[data-exhibit]').dataset }));
});

// ---------- Virtual gallery page: walkthrough and 3D launch ----------
run(() => {
  const track = document.querySelector('[data-walk]');
  if (!track) return;
  const items = [...track.querySelectorAll('[data-walk-item]')];
  const num = document.querySelector('[data-walk-num]');
  let current = 0;

  const mark = (i) => {
    current = i;
    items.forEach((el, k) => el.classList.toggle('is-current', k === i));
    num.textContent = String(i + 1);
  };
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) if (entry.isIntersecting) mark(items.indexOf(entry.target));
  }, { root: track, rootMargin: '0px -45% 0px -45%' });
  items.forEach((el) => io.observe(el));
  mark(0);
  const go = (i) => {
    const k = Math.max(0, Math.min(items.length - 1, i));
    const el = items[k];
    mark(k);
    el.scrollIntoView({ behavior: motionOK() ? 'smooth' : 'auto', inline: 'center', block: 'nearest' });
  };
  document.querySelector('[data-walk-prev]').addEventListener('click', () => go(current - 1));
  document.querySelector('[data-walk-next]').addEventListener('click', () => go(current + 1));
  track.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(current + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(current - 1); }
  });

  // The 3D room needs WebGL. Slower devices still get the option, with the walkthrough as the default.
  const launch = document.querySelector('[data-gallery-launch]');
  const webgl = (() => {
    try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
  })();
  if (!launch || !webgl) return;
  const conn = navigator.connection || {};
  const light = conn.saveData || (navigator.deviceMemory && navigator.deviceMemory < 4) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency < 4) || !finePointer.matches;
  const button = launch.querySelector('[data-enter-3d]');
  if (light) {
    button.lastChild.textContent = ' Try the 3D gallery';
    launch.querySelector('[data-3d-note]').textContent = 'The walkthrough below is lighter on this device. The 3D room works best on a computer: drag to look, tap a painting to walk up to it.';
  }
  launch.hidden = false;
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const g = await import(`/js/gallery3d.js?v=${VERSION}`);
      await g.start(items.map((el) => ({ ...el.dataset })), { startIndex: current, opener: button, lowPower: light });
    } catch (err) {
      console.error(err);
      launch.querySelector('[data-3d-note]').textContent = 'The 3D gallery could not start on this device. The walkthrough below shows every painting.';
    } finally {
      button.disabled = false;
    }
  });
});

// ---------- Admin crop page: draw a box on the photo (mouse or finger); drag inside it to move it ----------
run(() => {
  const stage = document.querySelector('[data-crop]');
  if (!stage) return;
  const box = stage.querySelector('.crop-box');
  const form = document.querySelector('.crop-form');
  const save = form.querySelector('[data-crop-save]');
  let sel = null; // {x, y, w, h} as fractions of the photo
  let drag = null;

  const clamp = (v) => Math.min(1, Math.max(0, v));
  const point = (e) => {
    const r = stage.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
  };
  const draw = () => {
    box.hidden = !sel;
    save.disabled = !sel || sel.w < 0.02 || sel.h < 0.02;
    if (!sel) return;
    Object.assign(box.style, {
      left: `${sel.x * 100}%`, top: `${sel.y * 100}%`, width: `${sel.w * 100}%`, height: `${sel.h * 100}%`,
    });
    for (const k of ['x', 'y', 'w', 'h']) form.elements[k].value = sel[k].toFixed(5);
  };

  stage.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    stage.setPointerCapture(e.pointerId);
    const p = point(e);
    const inside = sel && p.x > sel.x && p.x < sel.x + sel.w && p.y > sel.y && p.y < sel.y + sel.h;
    drag = inside ? { mode: 'move', start: p, orig: { ...sel } } : { mode: 'draw', start: p };
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const p = point(e);
    if (drag.mode === 'draw') {
      sel = { x: Math.min(p.x, drag.start.x), y: Math.min(p.y, drag.start.y), w: Math.abs(p.x - drag.start.x), h: Math.abs(p.y - drag.start.y) };
    } else {
      const o = drag.orig;
      sel = { ...o, x: clamp(o.x + p.x - drag.start.x), y: clamp(o.y + p.y - drag.start.y) };
      sel.x = Math.min(sel.x, 1 - o.w);
      sel.y = Math.min(sel.y, 1 - o.h);
    }
    draw();
  });
  stage.addEventListener('pointerup', () => { drag = null; });
  form.querySelector('[data-crop-reset]').addEventListener('click', () => { sel = null; draw(); });
});

// ---------- Admin: ask before deleting ----------
document.querySelectorAll('form[data-confirm]').forEach((form) => {
  form.addEventListener('submit', (e) => {
    if (!window.confirm(form.dataset.confirm)) e.preventDefault();
  });
});
