// The 3D gallery: an ivory exhibition room with every painting hung at its real size.
// Loaded only when a visitor presses "Enter the 3D gallery". three.js is served by the site itself.
// Paintings use an unlit material with tone mapping off, so their colours are exactly the photo's.
import * as THREE from '/vendor/three/three.module.js';

const IN = 0.0254;          // metres per inch
const EYE = 1.6;            // eye height
const HANG = 1.5;           // centre of each painting above the floor
const ROOM_W = 6.4;
const ROOM_H = 3.8;
const SPACING = 3.4;        // between paintings on the same wall
const FRAME_IN = 1.25;
const MAT_IN = 2.5;
const UP = new THREE.Vector3(0, 1, 0);
const WOODS = {
  madhubani: { color: 0xa8743f, roughness: 0.55, metalness: 0 },
  gond: { color: 0x4a3020, roughness: 0.5, metalness: 0 },
  pichwai: { color: 0xc9a24e, roughness: 0.32, metalness: 0.6 },
  contemporary: { color: 0x24211e, roughness: 0.45, metalness: 0 },
};
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (d) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Light oak planks.
function floorTexture() {
  const t = canvasTexture(1024, 1024, (g, w, h) => {
    const tones = ['#d6bd98', '#cfb48c', '#dac3a1', '#ccb087', '#d3b993', '#c8ab83'];
    const rows = 8;
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      let x = -((r * 173) % 400);
      while (x < w) {
        const len = 300 + ((r * 97 + x) % 260);
        g.fillStyle = tones[(r * 3 + Math.abs(Math.round(x / 37))) % tones.length];
        g.fillRect(x, r * rh, len, rh);
        g.strokeStyle = 'rgba(110, 75, 40, .10)';
        g.lineWidth = 1;
        for (let k = 0; k < 6; k++) {
          const y = r * rh + 8 + k * (rh - 16) / 5 + Math.sin(x + k) * 2;
          g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + len * 0.3, y + 3, x + len * 0.6, y - 3, x + len, y); g.stroke();
        }
        g.fillStyle = 'rgba(80, 50, 20, .35)';
        g.fillRect(x, r * rh, 2, rh);
        x += len;
      }
      g.fillStyle = 'rgba(80, 50, 20, .3)';
      g.fillRect(0, r * rh, w, 2);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function radialTexture(inner, outer) {
  return canvasTexture(256, 256, (g, w, h) => {
    const grad = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    grad.addColorStop(0, inner);
    grad.addColorStop(1, outer);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  });
}

function wrapText(g, text, x, y, maxW, lineH, maxLines) {
  const words = String(text).split(/\s+/);
  let line = '';
  let lines = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (g.measureText(test).width > maxW && line) {
      g.fillText(lines === maxLines - 1 ? `${line}…` : line, x, y);
      if (++lines >= maxLines) return y;
      line = words[i];
      y += lineH;
    } else line = test;
  }
  g.fillText(line, x, y);
  return y;
}

function labelTexture(it, artist) {
  return canvasTexture(640, 400, (g, w, h) => {
    g.fillStyle = '#fffdf8'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2b2420';
    g.font = '600 54px "Cormorant Garamond", Georgia, serif';
    let y = wrapText(g, it.title, 40, 84, w - 80, 56, 2);
    g.font = '400 28px "DM Sans", system-ui, sans-serif';
    g.fillStyle = '#6f645b';
    y += 56; g.fillText(`${artist} · ${it.style}`, 40, y);
    y += 42; g.fillText(`${it.win} × ${it.hin} in`, 40, y);
    g.fillStyle = it.status === 'sold' ? '#6f645b' : '#b0502d';
    g.font = '600 30px "DM Sans", system-ui, sans-serif';
    y += 50; g.fillText(it.price, 40, y);
  });
}

function titleTexture(name, line) {
  return canvasTexture(1600, 500, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.textAlign = 'center';
    g.fillStyle = '#2b2420';
    g.font = '600 150px "Cormorant Garamond", Georgia, serif';
    g.fillText(name.split('').join(String.fromCharCode(8202)), w / 2, 220);
    g.fillStyle = '#b0502d';
    g.font = 'italic 500 70px "Cormorant Garamond", Georgia, serif';
    g.fillText(line, w / 2, 360);
  });
}

