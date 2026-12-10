// 村子三维模型 · 小程序版（threejs-miniprogram / three r108 适配）
// 由网页版 village3d_v10 移植：场景逻辑一致，DOM 面板改为小程序组件，
// OrbitControls 改为自研触摸控制，InstancedMesh 树木改为合并几何。
const { createScopedThreejs } = require('../../libs/three.js');
const DATA = require('../../assets/data.js');
const NAVI = require('../../assets/navi.js');
const ROUTES = require('../../assets/routes.js');
let THREE = null;
const WM = DATA.bbox_m[0], DM = DATA.bbox_m[1], G = DATA.grid, H0 = DATA.hmin;
const TEX_PATH = '/pkg3d/assets/texture.jpg';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
let seed = 7;
function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
function makeTex(draw, w, h) {
  let cv = null;
  try { cv = wx.createOffscreenCanvas({ type: '2d', width: w || 256, height: h || 256 }); } catch (e) { cv = null; }
  if (!cv || !cv.getContext) return null;
  draw(cv.getContext('2d'));
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.encoding = THREE.sRGBEncoding;
  return t;
}
function floors(h) { return Math.max(1, Math.round(h / 3.3)); }
function segLen(a, b) { return Math.hypot(b[0] - a[0], b[1] - a[1]); }
function fmtLen(n) { return n >= 1000 ? (n / 1000).toFixed(2) + ' 公里' : n.toFixed(1) + ' 米'; }