function buildUI(count) {
  const root = document.createElement('div');
  root.className = 'g3d';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', '3D gallery');
  root.innerHTML = `
    <canvas tabindex="0" aria-label="Virtual gallery room. Use the left and right arrow keys to move between paintings."></canvas>
    <div class="g3d-top">
      <span class="g3d-brand">${esc(document.querySelector('.brand-name')?.textContent || '')} · Gallery</span>
      <span>
        <button type="button" class="tool-btn" data-g-overview>Overview</button>
        <button type="button" class="tool-btn" data-g-exit>${icon('M6 6l12 12M18 6L6 18')} Leave the gallery</button>
      </span>
    </div>
    <p class="g3d-help" data-g-help>Drag to look around · ← → to walk between paintings · click a painting to walk up to it</p>
    <div class="g3d-panel" data-g-panel aria-live="polite"></div>
    <div class="g3d-nav">
      <button type="button" class="round-btn" data-g-prev aria-label="Previous painting">${icon('M15 5l-7 7l7 7')}</button>
      <span class="g3d-count" data-g-count>– / ${count}</span>
      <button type="button" class="round-btn" data-g-next aria-label="Next painting">${icon('M9 5l7 7l-7 7')}</button>
    </div>
    <div class="g3d-loading" data-g-loading><svg class="icon" aria-hidden="true"><use href="/img/motifs.svg#lotus"></use></svg><p>Hanging the paintings…</p></div>`;
  document.body.append(root);
  return root;
}

export async function start(raw, { startIndex = 0, opener = null, lowPower = false } = {}) {
  const items = raw.map((d) => ({
    title: d.artTitle, href: d.artHref, style: d.artStyle, win: Number(d.artWin), hin: Number(d.artHin),
    price: d.artPrice, status: d.artStatus, src: d.artSrc, sm: d.artSm, pw: Number(d.artPw), ph: Number(d.artPh),
  }));
  if (!items.length) return;
  const artist = (document.querySelector('.wall-label-meta')?.textContent || '').split('·')[0].trim();
  const siteName = document.querySelector('.brand-name')?.textContent.trim() || '';
  const tagline = document.querySelector('.footer-line')?.textContent.trim() || '';

  const ui = buildUI(items.length);
  const canvas = ui.querySelector('canvas');
  const panel = ui.querySelector('[data-g-panel]');
  const count = ui.querySelector('[data-g-count]');
  const help = ui.querySelector('[data-g-help]');
  const outside = [...document.body.children].filter((el) => el !== ui && !el.matches('script'));
  outside.forEach((el) => { el.inert = true; });
  document.documentElement.classList.add('is-locked');

  // ---------- Renderer, scene, camera ----------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowPower, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf3eee5);
  scene.fog = new THREE.Fog(0xf3eee5, 14, 40);
  const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.05, 80);
  const disposables = [];
  const keep = (x) => { disposables.push(x); return x; };

  // ---------- Room ----------
  const n = items.length;
  const perSide = Math.ceil(n / 2);
  const roomLen = 2.8 + perSide * SPACING + 1.8;
  const zMid = (2 - roomLen) / 2;
  scene.add(new THREE.HemisphereLight(0xfffaf1, 0xd6c4a4, 2.4));
  const sun = new THREE.DirectionalLight(0xfff1dc, 1.4);
  sun.position.set(1.5, 6, 2);
  scene.add(sun);
  scene.add(new THREE.AmbientLight(0xffffff, 0.35));

  const wallMat = keep(new THREE.MeshStandardMaterial({ color: 0xf2ece1, roughness: 0.95 }));
  const floorTex = keep(floorTexture());
  floorTex.repeat.set(ROOM_W / 2.2, roomLen / 2.2);
  floorTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const floorMat = keep(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.55 }));
  const ceilMat = keep(new THREE.MeshStandardMaterial({ color: 0xfaf7f1, roughness: 1 }));
  const skirtMat = keep(new THREE.MeshStandardMaterial({ color: 0xfbf8f2, roughness: 0.7 }));
  const plane = (w, h, mat, pos, rotX = 0, rotY = 0) => {
    const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), mat);
    m.position.copy(pos);
    m.rotation.set(rotX, rotY, 0);
    scene.add(m);
    return m;
  };
  plane(ROOM_W, roomLen, floorMat, new THREE.Vector3(0, 0, zMid), -Math.PI / 2);
  plane(ROOM_W, roomLen, ceilMat, new THREE.Vector3(0, ROOM_H, zMid), Math.PI / 2);
  plane(roomLen, ROOM_H, wallMat, new THREE.Vector3(-ROOM_W / 2, ROOM_H / 2, zMid), 0, Math.PI / 2);
  plane(roomLen, ROOM_H, wallMat, new THREE.Vector3(ROOM_W / 2, ROOM_H / 2, zMid), 0, -Math.PI / 2);
  plane(ROOM_W, ROOM_H, wallMat, new THREE.Vector3(0, ROOM_H / 2, -roomLen + 2), 0, 0);
  plane(ROOM_W, ROOM_H, wallMat, new THREE.Vector3(0, ROOM_H / 2, 2), 0, Math.PI);
  const skirtGeo = keep(new THREE.BoxGeometry(0.02, 0.12, roomLen));
  for (const side of [-1, 1]) {
    const s = new THREE.Mesh(skirtGeo, skirtMat);
    s.position.set(side * (ROOM_W / 2 - 0.01), 0.06, zMid);
    scene.add(s);
  }
  // Skylights along the ceiling.
  const skyMat = keep(new THREE.MeshBasicMaterial({ color: 0xfffcf4 }));
  const skyGeo = keep(new THREE.PlaneGeometry(1.4, 2.2));
  for (let z = 0; z > -roomLen + 2.5; z -= 3.4) {
    const s = new THREE.Mesh(skyGeo, skyMat);
    s.position.set(0, ROOM_H - 0.01, z - 1);
    s.rotation.x = Math.PI / 2;
    scene.add(s);
  }

  // Studio name on the far wall.
  if (document.fonts) await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
  const titleTex = keep(titleTexture(siteName, tagline));
  const title = new THREE.Mesh(keep(new THREE.PlaneGeometry(3.2, 1)), keep(new THREE.MeshBasicMaterial({ map: titleTex, transparent: true, toneMapped: false })));
  title.position.set(0, 2.05, -roomLen + 2.01);
  scene.add(title);

  // ---------- Paintings ----------
  const poolTex = keep(radialTexture('rgba(255, 246, 222, .85)', 'rgba(255, 246, 222, 0)'));
  const poolMat = keep(new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, toneMapped: false }));
  const shadowTex = keep(radialTexture('rgba(60, 38, 18, .38)', 'rgba(60, 38, 18, 0)'));
  const shadowMat = keep(new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  const matMat = keep(new THREE.MeshBasicMaterial({ color: 0xf7f3ea, toneMapped: false }));
  const woodMats = {};
  const woodFor = (style) => {
    const key = WOODS[String(style).toLowerCase()] ? String(style).toLowerCase() : 'madhubani';
    woodMats[key] ||= keep(new THREE.MeshStandardMaterial(WOODS[key]));
    return woodMats[key];
  };
  const loader = new THREE.TextureLoader();
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const pickables = [];

  const hung = await Promise.all(items.map(async (it, i) => {
    const side = i % 2 === 0 ? -1 : 1;
    const k = Math.floor(i / 2);
    const z = -(2.8 + k * SPACING + (side > 0 ? SPACING / 2 : 0));
    const pos = new THREE.Vector3(side * (ROOM_W / 2), HANG, z);
    const normal = new THREE.Vector3(-side, 0, 0);

    let tex;
    try { tex = await loader.loadAsync(it.sm || it.src); } catch { tex = null; }
    if (tex) { tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = anisotropy; keep(tex); }
    const aw = it.win * IN;
    const ah = aw * (it.pw && it.ph ? it.ph / it.pw : it.hin / it.win);
    const fw = FRAME_IN * IN;
    const mat = MAT_IN * IN;
    const depth = 1.6 * IN;
    const ow = aw + 2 * (mat + fw);
    const oh = ah + 2 * (mat + fw);
    const g = new THREE.Group();

    const pool = new THREE.Mesh(keep(new THREE.PlaneGeometry(ow * 2.2 + 0.8, oh * 2.2 + 1)), poolMat);
    pool.position.set(0, oh * 0.18, 0.002);
    g.add(pool);
    const shadow = new THREE.Mesh(keep(new THREE.PlaneGeometry(ow * 1.25, oh * 1.25)), shadowMat);
    shadow.position.set(0.025, -0.04, 0.004);
    g.add(shadow);
    const matBox = new THREE.Mesh(keep(new THREE.BoxGeometry(aw + 2 * mat, ah + 2 * mat, depth * 0.6)), matMat);
    matBox.position.z = depth * 0.3;
    g.add(matBox);
    const picMat = keep(new THREE.MeshBasicMaterial({ map: tex, color: tex ? 0xffffff : 0xe8e0d2, toneMapped: false }));
    const pic = new THREE.Mesh(keep(new THREE.PlaneGeometry(aw, ah)), picMat);
    pic.position.z = depth * 0.6 + 0.0015;
    pic.userData.index = i;
    g.add(pic);
    pickables.push(pic);
    const wood = woodFor(it.style);
    const bar = (w, h, x, y) => {
      const m = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, depth)), wood);
      m.position.set(x, y, depth / 2);
      m.userData.index = i;
      pickables.push(m);
      g.add(m);
    };
    bar(ow, fw, 0, (oh - fw) / 2);
    bar(ow, fw, 0, -(oh - fw) / 2);
    bar(fw, oh - 2 * fw, -(ow - fw) / 2, 0);
    bar(fw, oh - 2 * fw, (ow - fw) / 2, 0);

    const labelTex = keep(labelTexture(it, artist));
    const label = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.2, 0.125)), keep(new THREE.MeshBasicMaterial({ map: labelTex, toneMapped: false })));
    label.position.set(ow / 2 + 0.24, -Math.min(0.32, oh / 2 - 0.06), 0.006);
    label.userData.index = i;
    pickables.push(label);
    g.add(label);

    g.position.copy(pos);
    g.lookAt(pos.clone().add(normal));
    scene.add(g);
    return { it, pos, normal, ow, oh, picMat, full: false };
  }));

  // ---------- Camera moves ----------
  const cam = { pos: new THREE.Vector3(), target: new THREE.Vector3(), yaw: 0, pitch: 0 };
  let current = -1;
  let tween = null;
  let dirty = true;

  const viewFor = (i) => {
    if (i < 0) return { pos: new THREE.Vector3(0, EYE, 1.3), target: new THREE.Vector3(0, HANG + 0.1, -roomLen * 0.55) };
    const h = hung[i];
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const d1 = Math.max(h.oh * 2.3, 1.15) / 2 / t;
    const d2 = (h.ow * 1.9) / 2 / (t * camera.aspect);
    const d = Math.min(ROOM_W - 0.9, Math.max(1.15, d1, d2));
    const pos = h.pos.clone().addScaledVector(h.normal, d);
    pos.y = EYE;
    return { pos, target: h.pos.clone() };
  };
  const applyCamera = () => {
    camera.position.copy(cam.pos);
    const dir = cam.target.clone().sub(cam.pos).normalize();
    dir.applyAxisAngle(UP, cam.yaw);
    const right = new THREE.Vector3().crossVectors(dir, UP).normalize();
    dir.applyAxisAngle(right, cam.pitch);
    camera.lookAt(cam.pos.clone().add(dir));
  };
  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);

  function sharpen(i) {
    const h = hung[i];
    if (!h || h.full || !h.it.src || h.it.src === h.it.sm) return;
    h.full = true;
    loader.loadAsync(h.it.src).then((tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = anisotropy;
      keep(tex);
      h.picMat.map = tex;
      h.picMat.needsUpdate = true;
      dirty = true;
    }).catch(() => {});
  }

  function showPanel(i) {
    panel.classList.add('is-changing');
    setTimeout(() => {
      if (i < 0) {
        panel.innerHTML = `<p class="eyebrow">The exhibition</p><h2>${n} original ${n === 1 ? 'painting' : 'paintings'}</h2>
          <p>Each one hung at its real size, in a frame chosen for display.</p>
          <div class="g3d-links"><button type="button" class="btn" data-g-begin>Begin the walk ${icon('M4 12h15M13 6l6 6l-6 6')}</button></div>`;
        panel.querySelector('[data-g-begin]').addEventListener('click', () => go(0));
      } else {
        const it = items[i];
        panel.innerHTML = `<p class="eyebrow">${esc(it.style)} · Original</p><h2>${esc(it.title)}</h2>
          <p>${esc(it.win)} × ${esc(it.hin)} in, unframed</p>
          <p class="price-tag">${esc(it.price)}</p>
          <div class="g3d-links"><a class="text-btn" href="${esc(it.href)}">View details</a>${it.status !== 'sold' ? `<a class="text-btn" href="${esc(it.href)}#enquire">Enquire</a>` : ''}</div>`;
      }
      count.textContent = i < 0 ? `– / ${n}` : `${i + 1} / ${n}`;
      panel.classList.remove('is-changing');
    }, reduced() ? 0 : 250);
  }

  function go(i) {
    current = i < -1 ? n - 1 : i >= n ? 0 : i;
    const to = viewFor(current);
    tween = { from: { pos: cam.pos.clone(), target: cam.target.clone(), yaw: cam.yaw, pitch: cam.pitch }, to, t0: performance.now(), dur: reduced() ? 1 : 1700 };
    showPanel(current);
    if (current >= 0) { sharpen(current); sharpen(current + 1); }
  }

  // ---------- Input ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const pick = (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(pickables, false)[0];
    return hit ? hit.object.userData.index : null;
  };
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, yaw: cam.yaw, pitch: cam.pitch, moved: false };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (drag) {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 5) { drag.moved = true; canvas.classList.add('is-dragging'); help.classList.add('is-hidden'); }
      if (drag.moved && !tween) {
        cam.yaw = THREE.MathUtils.clamp(drag.yaw + dx * 0.0035, -1.3, 1.3);
        cam.pitch = THREE.MathUtils.clamp(drag.pitch - dy * 0.0028, -0.45, 0.45);
        dirty = true;
      }
    } else if (e.pointerType === 'mouse') {
      canvas.classList.toggle('is-pointing', pick(e) !== null);
    }
  });
  const release = (e) => {
    if (drag && !drag.moved && e.type === 'pointerup') {
      const i = pick(e);
      if (i !== null && i !== current) go(i);
    }
    drag = null;
    canvas.classList.remove('is-dragging');
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); go(current + 1); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); go(current <= 0 ? n - 1 : current - 1); }
    else if (e.key === 'Home') { e.preventDefault(); go(-1); }
  };
  ui.addEventListener('keydown', onKey);
  ui.querySelector('[data-g-next]').addEventListener('click', () => go(current + 1));
  ui.querySelector('[data-g-prev]').addEventListener('click', () => go(current <= 0 ? n - 1 : current - 1));
  ui.querySelector('[data-g-overview]').addEventListener('click', () => go(-1));
  ui.querySelector('[data-g-exit]').addEventListener('click', () => close());

  const onResize = () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    dirty = true;
  };
  window.addEventListener('resize', onResize);

  // ---------- Loop: render only when something changed ----------
  renderer.setAnimationLoop((now) => {
    if (tween) {
      const k = Math.min(1, (now - tween.t0) / tween.dur);
      const e = ease(k);
      cam.pos.lerpVectors(tween.from.pos, tween.to.pos, e);
      cam.target.lerpVectors(tween.from.target, tween.to.target, e);
      cam.yaw = tween.from.yaw * (1 - e);
      cam.pitch = tween.from.pitch * (1 - e);
      if (k >= 1) tween = null;
      dirty = true;
    }
    if (!dirty) return;
    applyCamera();
    renderer.render(scene, camera);
    dirty = false;
  });

  const first = viewFor(-1);
  cam.pos.copy(first.pos);
  cam.target.copy(first.target);
  showPanel(-1);
  dirty = true;
  requestAnimationFrame(() => {
    ui.querySelector('[data-g-loading]').classList.add('is-done');
    canvas.focus();
    if (startIndex > 0) setTimeout(() => go(startIndex), 500);
  });
  setTimeout(() => help.classList.add('is-hidden'), 7000);

  function close() {
    renderer.setAnimationLoop(null);
    window.removeEventListener('resize', onResize);
    for (const d of disposables) d.dispose?.();
    renderer.dispose();
    renderer.forceContextLoss();
    ui.remove();
    outside.forEach((el) => { el.inert = false; });
    document.documentElement.classList.remove('is-locked');
    if (opener && opener.isConnected) opener.focus();
  }
  return { close };
}