Page({
  data: {
    loading: true,
    loadMsg: '正在加载村庄…',
    layers: { b: true, w: true, t: true, n: false },
    hhNames: ['选择一户，飞过去看…'],
    hhIdx: 0,
    exagg: 3,
    tourOn: false,
    measureMode: '',
    measureText: '',
    showInfo: false,
    icTitle: '',
    icLines: [],
    showShop: false,
    shopTitle: '',
    shopLines: [],
    cardHouse: '',
    icHouse: '',
    showGuide: false,
    guideText: '',
    guideHouse: ''
  },

  onLoad(options) {
    this.pendingGuide = options && options.guide ? decodeURIComponent(options.guide) : '';
  },
  onReady() { this.initGL(); },
  onShow() { if (this.S && this.S.scene) this.refreshBubbles(); },
  onUnload() {
    this.destroyed = true;
    if (this.canvas && this.raf) { try { this.canvas.cancelAnimationFrame(this.raf); } catch (e) {} }
    if (this.S && this.S.renderer) { try { this.S.renderer.dispose(); } catch (e) {} }
  },
  onResize() {
    if (!this.S || !this.S.renderer) return;
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    this.viewW = info.windowWidth; this.viewH = info.windowHeight;
    this.S.camera.aspect = this.viewW / this.viewH;
    this.S.camera.updateProjectionMatrix();
    this.S.renderer.setSize(this.viewW, this.viewH);
  },

  initGL() {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    this.viewW = info.windowWidth; this.viewH = info.windowHeight;
    this.dpr = Math.min(info.pixelRatio || 2, 2);
    wx.createSelectorQuery().select('#webgl').node().exec((res) => {
      if (this.destroyed) return;
      if (!res || !res[0] || !res[0].node) { this.setData({ loadMsg: '未找到 WebGL 画布，请用较新的微信版本' }); return; }
      const canvas = res[0].node;
      this.canvas = canvas;
      try { THREE = createScopedThreejs(canvas); }
      catch (e) { this.setData({ loadMsg: 'Three 初始化失败：' + e.message }); return; }
      try { this.buildScene(canvas); }
      catch (e) { this.setData({ loadMsg: '场景构建失败：' + e.message }); return; }
      this.startLoop();
    });
  },

  groundH(x, z) {
    const fx = THREE.Math.clamp(x / WM, 0, 1) * (G - 1), fz = THREE.Math.clamp(z / DM, 0, 1) * (G - 1);
    const i = Math.floor(fx), j = Math.floor(fz), dx = fx - i, dz = fz - j;
    const i1 = Math.min(i + 1, G - 1), j1 = Math.min(j + 1, G - 1);
    const a = DATA.heights[j][i], b = DATA.heights[j][i1], c = DATA.heights[j1][i], d = DATA.heights[j1][i1];
    return (a * (1 - dx) * (1 - dz) + b * dx * (1 - dz) + c * (1 - dx) * dz + d * dx * dz) - H0;
  },

  buildScene(canvas) {
    const S = this.S = { K: 3 };
    const scene = S.scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);
    scene.fog = new THREE.Fog(0x000000, 1800, 4200);
    const camera = S.camera = new THREE.PerspectiveCamera(50, this.viewW / this.viewH, 1, 8000);
    const renderer = S.renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
    renderer.setPixelRatio(this.dpr);
    renderer.setSize(this.viewW, this.viewH);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;

    scene.add(new THREE.HemisphereLight(0xcfe5ff, 0x54503a, 0.95));
    const sun = new THREE.DirectionalLight(0xfff2dd, 1.6);
    sun.position.set(-600, 900, -350);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -800; sun.shadow.camera.right = 800;
    sun.shadow.camera.top = 800; sun.shadow.camera.bottom = -800;
    sun.shadow.camera.far = 3000; sun.shadow.bias = -0.0006;
    sun.target.position.set(WM / 2, 0, DM / 2);
    scene.add(sun); scene.add(sun.target);

    // controls state (spherical orbit)
    this.ctl = {
      target: new THREE.Vector3(WM / 2, 0, DM / 2),
      radius: 772, theta: 0, phi: 0.635,
      touches: {}, moved: 0, startT: 0, pinch: 0, wasPinch: false, touching: false
    };
    this.updateCam();

    // terrain
    const tGeo = S.tGeo = new THREE.BufferGeometry();
    {
      const pos = [], uv = [], idx = [];
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { pos.push(WM * i / (G - 1), 0, DM * j / (G - 1)); uv.push(i / (G - 1), 1 - j / (G - 1)); }
      for (let j = 0; j < G - 1; j++) for (let i = 0; i < G - 1; i++) { const a = j * G + i, b = a + 1, c = a + G, d = c + 1; idx.push(a, c, b, b, c, d); }
      tGeo.addAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      tGeo.addAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      tGeo.setIndex(idx);
    }
    const terrainMat = new THREE.MeshStandardMaterial({ color: 0x8a9663, roughness: 1, metalness: 0 });
    const terrain = S.terrain = new THREE.Mesh(tGeo, terrainMat);
    terrain.receiveShadow = true;
    scene.add(terrain);
    const img = canvas.createImage();
    img.onload = () => {
      const t = new THREE.Texture(img);
      t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
      terrainMat.map = t; terrainMat.color.setHex(0xffffff); terrainMat.needsUpdate = true;
    };
    img.onerror = () => {};
    img.src = TEX_PATH;

    S.gB = new THREE.Group(); S.gW = new THREE.Group(); S.gT = new THREE.Group();
    S.gN = new THREE.Group(); S.gN.visible = false;
    S.gSel = new THREE.Group(); S.gM = new THREE.Group();
    this.buildBuildings();
    this.buildWater();
    this.buildTrees();
    this.buildLabels();
    scene.add(S.gB); scene.add(S.gW); scene.add(S.gT); scene.add(S.gN); scene.add(S.gSel); scene.add(S.gM);

    // household index
    const hhMap = S.hhMap = {};
    DATA.buildings.forEach((b, i) => { if (b.hh) { (hhMap[b.hh] = hhMap[b.hh] || []).push(i); } });
    const labelPos = S.labelPos = {};
    (DATA.labels || []).forEach((L) => { labelPos[L.n] = L; });
    this.hhList = Object.keys(hhMap).sort();
    this.setData({ hhNames: ['选择一户，飞过去看…'].concat(this.hhList.map((n) => n + '（' + hhMap[n].length + ' 栋）')) });

    this.mPts = []; this.mDone = false; this.measureMode = '';
    this.applyExagg(3);
  },

  // ---------- buildings ----------
  buildBuildings() {
    const S = this.S;
    const safeTex = (fn, w, h) => { try { return makeTex(fn, w, h); } catch (e) { return null; } };
    seed = 7;
    const facadeTex = safeTex((ctx) => {
      ctx.fillStyle = '#f4f1ea'; ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 900; i++) { ctx.fillStyle = 'rgba(0,0,0,' + (rnd() * 0.035) + ')'; ctx.fillRect(rnd() * 256, rnd() * 256, 2, 2); }
      const grime = ctx.createLinearGradient(0, 0, 0, 44); grime.addColorStop(0, 'rgba(74,62,45,0.20)'); grime.addColorStop(1, 'rgba(74,62,45,0)');
      ctx.fillStyle = grime; ctx.fillRect(0, 0, 256, 44);
      ctx.fillStyle = 'rgba(0,0,0,0.10)'; ctx.fillRect(0, 250, 256, 6);
      ctx.fillStyle = '#dcdcdc'; ctx.fillRect(72, 64, 112, 120);
      const gl = ctx.createLinearGradient(0, 72, 0, 176); gl.addColorStop(0, '#6d8aa5'); gl.addColorStop(0.5, '#3a5069'); gl.addColorStop(1, '#55748f');
      ctx.fillStyle = gl; ctx.fillRect(80, 72, 96, 104);
      ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.beginPath(); ctx.moveTo(88, 176); ctx.lineTo(128, 72); ctx.lineTo(152, 72); ctx.lineTo(112, 176); ctx.fill();
      ctx.fillStyle = '#d5d5d5'; ctx.fillRect(124, 72, 7, 104); ctx.fillRect(80, 118, 96, 6);
      ctx.fillStyle = 'rgba(0,0,0,0.20)'; ctx.fillRect(68, 186, 120, 6);
      ctx.fillStyle = 'rgba(0,0,0,0.05)'; ctx.fillRect(0, 0, 5, 256); ctx.fillRect(251, 0, 5, 256);
    });
    if (facadeTex) facadeTex.repeat.set(1 / 3.6, 1 / 3.3);
    const tileTexBase = safeTex((ctx) => {
      ctx.fillStyle = '#c9c9c9'; ctx.fillRect(0, 0, 256, 256);
      const rowH = 36;
      for (let y = 0, i = 0; y < 256; y += rowH, i++) {
        ctx.fillStyle = 'rgba(' + (i % 2 ? 255 : 0) + ',' + (i % 2 ? 255 : 0) + ',' + (i % 2 ? 255 : 0) + ',0.07)'; ctx.fillRect(0, y, 256, rowH);
        ctx.fillStyle = 'rgba(0,0,0,0.30)'; ctx.fillRect(0, y + rowH - 3, 256, 3);
        ctx.fillStyle = 'rgba(255,255,255,0.20)'; ctx.fillRect(0, y, 256, 2);
        for (let x = (i % 2) * 23; x < 256; x += 46) { ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(x, y, 2, rowH); }
      }
      for (let i = 0; i < 700; i++) { ctx.fillStyle = 'rgba(0,0,0,' + (rnd() * 0.04) + ')'; ctx.fillRect(rnd() * 256, rnd() * 256, 2, 2); }
    });
    let tileTexCap = null, tileTexRoof = null;
    if (tileTexBase) {
      tileTexCap = tileTexBase.clone(); tileTexCap.needsUpdate = true; tileTexCap.repeat.set(1 / 3.6, 1 / 3.6);
      tileTexRoof = tileTexBase.clone(); tileTexRoof.needsUpdate = true;
    }
    const concTex = safeTex((ctx) => {
      ctx.fillStyle = '#c7c2ba'; ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 1600; i++) { ctx.fillStyle = 'rgba(0,0,0,' + (rnd() * 0.05) + ')'; ctx.fillRect(rnd() * 256, rnd() * 256, 2, 2); }
      for (let i = 0; i < 7; i++) { ctx.fillStyle = 'rgba(0,0,0,0.05)'; ctx.beginPath(); ctx.ellipse(rnd() * 256, rnd() * 256, 22 + rnd() * 36, 14 + rnd() * 22, rnd() * 3, 0, 7); ctx.fill(); }
      ctx.fillStyle = 'rgba(0,0,0,0.14)'; ctx.fillRect(0, 127, 256, 2); ctx.fillRect(127, 0, 2, 256);
    });
    if (concTex) concTex.repeat.set(1 / 4, 1 / 4);
    S.texLib = { facadeTex: facadeTex, tileTexCap: tileTexCap, tileTexRoof: tileTexRoof, concTex: concTex };
    S.matCache = {};

    DATA.buildings.forEach((b, bi) => {
      const sh = new THREE.Shape();
      b.pts.forEach((p, i) => { const X = p[0], Y = -p[1]; if (i) sh.lineTo(X, Y); else sh.moveTo(X, Y); });
      const geo = new THREE.ExtrudeGeometry(sh, { depth: b.h, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      const mats = this.matsFor(b.c);
      const mesh = new THREE.Mesh(geo, b.gable ? [mats.capPlain, mats.wall] : [mats.cap, mats.wall]);
      mesh.castShadow = true; mesh.receiveShadow = true;
      const cx = b.pts.reduce((s2, p) => s2 + p[0], 0) / b.pts.length;
      const cz = b.pts.reduce((s2, p) => s2 + p[1], 0) / b.pts.length;
      mesh.userData.gy = this.groundH(cx, cz);
      mesh.userData.bIdx = bi;
      S.gB.add(mesh);
      if (b.gable) {
        const rm = this.gableRoofMesh(b.gable, mats.roof);
        rm.userData.gy = mesh.userData.gy; rm.userData.top = b.h; rm.userData.bIdx = bi;
        S.gB.add(rm);
      } else {
        const sh2 = new THREE.Shape();
        b.pts.forEach((p, i) => { const X = cx + (p[0] - cx) * 1.05, Y = -(cz + (p[1] - cz) * 1.05); if (i) sh2.lineTo(X, Y); else sh2.moveTo(X, Y); });
        const sg = new THREE.ExtrudeGeometry(sh2, { depth: 0.35, bevelEnabled: false });
        sg.rotateX(-Math.PI / 2);
        const slab = new THREE.Mesh(sg, mats.cap);
        slab.castShadow = true;
        slab.userData.gy = mesh.userData.gy; slab.userData.top = b.h - 0.05; slab.userData.bIdx = bi;
        S.gB.add(slab);
      }
    });
  },

  matsFor(c) {
    const S = this.S;
    if (!S.matCache[c]) {
      const lib = S.texLib || {};
      const r = parseInt(c.slice(1, 3), 16), g = parseInt(c.slice(3, 5), 16), b2 = parseInt(c.slice(5, 7), 16);
      const wallC = new THREE.Color((r * .38 + 240 * .62) / 255, (g * .38 + 238 * .62) / 255, (b2 * .38 + 232 * .62) / 255);
      const wall = lib.facadeTex
        ? new THREE.MeshStandardMaterial({ map: lib.facadeTex, color: wallC, roughness: .94 })
        : new THREE.MeshStandardMaterial({ color: wallC, roughness: .94 });
      const light = Math.max(r, g, b2) > 195 && (Math.max(r, g, b2) - Math.min(r, g, b2)) < 26;
      let cap;
      if (light) {
        cap = lib.concTex
          ? new THREE.MeshStandardMaterial({ map: lib.concTex, color: 0xbdb7ac, roughness: .97 })
          : new THREE.MeshStandardMaterial({ color: 0xbdb7ac, roughness: .97 });
      } else {
        cap = lib.tileTexCap
          ? new THREE.MeshStandardMaterial({ map: lib.tileTexCap, color: c, roughness: .92 })
          : new THREE.MeshStandardMaterial({ color: c, roughness: .92 });
      }
      const roofC = new THREE.Color(r * .9 / 255, g * .9 / 255, b2 * .9 / 255);
      const roof = lib.tileTexRoof
        ? new THREE.MeshStandardMaterial({ map: lib.tileTexRoof, color: roofC, roughness: .92, side: THREE.DoubleSide })
        : new THREE.MeshStandardMaterial({ color: roofC, roughness: .92, side: THREE.DoubleSide });
      const capPlain = new THREE.MeshStandardMaterial({ color: c, roughness: .92 });
      S.matCache[c] = { cap: cap, wall: wall, roof: roof, capPlain: capPlain };
    }
    return S.matCache[c];
  },

  gableRoofMesh(g, roofMat) {
    const rc = g.rect;
    const cx = rc.reduce((s2, p) => s2 + p[0], 0) / 4, cz = rc.reduce((s2, p) => s2 + p[1], 0) / 4;
    const P = rc.map((p) => [cx + (p[0] - cx) * 1.06, cz + (p[1] - cz) * 1.06]);
    const P0 = P[0], P1 = P[1], P2 = P[2], P3 = P[3];
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const rh = g.ridge;
    const cen = [(P0[0] + P2[0]) / 2, (P0[1] + P2[1]) / 2];
    const inset = (g.kind === 'hip') ? 0.45 : 0.0;
    const pull = (m) => [cen[0] + (m[0] - cen[0]) * (1 - inset), cen[1] + (m[1] - cen[1]) * (1 - inset)];
    let rA, rB, tris;
    if (dist(P0, P1) >= dist(P1, P2)) {
      rA = pull(mid(P1, P2)); rB = pull(mid(P3, P0));
      tris = [[P0, P1, rA], [P0, rA, rB], [P2, P3, rB], [P2, rB, rA], [P1, P2, rA], [P3, P0, rB]];
    } else {
      rA = pull(mid(P0, P1)); rB = pull(mid(P2, P3));
      tris = [[P1, P2, rB], [P1, rB, rA], [P3, P0, rA], [P3, rA, rB], [P0, P1, rA], [P2, P3, rB]];
    }
    const pos = [], uvs = [];
    for (const t of tris) {
      for (const v of t) {
        const isRidge = (v === rA || v === rB);
        pos.push(v[0], isRidge ? rh : 0, v[1]);
        uvs.push(v[0] / 3.6, v[1] / 3.6);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.addAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.addAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, roofMat);
    mesh.castShadow = true;
    return mesh;
  },

  // ---------- water ----------
  buildWater() {
    const S = this.S;
    const waterBase = S.waterBase = [];
    const idx = [];
    const CELL = DATA.watergrid.cell;
    for (const row of DATA.watergrid.rows) {
      const z = row[0];
      for (const run of row[1]) {
        const x0 = run[0], x1 = run[1];
        const seg = Math.max(1, Math.round((x1 - x0) / (CELL * 3)));
        const base = waterBase.length;
        for (let sIdx = 0; sIdx <= seg; sIdx++) {
          const x = x0 + (x1 - x0) * sIdx / seg;
          waterBase.push([x, z]); waterBase.push([x, z + CELL]);
        }
        for (let sIdx = 0; sIdx < seg; sIdx++) {
          const a = base + sIdx * 2, b = a + 1, c = a + 2, d = a + 3;
          idx.push(a, b, c, b, d, c);
        }
      }
    }
    const waterGeo = S.waterGeo = new THREE.BufferGeometry();
    const pos = new Float32Array(waterBase.length * 3);
    waterBase.forEach((pt, i) => { pos[i * 3] = pt[0]; pos[i * 3 + 1] = 0; pos[i * 3 + 2] = pt[1]; });
    waterGeo.addAttribute('position', new THREE.BufferAttribute(pos, 3));
    waterGeo.setIndex(idx);
    const wMat = new THREE.MeshPhongMaterial({ color: 0x2b6cb0, specular: 0xaad4ff, shininess: 70, transparent: true, opacity: .9, side: THREE.DoubleSide });
    const wmesh = new THREE.Mesh(waterGeo, wMat);
    wmesh.receiveShadow = true;
    S.gW.add(wmesh);
  },

  // ---------- trees (merged geometry; r108 has no InstancedMesh) ----------
  buildTrees() {
    const S = this.S;
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.26, 1.9, 5, 1, true);
    trunkGeo.translate(0, 0.95, 0);
    const canGeo = new THREE.IcosahedronGeometry(2.3, 0);
    canGeo.scale(1, 1.25, 1); canGeo.translate(0, 3.9, 0);
    const pos = [], nor = [], col = [], meta = [];
    const pushGeo = (geo, tx, tz, s, gy, color) => {
      const p = geo.getAttribute('position'), n = geo.getAttribute('normal'), ix = geo.getIndex();
      const cnt = ix ? ix.count : p.count;
      for (let k = 0; k < cnt; k++) {
        const vi = ix ? ix.getX(k) : k;
        pos.push(tx + p.getX(vi) * s, p.getY(vi) * s, tz + p.getZ(vi) * s);
        nor.push(n.getX(vi), n.getY(vi), n.getZ(vi));
        col.push(color.r, color.g, color.b);
        meta.push(gy, p.getY(vi) * s);
      }
    };
    const trunkCol = new THREE.Color(0.42, 0.29, 0.20);
    const canCol = new THREE.Color();
    DATA.trees.forEach((t, i) => {
      const s = 0.75 + ((i * 37) % 10) / 10 * 0.8;
      const gy = this.groundH(t[0], t[1]);
      pushGeo(trunkGeo, t[0], t[1], s, gy, trunkCol);
      canCol.setHSL(0.29 + ((i * 13) % 10) / 10 * 0.05, 0.5, 0.15 + ((i * 29) % 10) / 10 * 0.1);
      pushGeo(canGeo, t[0], t[1], s, gy, canCol);
    });
    const geo = new THREE.BufferGeometry();
    geo.addAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.addAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.addAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    S.treeGeo = geo;
    S.treeMeta = new Float32Array(meta);
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
    mesh.castShadow = true;
    S.gT.add(mesh);
    trunkGeo.dispose(); canGeo.dispose();
  },

  // ---------- household labels ----------
  makeLabel(text) {
    let cv = null;
    try { cv = wx.createOffscreenCanvas({ type: '2d', width: 256, height: 64 }); } catch (e) { cv = null; }
    if (!cv || !cv.getContext) return null;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = 'rgba(8,14,24,0.72)';
    rr(ctx, 28, 8, 200, 48, 12); ctx.fill();
    ctx.font = '600 32px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff'; ctx.fillText(text, 128, 34);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
    sp.scale.set(30, 7.5, 1);
    return sp;
  },

  buildLabels() {
    const S = this.S;
    S.labelSprites = [];
    (DATA.labels || []).forEach((L) => {
      const sp = this.makeLabel(L.n);
      if (!sp) return;
      sp.position.set(L.x, 0, L.z);
      sp.userData = { gy: this.groundH(L.x, L.z), bh: L.bh || 0 };
      S.gN.add(sp); S.labelSprites.push(sp);
    });
    this.buildBubbles();
  },

  // ---------- household bubbles （各家动态气泡 · 公公权重最高、气泡最大） ----------
  feedPosts() {
    let p = [];
    try { p = wx.getStorageSync('vc_posts') || []; } catch (e) { p = []; }
    if (!p.length) p = [
      { house: '公公', tag: '新到零食', text: '辣条、碎冰冰刚到货，放学来店里看看', time: '今天 12:30' },
      { house: '第17户', tag: '自家消息', text: '屋后橘子熟了，想吃的自己来摘，五块钱一兜', time: '今天 10:05' },
      { house: '第11户', tag: '帮带东西', text: '明早去县城办事，要带东西的今晚来家里说一声', time: '昨天 19:40' }
    ];
    return p;
  },

  makeBubble(text, big) {
    const W2 = big ? 512 : 384, H2 = 128;
    let cv = null;
    try { cv = wx.createOffscreenCanvas({ type: '2d', width: W2, height: H2 }); } catch (e) { cv = null; }
    if (!cv || !cv.getContext) return null;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = big ? '#e07b2f' : 'rgba(20,34,56,0.88)';
    rr(ctx, 12, 8, W2 - 24, 84, 22); ctx.fill();
    ctx.beginPath(); ctx.moveTo(W2 / 2 - 22, 90); ctx.lineTo(W2 / 2 + 22, 90); ctx.lineTo(W2 / 2, 118); ctx.closePath(); ctx.fill();
    ctx.font = (big ? '700 40px' : '600 34px') + ' sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff'; ctx.fillText(text, W2 / 2, 52, W2 - 72);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
    if (big) sp.scale.set(46, 11.5, 1); else sp.scale.set(31, 10.3, 1);
    return sp;
  },

  buildBubbles() {
    const S = this.S;
    S.bubbles = [];
    const posts = this.feedPosts();
    const latestByHouse = {};
    posts.forEach((p) => { if (p.house && !latestByHouse[p.house]) latestByHouse[p.house] = p; });
    const labelMap = {};
    (DATA.labels || []).forEach((L) => { labelMap[L.n] = L; });
    const houses = Object.keys(latestByHouse).filter((h) => labelMap[h]);
    houses.sort((a, b) => (b === '公公' ? 1 : 0) - (a === '公公' ? 1 : 0));
    houses.slice(0, 8).forEach((h, idx) => {
      const L = labelMap[h], p = latestByHouse[h], big = h === '公公';
      const txt = big ? ('上新 · ' + p.text) : (h + ' · ' + p.text);
      const lim = big ? 13 : 11;
      const short = txt.length > lim ? txt.slice(0, lim) + '…' : txt;
      const sp = this.makeBubble(short, big);
      if (!sp) return;
      const gy = this.groundH(L.x, L.z), bh = L.bh || 0;
      sp.position.set(L.x, gy * S.K + bh + (big ? 19 : 16), L.z);
      sp.userData = { house: h, gy: gy, bh: bh, big: big, phase: idx * 1.3, baseY: sp.position.y };
      S.scene.add(sp);
      S.bubbles.push(sp);
    });
    S.bubbleSig = houses.map((h) => h + ':' + latestByHouse[h].text).join('|');
  },

  refreshBubbles() {
    const S = this.S;
    if (!S || !S.scene) return;
    const posts = this.feedPosts();
    const latestByHouse = {};
    posts.forEach((p) => { if (p.house && !latestByHouse[p.house]) latestByHouse[p.house] = p; });
    const sig = Object.keys(latestByHouse).map((h) => h + ':' + latestByHouse[h].text).join('|');
    if (sig === S.bubbleSig && S.bubbles) return;
    (S.bubbles || []).forEach((sp) => {
      S.scene.remove(sp);
      if (sp.material.map) sp.material.map.dispose();
      sp.material.dispose();
    });
    this.buildBubbles();
  },

  showBubbleCard(house) {
    const posts = this.feedPosts().filter((p) => p.house === house).slice(0, 1);
    this.setData({
      showShop: true,
      cardHouse: house,
      shopTitle: house === '公公' ? '公公的小卖部' : (house + ' 家的动态'),
      shopLines: posts.map((p) => ({ t: p.text, tag: p.tag, time: p.time }))
    });
  },
  onCloseShop() { this.setData({ showShop: false }); },
  goFeed() { wx.switchTab({ url: '/pages/feed/feed' }); },

  // ---------- guide （三维指路 + 地图导航） ----------
  startGuide(house) {
    const S = this.S;
    if (!S || !S.scene) return;
    const L = (DATA.labels || []).filter((l) => l.n === house)[0];
    if (!L) { wx.showToast({ title: '这户不在三维村范围内', icon: 'none' }); return; }
    if (this.measureMode) {
      this.measureMode = false; this.mPts = []; this.mDone = false;
      this.setData({ measureMode: false, measureText: '' });
      if (this.rebuildMeasure) this.rebuildMeasure();
    }
    this.setData({ showShop: false, showInfo: false });
    const plaza = (DATA.labels || []).filter((l) => l.n === '广场')[0];
    const start = plaza ? [plaza.x, plaza.z] : [199, 634];
    const EW = [[250, 580], [330, 576], [420, 573], [500, 576]];
    let pts;
    const pre = ROUTES[house];
    if (pre && pre.length > 1) {
      pts = pre.map((p) => [p[0], p[1]]);
    } else if (house === '广场') {
      pts = [start, [start[0] + 1, start[1] + 1]];
    } else {
      const cx = Math.max(250, Math.min(500, L.x));
      let rz = 576;
      for (let s = 0; s < EW.length - 1; s++) {
        if (cx >= EW[s][0] && cx <= EW[s + 1][0]) {
          rz = EW[s][1] + (EW[s + 1][1] - EW[s][1]) * (cx - EW[s][0]) / (EW[s + 1][0] - EW[s][0]);
          break;
        }
      }
      pts = [start, [183, 630], [183, 586]];
      EW.forEach((p) => { if (p[0] < cx) pts.push(p); });
      pts.push([cx, rz]);
      pts.push([L.x, L.z]);
    }
    const cum = [0];
    for (let s = 1; s < pts.length; s++) cum.push(cum[s - 1] + Math.hypot(pts[s][0] - pts[s - 1][0], pts[s][1] - pts[s - 1][1]));
    this.guide = { house: house, pts: pts, cum: cum, total: cum[cum.length - 1], onRoad: !!(pre && pre.length > 1) };
    this.buildGuideMesh();
    const mid = this.guidePointAt(this.guide.total / 2);
    this.flyTo(mid[0], mid[1], Math.max(170, Math.min(620, this.guide.total * 0.95)));
    this.setData({
      showGuide: true, guideHouse: house,
      guideText: '去' + house + '家 · 从广场' + (this.guide.onRoad ? '沿村路' : '沿大路') + '约 ' + Math.round(this.guide.total) + ' 米'
    });
  },

  guidePointAt(d) {
    const g = this.guide, pts = g.pts, cum = g.cum;
    let s = 0;
    while (s < cum.length - 2 && cum[s + 1] < d) s++;
    const segLen = (cum[s + 1] - cum[s]) || 1, u = Math.max(0, Math.min(1, (d - cum[s]) / segLen));
    return [pts[s][0] + (pts[s + 1][0] - pts[s][0]) * u, pts[s][1] + (pts[s + 1][1] - pts[s][1]) * u];
  },

  buildGuideMesh() {
    const S = this.S, g = this.guide;
    if (!g) return;
    this.clearGuideMeshes();
    const pts = g.pts, K = S.K;
    const samples = [];
    for (let s = 0; s < pts.length - 1; s++) {
      const x1 = pts[s][0], z1 = pts[s][1], x2 = pts[s + 1][0], z2 = pts[s + 1][1];
      const segLen = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.ceil(segLen / 4));
      for (let k = 0; k < n; k++) samples.push([x1 + (x2 - x1) * k / n, z1 + (z2 - z1) * k / n]);
    }
    samples.push(pts[pts.length - 1].slice());
    const verts = [], idx = [];
    samples.forEach((sm, i) => {
      const x = sm[0], z = sm[1];
      const p = samples[Math.max(0, i - 1)], q = samples[Math.min(samples.length - 1, i + 1)];
      let dx = q[0] - p[0], dz = q[1] - p[1];
      const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len;
      const ox = -dz * 1.25, oz = dx * 1.25;
      verts.push(x + ox, this.groundH(x + ox, z + oz) * K + 0.7, z + oz, x - ox, this.groundH(x - ox, z - oz) * K + 0.7, z - oz);
      if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    });
    const geo = new THREE.BufferGeometry();
    geo.setIndex(idx);
    geo.addAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.computeVertexNormals();
    this.guideMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff8c2e, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
    S.scene.add(this.guideMesh);
    this.guideDot = new THREE.Mesh(new THREE.SphereGeometry(2.1, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffb020 }));
    S.scene.add(this.guideDot);
    this.guideRing = new THREE.Mesh(new THREE.RingGeometry(4.2, 5.6, 28), new THREE.MeshBasicMaterial({ color: 0xffd92e, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
    this.guideRing.rotation.x = -Math.PI / 2;
    const t = pts[pts.length - 1];
    this.guideRing.position.set(t[0], this.groundH(t[0], t[1]) * K + 0.9, t[1]);
    S.scene.add(this.guideRing);
  },

  clearGuideMeshes() {
    const S = this.S;
    ['guideMesh', 'guideDot', 'guideRing'].forEach((k) => {
      const m = this[k];
      if (m) {
        if (S && S.scene) S.scene.remove(m);
        if (m.geometry) m.geometry.dispose();
        if (m.material) m.material.dispose();
        this[k] = null;
      }
    });
  },

  endGuide() {
    this.guide = null;
    this.clearGuideMeshes();
    this.setData({ showGuide: false, guideHouse: '', guideText: '' });
  },

  onGuideFromCard() { if (this.data.cardHouse) this.startGuide(this.data.cardHouse); },
  onGuideFromInfo() { if (this.data.icHouse) this.startGuide(this.data.icHouse); },

  openNavi() {
    const h = this.data.guideHouse || this.data.cardHouse || this.data.icHouse;
    const c = h && NAVI[h];
    if (!c) { wx.showToast({ title: '暂无这户的地图坐标', icon: 'none' }); return; }
    wx.openLocation({ latitude: c[0], longitude: c[1], name: h + '家', address: '村里', scale: 18 });
  },

  // ---------- exaggeration ----------
  applyExagg(k) {
    const S = this.S;
    if (!S || !S.tGeo) return;
    S.K = k;
    const posAttr = S.tGeo.getAttribute('position');
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      posAttr.setY(j * G + i, (DATA.heights[j][i] - H0) * k);
    }
    posAttr.needsUpdate = true; S.tGeo.computeVertexNormals();
    S.gB.children.forEach((m) => { m.position.y = m.userData.gy * k + (m.userData.top || 0); });
    if (S.waterGeo && S.waterBase) {
      const wp = S.waterGeo.getAttribute('position');
      for (let vi = 0; vi < S.waterBase.length; vi++) wp.setY(vi, this.groundH(S.waterBase[vi][0], S.waterBase[vi][1]) * k + 0.45);
      wp.needsUpdate = true; S.waterGeo.computeVertexNormals();
    }
    if (S.treeGeo && S.treeMeta) {
      const tp = S.treeGeo.getAttribute('position'), meta = S.treeMeta;
      for (let vi = 0; vi < tp.count; vi++) tp.setY(vi, meta[vi * 2] * k + meta[vi * 2 + 1]);
      tp.needsUpdate = true;
    }
    (S.labelSprites || []).forEach((sp) => { sp.position.y = sp.userData.gy * k + sp.userData.bh + 8; });
    (S.bubbles || []).forEach((sp) => {
      sp.position.y = sp.userData.gy * k + sp.userData.bh + (sp.userData.big ? 19 : 16);
      sp.userData.baseY = sp.position.y;
    });
    if (this.guide) this.buildGuideMesh();
    if (this.mPts) this.rebuildMeasure();
  },

  // ---------- camera controls ----------
  updateCam() {
    const S = this.S, c = this.ctl;
    if (!S || !S.camera || !c) return;
    const sp = Math.sin(c.phi);
    S.camera.position.set(
      c.target.x + c.radius * sp * Math.sin(c.theta),
      c.target.y + c.radius * Math.cos(c.phi),
      c.target.z + c.radius * sp * Math.cos(c.theta));
    S.camera.lookAt(c.target);
  },

  touchDist(ts) {
    if (!ts || ts.length < 2) return 0;
    return Math.hypot(ts[0].x - ts[1].x, ts[0].y - ts[1].y);
  },

  touchCenter(ts) {
    return { x: (ts[0].x + ts[1].x) / 2, y: (ts[0].y + ts[1].y) / 2 };
  },

  panBy(dx, dy) {
    const c = this.ctl, cam = this.S.camera;
    const fwd = new THREE.Vector3();
    cam.getWorldDirection(fwd); fwd.y = 0;
    if (fwd.lengthSq() < 1e-6) return;
    fwd.normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const s = c.radius * 0.0016;
    c.target.addScaledVector(right, -dx * s);
    c.target.addScaledVector(fwd, dy * s);
    c.target.x = THREE.Math.clamp(c.target.x, -80, WM + 80);
    c.target.z = THREE.Math.clamp(c.target.z, -80, DM + 80);
  },

  onTouchStart(e) {
    if (!this.S || !this.ctl) return;
    this.fly = null;
    const c = this.ctl;
    c.touching = true;
    if (e.touches.length === 1 && Object.keys(c.touches).length === 0) {
      c.moved = 0; c.startT = Date.now(); c.wasPinch = false;
    }
    for (const t of e.touches) c.touches[t.identifier] = { x: t.x, y: t.y };
    if (e.touches.length >= 2) {
      c.wasPinch = true;
      c.pinch = this.touchDist(e.touches);
      this.ctl.lastCenter = this.touchCenter(e.touches);
    }
  },

  onTouchMove(e) {
    if (!this.S || !this.ctl) return;
    const c = this.ctl, ts = e.touches;
    if (ts.length === 1) {
      const t = ts[0], p = c.touches[t.identifier];
      if (p) {
        const dx = t.x - p.x, dy = t.y - p.y;
        c.moved += Math.abs(dx) + Math.abs(dy);
        c.theta -= dx * 0.0055;
        c.phi = THREE.Math.clamp(c.phi - dy * 0.0055, 0.1, 1.52);
        p.x = t.x; p.y = t.y;
      }
      this.ctl.lastCenter = null;
    } else if (ts.length >= 2) {
      c.wasPinch = true;
      const d = this.touchDist(ts);
      if (c.pinch > 0 && d > 0) c.radius = THREE.Math.clamp(c.radius * c.pinch / d, 45, 3000);
      c.pinch = d;
      const cen = this.touchCenter(ts), pc = this.ctl.lastCenter;
      if (pc) this.panBy(cen.x - pc.x, cen.y - pc.y);
      this.ctl.lastCenter = cen;
      for (const t of ts) c.touches[t.identifier] = { x: t.x, y: t.y };
    }
  },

  onTouchEnd(e) {
    if (!this.S || !this.ctl) return;
    const c = this.ctl;
    for (const t of (e.changedTouches || [])) delete c.touches[t.identifier];
    if (Object.keys(c.touches).length > 0) return;
    c.touching = false; c.pinch = 0; this.ctl.lastCenter = null;
    const ct = (e.changedTouches || [])[0];
    if (ct && !c.wasPinch && (Date.now() - c.startT) < 350 && c.moved < 12) {
      this.handleTap(ct.x, ct.y);
    }
  },

  // ---------- picking / selection ----------
  handleTap(x, y) {
    const S = this.S;
    if (!S || !S.camera) return;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / this.viewW) * 2 - 1, -(y / this.viewH) * 2 + 1), S.camera);
    if (this.measureMode) {
      const hits = ray.intersectObjects([S.terrain, S.gB], true);
      if (hits.length) {
        const p = hits[0].point;
        if (this.mDone) { this.mPts = []; this.mDone = false; }
        const last = this.mPts[this.mPts.length - 1];
        if (!last || Math.hypot(p.x - last[0], p.z - last[1]) > 0.8) {
          this.mPts.push([p.x, p.z]);
          this.rebuildMeasure();
        }
      }
      return;
    }
    if (S.bubbles && S.bubbles.length) {
      const bh = ray.intersectObjects(S.bubbles, false);
      if (bh.length) { this.showBubbleCard(bh[0].object.userData.house); return; }
    }
    const hits = ray.intersectObjects(S.gB.children, false);
    if (hits.length && hits[0].object.userData.bIdx !== undefined) this.showBuilding(hits[0].object.userData.bIdx);
    else this.clearSelection();
  },

  clearSelGroup() {
    const g = this.S.gSel;
    while (g.children.length) {
      const ch = g.children[0];
      g.remove(ch);
      if (ch.geometry) ch.geometry.dispose();
      if (ch.material) ch.material.dispose();
    }
  },

  clearSelection() {
    if (this.S && this.S.gSel) this.clearSelGroup();
    if (this.data.showInfo) this.setData({ showInfo: false });
  },

  highlight(idxs) {
    this.clearSelGroup();
    const S = this.S;
    S.gB.children.forEach((m) => {
      if (m.userData.bIdx !== undefined && idxs.indexOf(m.userData.bIdx) >= 0 && !m.userData.top) {
        S.gSel.add(new THREE.BoxHelper(m, 0xffd92e));
      }
    });
  },

  showBuilding(i) {
    const b = DATA.buildings[i], S = this.S;
    this.highlight(b.hh ? S.hhMap[b.hh] : [i]);
    const lines = [
      { t: '本栋占地 ' + b.a + ' m² · 约 ' + floors(b.h) + ' 层（' + b.h + ' m）' },
      { t: '屋顶 ' + b.c, sw: b.c }
    ];
    const patch = { showInfo: true, icTitle: b.hh ? b.hh : '未归户建筑', icLines: lines, icHouse: b.hh || '' };
    if (b.hh) {
      const idxs = S.hhMap[b.hh];
      const tot = idxs.reduce((s2, j) => s2 + DATA.buildings[j].a, 0);
      lines.push({ t: '本户共 ' + idxs.length + ' 栋 · 总占地 ' + tot + ' m²' });
      patch.hhIdx = this.hhList.indexOf(b.hh) + 1;
    }
    this.setData(patch);
  },

  showHousehold(n) {
    const S = this.S, idxs = S.hhMap[n];
    if (!idxs) return;
    this.highlight(idxs);
    const tot = idxs.reduce((s2, j) => s2 + DATA.buildings[j].a, 0);
    const mx = Math.max.apply(null, idxs.map((j) => DATA.buildings[j].h));
    this.setData({
      showInfo: true, icTitle: n,
      icLines: [
        { t: '共 ' + idxs.length + ' 栋 · 总占地 ' + tot + ' m²' },
        { t: '最高约 ' + floors(mx) + ' 层（' + mx + ' m）' }
      ]
    });
  },

  flyTo(x, z) {
    const S = this.S;
    const gy = this.groundH(x, z) * S.K;
    this.fly = {
      t: 0, dur: 1.5,
      fromPos: S.camera.position.clone(), toPos: new THREE.Vector3(x - 42, gy + 52, z + 62),
      fromTg: this.ctl.target.clone(), toTg: new THREE.Vector3(x, gy + 7, z)
    };
  },

  syncCtl() {
    const c = this.ctl, cam = this.S.camera;
    const off = cam.position.clone().sub(c.target);
    c.radius = THREE.Math.clamp(off.length() || 45, 45, 3000);
    c.phi = THREE.Math.clamp(Math.acos(THREE.Math.clamp(off.y / c.radius, -1, 1)), 0.1, 1.52);
    c.theta = Math.atan2(off.x, off.z);
  },

  // ---------- UI handlers ----------
  onLayers(e) {
    const S = this.S;
    if (!S) return;
    const vals = e.detail.value || [];
    const has = (v) => vals.indexOf(v) >= 0;
    S.gB.visible = has('b'); S.gW.visible = has('w'); S.gT.visible = has('t'); S.gN.visible = has('n');
    this.setData({ layers: { b: has('b'), w: has('w'), t: has('t'), n: has('n') } });
  },

  onPickHh(e) {
    const idx = parseInt(e.detail.value, 10) || 0;
    this.setData({ hhIdx: idx });
    if (!idx || !this.hhList) return;
    const n = this.hhList[idx - 1];
    if (!n) return;
    this.showHousehold(n);
    const S = this.S;
    if (S && S.gN && !S.gN.visible) {
      S.gN.visible = true;
      this.setData({ 'layers.n': true });
    }
    const L = S.labelPos[n];
    if (L) this.flyTo(L.x, L.z);
  },

  onExagg(e) {
    const k = parseFloat(e.detail.value);
    this.setData({ exagg: k });
    this.applyExagg(k);
    this.clearSelection();
  },

  onTour() {
    this.tourOn = !this.tourOn;
    this.setData({ tourOn: this.tourOn });
  },

  onCloseInfo() { this.clearSelection(); },

  // ---------- measurement ----------
  setMeasureMode(m) {
    this.measureMode = (this.measureMode === m) ? '' : m;
    this.mPts = []; this.mDone = false;
    this.setData({ measureMode: this.measureMode });
    this.rebuildMeasure();
  },

  onMeasureDist() { this.setMeasureMode('dist'); },
  onMeasureArea() { this.setMeasureMode('area'); },
  onMeasureUndo() { if (this.mPts && this.mPts.length) { this.mPts.pop(); this.mDone = false; this.rebuildMeasure(); } },
  onMeasureFinish() { if (this.mPts && this.mPts.length) { this.mDone = true; this.updateMeasureText(); } },
  onMeasureClear() { this.mPts = []; this.mDone = false; this.rebuildMeasure(); },

  mTextSprite(text) {
    const fs = 34, pad = 18, H = 56;
    let cv0 = null;
    try { cv0 = wx.createOffscreenCanvas({ type: '2d', width: 8, height: 8 }); } catch (e) { cv0 = null; }
    if (!cv0 || !cv0.getContext) return null;
    const mctx = cv0.getContext('2d');
    mctx.font = '600 ' + fs + 'px sans-serif';
    const W = Math.ceil(mctx.measureText(text).width + pad * 2);
    let cv = null;
    try { cv = wx.createOffscreenCanvas({ type: '2d', width: W, height: H }); } catch (e) { cv = null; }
    if (!cv || !cv.getContext) return null;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = 'rgba(8,14,24,0.78)';
    rr(ctx, 1, 1, W - 2, H - 2, 12); ctx.fill();
    ctx.font = '600 ' + fs + 'px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd92e'; ctx.fillText(text, W / 2, H / 2 + 2);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
    sp.scale.set(9 * W / H, 9, 1);
    return sp;
  },

  rebuildMeasure() {
    const S = this.S;
    if (!S || !S.gM) return;
    if (!S.mPtGeo) {
      S.mPtGeo = new THREE.SphereGeometry(1.8, 16, 12);
      S.mPtMat = new THREE.MeshBasicMaterial({ color: 0xffd92e });
      S.mLineMat = new THREE.LineBasicMaterial({ color: 0xffd92e });
      S.mFillMat = new THREE.MeshBasicMaterial({ color: 0xffd92e, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false });
    }
    const gM = S.gM;
    while (gM.children.length) {
      const ch = gM.children[0];
      gM.remove(ch);
      ch.traverse((o) => {
        if (o.geometry && o.geometry !== S.mPtGeo) o.geometry.dispose();
        if (o.material && o.material.map) { o.material.map.dispose(); o.material.dispose(); }
      });
    }
    const mPts = this.mPts || [], n = mPts.length, K = S.K;
    const yAt = (x, z, off) => this.groundH(x, z) * K + off;
    if (n) {
      for (const p of mPts) {
        const sm = new THREE.Mesh(S.mPtGeo, S.mPtMat);
        sm.position.set(p[0], yAt(p[0], p[1], 0.8), p[1]);
        gM.add(sm);
      }
      const linePts = [];
      const pushSeg = (a, b) => {
        const d = segLen(a, b), steps = Math.max(1, Math.ceil(d / 4));
        for (let i = 0; i < steps; i++) {
          const t0 = i / steps, t1 = (i + 1) / steps;
          const x0 = a[0] + (b[0] - a[0]) * t0, z0 = a[1] + (b[1] - a[1]) * t0;
          const x1 = a[0] + (b[0] - a[0]) * t1, z1 = a[1] + (b[1] - a[1]) * t1;
          linePts.push(x0, yAt(x0, z0, 0.8), z0, x1, yAt(x1, z1, 0.8), z1);
        }
      };
      for (let i = 0; i < n - 1; i++) pushSeg(mPts[i], mPts[i + 1]);
      if (this.measureMode === 'area' && n >= 3) pushSeg(mPts[n - 1], mPts[0]);
      if (linePts.length) {
        const lg = new THREE.BufferGeometry();
        lg.addAttribute('position', new THREE.Float32BufferAttribute(linePts, 3));
        gM.add(new THREE.LineSegments(lg, S.mLineMat));
      }
      if (this.measureMode === 'dist') {
        for (let i = 0; i < n - 1; i++) {
          const a = mPts[i], b = mPts[i + 1], mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
          const sp = this.mTextSprite(segLen(a, b).toFixed(1) + ' 米');
          if (sp) { sp.position.set(mx, yAt(mx, mz, 7), mz); gM.add(sp); }
        }
      }
      if (this.measureMode === 'area' && n >= 3) {
        let cx = 0, cz = 0;
        mPts.forEach((p) => { cx += p[0]; cz += p[1]; });
        cx /= n; cz /= n;
        const pos = [];
        for (let i = 0; i < n; i++) {
          const a = mPts[i], b = mPts[(i + 1) % n];
          pos.push(cx, yAt(cx, cz, 0.5), cz, a[0], yAt(a[0], a[1], 0.5), a[1], b[0], yAt(b[0], b[1], 0.5), b[1]);
        }
        const fg = new THREE.BufferGeometry();
        fg.addAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        fg.computeVertexNormals();
        gM.add(new THREE.Mesh(fg, S.mFillMat));
      }
    }
    this.updateMeasureText();
  },

  updateMeasureText() {
    let t = '';
    const mPts = this.mPts || [], n = mPts.length;
    if (this.measureMode === 'dist') {
      if (n < 2) {
        t = n ? '再点一个点量距离' : '量距离：点击地面或建筑添加测点';
      } else {
        let tot = 0, surf = 0;
        for (let i = 0; i < n - 1; i++) {
          const a = mPts[i], b = mPts[i + 1], h = segLen(a, b);
          tot += h; surf += Math.hypot(h, this.groundH(b[0], b[1]) - this.groundH(a[0], a[1]));
        }
        t = '总长 ' + fmtLen(tot);
        if (tot > 0 && Math.abs(surf - tot) / tot > 0.01) t += ' · 地表 ' + fmtLen(surf);
        if (this.mDone) t += '（已完成）';
      }
    } else if (this.measureMode === 'area') {
      if (n < 3) {
        t = '量面积：已选 ' + n + ' 个点，至少 3 个点成面';
      } else {
        let area = 0, per = 0;
        for (let i = 0; i < n; i++) {
          const a = mPts[i], b = mPts[(i + 1) % n];
          area += a[0] * b[1] - b[0] * a[1]; per += segLen(a, b);
        }
        area = Math.abs(area) / 2;
        t = '面积 ' + area.toFixed(1) + ' m²（约 ' + (area / 666.67).toFixed(2) + ' 亩）· 周长 ' + fmtLen(per);
        if (this.mDone) t += '（已完成）';
      }
    }
    if (t !== this._lastMeasureText) {
      this._lastMeasureText = t;
      this.setData({ measureText: t });
    }
  },

  // ---------- main loop ----------
  startLoop() {
    const S = this.S, canvas = this.canvas;
    let last = Date.now(), firstFrame = true;
    const loop = () => {
      if (this.destroyed) return;
      this.raf = canvas.requestAnimationFrame(loop);
      const now = Date.now();
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (this.fly) {
        const f = this.fly;
        f.t += dt / f.dur;
        const u = f.t >= 1 ? 1 : (1 - Math.pow(1 - f.t, 3));
        S.camera.position.lerpVectors(f.fromPos, f.toPos, u);
        this.ctl.target.lerpVectors(f.fromTg, f.toTg, u);
        S.camera.lookAt(this.ctl.target);
        if (f.t >= 1) { this.fly = null; this.syncCtl(); }
      } else {
        if (this.tourOn && this.ctl && !this.ctl.touching) this.ctl.theta += dt * 0.12;
        this.updateCam();
      }
      if (S.bubbles) for (const sp of S.bubbles) sp.position.y = sp.userData.baseY + Math.sin(now * 0.0026 + sp.userData.phase) * (sp.userData.big ? 2.0 : 1.3);
      if (this.guide && this.guideDot) {
        const dist = (now * 0.022) % this.guide.total;
        const gp = this.guidePointAt(dist);
        this.guideDot.position.set(gp[0], this.groundH(gp[0], gp[1]) * S.K + 2.2, gp[1]);
        const pu = 1 + 0.3 * Math.sin(now * 0.005);
        if (this.guideRing) this.guideRing.scale.set(pu, pu, 1);
      }
      S.renderer.render(S.scene, S.camera);
      if (firstFrame) {
        firstFrame = false;
        this.setData({ loading: false });
        if (this.pendingGuide) { const g = this.pendingGuide; this.pendingGuide = ''; this.startGuide(g); }
      }
    };
    this.raf = canvas.requestAnimationFrame(loop);
  }
});
