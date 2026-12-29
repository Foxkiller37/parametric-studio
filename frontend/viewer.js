import { buildShelvesGeometry } from '../core/shelves.js?v=2';
import { buildSofaGeometry } from '../core/sofa.js?v=2';
// frontend/viewer.js — 3D-сцена Three.js: тёмная галерейная студия, боковой свет, стены, полки, диваны
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { sampleHeight } from '../core/heightmap.js?v=7';
import { SceneEnvironment } from './environment.js';

export class ParametricViewer {
  constructor(container) {
    this.container = container;
    this.scene = new THREE.Scene();

    // 1. Тёмная тёплая галерейная студия (эспрессо/графит)
    this.scene.background = new THREE.Color(0x181612);
    this.scene.fog = new THREE.Fog(0x181612, 5500, 14000);

    const w = container.clientWidth || 800;
    const h = container.clientHeight || 600;
    this.camera = new THREE.PerspectiveCamera(42, w / h, 1, 20000);
    this.camera.position.set(1600, 900, 1900);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = false;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;

    // 2. Галерейный свет: мягкий заполняющий + выразительный боковой (raking light) + контровой
    const hemiLight = new THREE.HemisphereLight(0xfff4e0, 0x1c1a16, 0.45);
    this.scene.add(hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff0d4, 2.3);
    this.keyLight.position.set(2200, 1000, 1200);
    this.keyLight.castShadow = false;
    this.keyLight.shadow.mapSize.width = 2048;
    this.keyLight.shadow.mapSize.height = 2048;
    this.keyLight.shadow.camera.near = 200;
    this.keyLight.shadow.camera.far = 8000;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 2.0;
    const d = 2800;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.scene.add(this.keyLight);

    const rimLight = new THREE.DirectionalLight(0xbfd0e8, 0.4);
    rimLight.position.set(-1800, 700, -1400);
    this.scene.add(rimLight);

    this.root = new THREE.Group();
    this.exploded = false;
    this.scene.add(this.root);

    // Окружение: пол, стена, плинтус, статичный декор
    this.env = new SceneEnvironment(this.scene);

    // Процедурные текстуры и матовые материалы
    this.plywoodTex = this.makeWoodTexture('plywood');
    this.woodTex = this.makeWoodTexture('wood');
    this.bpPlywoodTex = this.makeWoodTexture('plywood');
    this.bpPlywoodTex.repeat.set(3, 2);
    this.bpWoodTex = this.makeWoodTexture('wood');
    this.bpWoodTex.repeat.set(3, 2);

    this.slatMat = new THREE.MeshStandardMaterial({
      color: 0x84947e,
      map: this.plywoodTex,
      roughness: 0.80,
      metalness: 0.04
    });
    this.hookMat = new THREE.MeshStandardMaterial({ color: 0xc2854d, roughness: 0.82, metalness: 0.04 });
    this.bpMat = new THREE.MeshStandardMaterial({ color: 0x2a2723, roughness: 0.88, metalness: 0.06 });
    this.slotMat = new THREE.MeshBasicMaterial({ color: 0x0f0e0c });

    window.addEventListener('resize', () => this.onResize());
    this.animate();
  }

  /**
   * Вращает боковой скользящий свет (для ползунка «Боковой свет» в UI)
   */
  setLightAngle(deg) {
    if (!this.keyLight) return;
    const rad = (Number(deg) * Math.PI) / 180;
    const dist = 2800;
    this.keyLight.position.set(
      Math.cos(rad) * dist,
      900 + Math.sin(rad) * 220,
      Math.sin(rad) * dist * 0.55 + 500
    );
  }

  makeWoodTexture(type) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (type === 'plywood') {
      ctx.fillStyle = '#e5cfa9';
      ctx.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 64; i++) {
        const y = i * 8;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 82, 38, 0.34)' : 'rgba(255, 244, 224, 0.30)';
        ctx.fillRect(0, y, 512, 4);
      }
      ctx.strokeStyle = 'rgba(95, 58, 24, 0.38)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 28; i++) {
        ctx.beginPath();
        const y0 = (i / 28) * 512;
        for (let x = 0; x <= 512; x += 16) {
          const yy = y0 + Math.sin(x * 0.015 + i * 0.9) * 5;
          if (x === 0) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
    } else if (type === 'wood') {
      ctx.fillStyle = '#cfa06e';
      ctx.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 48; i++) {
        ctx.strokeStyle = i % 3 === 0 ? 'rgba(92, 52, 20, 0.28)' : 'rgba(120, 72, 32, 0.16)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const y0 = (i / 48) * 512;
        for (let x = 0; x <= 512; x += 16) {
          const yy = y0 + Math.sin(x * 0.012 + i * 0.6) * 8 + Math.cos(x * 0.03 + i) * 2;
          if (x === 0) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 512, 512);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(0.004, 0.004);
    return tex;
  }

  onResize() {
    if (!this.container) return;
    const w = this.container.clientWidth || 800;
    const h = this.container.clientHeight || 600;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  resetCamera() {
    this.setCameraView('3d');
  }

  setCameraView(view) {
    const dist = 2600;
    if (view === 'front') {
      this.camera.position.set(0, 0, dist);
    } else if (view === 'side') {
      this.camera.position.set(dist, 0, 0);
    } else if (view === 'top') {
      this.camera.position.set(0, dist, 1);
    } else {
      this.camera.position.set(1600, 900, 1900);
    }
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  setEnvironmentVisible(flag) {
    if (this.env) this.env.setVisible(flag);
  }

  toggleExplode() {
    this.exploded = !this.exploded;
    return this.exploded;
  }

  clearGroup() {
    if (this.group) {
      this.scene.remove(this.group);
      this.group.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
      });
      this.group = null;
    }
    while (this.root.children.length > 0) {
      const obj = this.root.children.pop();
      if (obj.geometry) obj.geometry.dispose();
    }
  }

  update(params) {
    if (params?.mode === 'shelves') {
      this.renderShelves(params);
      return;
    }
    if (params?.mode === 'sofa') {
      this.renderSofa(params);
      return;
    }
    this.clearGroup();

    const matType = params.slats?.material || 'plywood';
    const slatCol = params.slats?.color || '#d9a773';
    const bpCol = params.slats?.bpColor || '#2a2723';
    this.slatMat.color.set(slatCol);
    const bpMatType = params.slats?.bpMaterial || 'plywood';
    this.bpMat.color.set(bpCol);
    this.bpMat.map = (bpMatType === 'plywood') ? this.bpPlywoodTex : (bpMatType === 'wood' ? this.bpWoodTex : null);
    this.bpMat.needsUpdate = true;

    if (bpMatType === 'metal') {
      this.bpMat.metalness = 0.85;
      this.bpMat.roughness = 0.28;
    } else if (bpMatType === 'plastic') {
      this.bpMat.metalness = 0.05;
      this.bpMat.roughness = 0.42;
    } else if (bpMatType === 'wood') {
      this.bpMat.metalness = 0.02;
      this.bpMat.roughness = 0.72;
    } else {
      this.bpMat.metalness = 0.03;
      this.bpMat.roughness = 0.84;
    }

    this.slatMat.map = (matType === 'plywood') ? this.plywoodTex : (matType === 'wood' ? this.woodTex : null);
    this.slatMat.needsUpdate = true;

    if (matType === 'metal') {
      this.slatMat.metalness = 0.85;
      this.slatMat.roughness = 0.28;
    } else if (matType === 'plastic') {
      this.slatMat.metalness = 0.05;
      this.slatMat.roughness = 0.40;
    } else if (matType === 'wood') {
      this.slatMat.metalness = 0.02;
      this.slatMat.roughness = 0.72;
    } else {
      this.slatMat.metalness = 0.03;
      this.slatMat.roughness = 0.80;
    }

    const wallW = Number(params.wall?.width || 1500);
    const wallH = Number(params.wall?.height || 900);
    const baseD = Number(params.wall?.baseDepth || 50);
    const maxD = Math.max(baseD + 5, Number(params.wall?.maxDepth || 85));
    const bpThick = Number(params.wall?.backplateThickness || 21);

    if (this.env) {
      this.env.updateForMode(params.mode || 'wall', {
        width: wallW,
        height: wallH,
        backplateThickness: bpThick
      });
    }

    const isHoriz = (params.slats?.orientation || 'vertical') === 'horizontal';
    const spacing = Math.max(10, Number(params.slats?.spacing || 50));
    const slatThick = Number(params.slats?.thickness || 21);
    const slatLen = isHoriz ? (wallW - 40) : (wallH - 40);
    const span = isHoriz ? (wallH - 40) : (wallW - 40);
    const count = Math.max(1, Math.floor(span / spacing) + 1);

    const lh = params.lhook || {};
    const hookOn = Boolean(lh.enabled);
    const isHook = (lh.type || 'lhook') === 'lhook';
    const hCount = Math.max(2, Number(lh.count || 2));
    const hw = Math.max(15, Number(lh.width || 50));
    const clr = Number(lh.clearance ?? 0.5);
    const lip = Math.max(6, Number(lh.lip || 33));
    const lipThick = Math.max(6, Number(lh.lipThick || 27));
    const endSetback = Math.max(10, Number(lh.endSetback || 80));
    const neck = bpThick + clr;
    const totalHookDepth = isHook ? (neck + lipThick) : neck;

    const bpZ = this.exploded ? -bpThick / 2 - 260 : -bpThick / 2;
    const bpGeo = new THREE.BoxGeometry(wallW, wallH, bpThick);
    const bpMesh = new THREE.Mesh(bpGeo, this.bpMat);
    bpMesh.position.set(0, 0, bpZ);
    bpMesh.castShadow = false;
    bpMesh.receiveShadow = false;
    this.root.add(bpMesh);

    const relief = params.relief || {};
    const applyRelief = (u, v) => {
      const uu = relief.flipH ? (1 - u) : u;
      const vv = relief.flipV ? (1 - v) : v;
      let val = sampleHeight(uu, vv, params);
      if (relief.invert) val = 1 - val;
      return Math.max(0, Math.min(1, val));
    };

    const steps = 300;
    const usableSpan = Math.max(20, slatLen - endSetback * 2);
    const slotLen = hw + clr + (isHook ? lip * 1.15 : 0);
    const slotThick = slatThick + clr;

    for (let i = 0; i < count; i++) {
      const tNorm = count > 1 ? i / (count - 1) : 0.5;
      const posAlongSpan = -span / 2 + i * spacing;

      const shape = new THREE.Shape();
      shape.moveTo(-slatLen / 2, 0);
      for (let s = 0; s <= steps; s++) {
        const p = s / steps;
        const u = isHoriz ? p : tNorm;
        const v = isHoriz ? tNorm : p;
        const depth = baseD + applyRelief(u, v) * (maxD - baseD);
        shape.lineTo(-slatLen / 2 + p * slatLen, depth);
      }
      shape.lineTo(slatLen / 2, 0);

      if (hookOn) {
        for (let k = hCount - 1; k >= 0; k--) {
          const offset = endSetback + (usableSpan * k) / Math.max(1, hCount - 1);
          const cx = -slatLen / 2 + offset;
          const rx = cx + hw / 2;
          const lx = cx - hw / 2;
          shape.lineTo(rx, 0);
          if (isHook) {
            shape.lineTo(rx, -totalHookDepth);
            shape.lineTo(lx - lip, -totalHookDepth);
            shape.lineTo(lx - lip, -neck);
            shape.lineTo(lx, -neck);
          } else {
            shape.lineTo(rx, -totalHookDepth);
            shape.lineTo(lx, -totalHookDepth);
          }
          shape.lineTo(lx, 0);
        }
      }
      shape.closePath();

      const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
        depth: slatThick,
        bevelEnabled: true,
        bevelThickness: 0.6,
        bevelSize: 0.5,
        bevelSegments: 2,
        curveSegments: 4
      });
      extrudeGeo.translate(0, 0, -slatThick / 2);

      const mesh = new THREE.Mesh(extrudeGeo, this.slatMat);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      const slatZ = this.exploded ? 220 : 0;
      if (isHoriz) {
        mesh.rotation.x = Math.PI / 2;
        mesh.position.set(0, posAlongSpan, slatZ);
      } else {
        mesh.rotation.order = 'YXZ';
        mesh.rotation.z = Math.PI / 2;
        mesh.rotation.y = Math.PI / 2;
        mesh.position.set(posAlongSpan, 0, slatZ);
      }
      this.root.add(mesh);

      if (hookOn) {
        for (let k = 0; k < hCount; k++) {
          const offset = endSetback + (usableSpan * k) / Math.max(1, hCount - 1);
          const localCenter = -slatLen / 2 + offset + (isHook ? lip / 2 : 0);
          const sGeo = new THREE.BoxGeometry(
            isHoriz ? slotLen : slotThick,
            isHoriz ? slotThick : slotLen,
            bpThick + 1.2
          );
          const sMesh = new THREE.Mesh(sGeo, this.slotMat);
          if (isHoriz) {
            sMesh.position.set(localCenter, posAlongSpan, bpZ);
          } else {
            sMesh.position.set(posAlongSpan, localCenter, bpZ);
          }
          this.root.add(sMesh);
        }
      }
    }
  }

  animate() {
    requestAnimationFrame(() => this.animate());
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  renderShelves(params) {
    if (this.clearGroup) this.clearGroup();
    this.group = new THREE.Group();

    const data = buildShelvesGeometry(params);
    const scale = 1;
    const mat = this.slatMat || new THREE.MeshStandardMaterial({ color: 0x84947e, roughness: 0.80 });
    const totalLen = data.length;

    const bpThick = Number(params.slats?.bpThick || 18);
    const bpEnabled = params.slats?.backplate !== false;

    if (this.env) {
      this.env.updateForMode('shelves', {
        width: totalLen,
        height: 900,
        backplateThickness: bpThick
      });
    }

    const lh = params.lhook || {};
    const hookOn = Boolean(lh.enabled);
    const isHook = (lh.type || 'lhook') === 'lhook';
    const hkCount = Math.max(1, Number(lh.count || 2));
    const hw = Math.max(15, Number(lh.width || 50));
    const clr = Number(lh.clearance ?? 0.5);
    const lip = Math.max(6, Number(lh.lip || 33));
    const lipThick = Math.max(6, Number(lh.lipThick || 27));
    const neck = bpThick + clr;
    const slatThick = Number(params.shelves?.thick || 18);
    const slotLen = hw + clr + (isHook ? lip * 1.15 : 0);
    const slotThick = slatThick + clr;

    const slatZ = this.exploded ? 220 : 0;
    const bpZ = this.exploded ? -bpThick - 260 : -bpThick;

    const bpHoles = [];

    const edgeMarginY = 10;
    const minGapY = 18;
    const minSpanY = data.slices.length
      ? Math.min(...data.slices.map((s) => s.yTop - s.yBot))
      : 0;
    const globalAvailY = Math.max(0, minSpanY - edgeMarginY * 2);
    const useHook = isHook && globalAvailY >= 52;
    const globalSlotLen = Math.min(slotLen, Math.max(24, globalAvailY));
    const globalLip = useHook ? Math.min(lip, globalSlotLen * 0.35) : 0;
    const globalHw = Math.max(16, Math.min(hw, globalSlotLen - clr - (useHook ? globalLip * 1.1 : 0)));
    const maxGlobalFit = Math.floor((globalAvailY + minGapY) / (globalSlotLen + minGapY));
    const globalCount = globalAvailY >= 24 ? Math.max(1, Math.min(hkCount, maxGlobalFit)) : 0;

    for (const sl of data.slices) {
      const shape = new THREE.Shape();
      const d = sl.depth;
      const yTop = sl.yTop;
      const yShelf = sl.yShelf;
      const yBot = sl.yBot;
      const rEdge = Math.min(28, d * 0.14);
      const sliceX = sl.x - totalLen / 2;

      shape.moveTo(0, yBot);
      const slotCenterX = sliceX - sl.thick / 2;

      if (hookOn && globalCount > 0) {
        const hookYs = [];
        const minCenter = yBot + edgeMarginY + globalSlotLen / 2;
        const maxCenter = yTop - edgeMarginY - globalSlotLen / 2;
        for (let k = 0; k < globalCount; k++) {
          const frac = globalCount > 1 ? k / (globalCount - 1) : 0.5;
          hookYs.push(minCenter + (maxCenter - minCenter) * frac);
        }
        hookYs.sort((a, b) => a - b);

        for (const hy of hookYs) {
          const slotTop = hy + globalSlotLen / 2;
          const slotBot = hy - globalSlotLen / 2;
          const y1 = slotTop - clr;
          const y0 = y1 - globalHw;

          if (y1 - y0 > 10) {
            if (useHook) {
              shape.lineTo(0, y0);
              shape.lineTo(-neck, y0);
              shape.lineTo(-neck, y0 - globalLip);
              shape.lineTo(-(neck + lipThick), y0 - globalLip);
              shape.lineTo(-(neck + lipThick), y1);
              shape.lineTo(0, y1);
            } else {
              shape.lineTo(0, y0);
              shape.lineTo(-neck, y0);
              shape.lineTo(-neck, y1);
              shape.lineTo(0, y1);
            }
            bpHoles.push({
              x: slotCenterX,
              yCenter: (slotTop + slotBot) / 2,
              w: slotThick,
              h: globalSlotLen
            });
          }
        }
      }

      shape.lineTo(0, yTop);
      if (yTop - yShelf > 15) {
        shape.quadraticCurveTo(d * 0.12, yShelf, d * 0.25, yShelf);
      } else {
        shape.lineTo(d * 0.25, yShelf);
      }
      shape.lineTo(d - rEdge, yShelf);
      shape.quadraticCurveTo(d, yShelf, d, yShelf - rEdge);
      shape.quadraticCurveTo(d * 0.65, yBot * 0.72 + yShelf * 0.28, 0, yBot);

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: sl.thick,
        bevelEnabled: true,
        bevelThickness: 1.5,
        bevelSize: 1.2,
        bevelSegments: 2,
      });
      geo.rotateY(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(sliceX * scale, 0, slatZ * scale);
      mesh.scale.set(scale, scale, scale);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      this.group.add(mesh);
    }

    if (bpEnabled && data.slices.length > 2) {
      const padX = 10;
      const firstS = data.slices[0];
      const lastS = data.slices[data.slices.length - 1];
      const bpMinX = (firstS.x - totalLen / 2) - firstS.thick - padX;
      const bpMaxX = (lastS.x - totalLen / 2) + padX;

      const bpShape = new THREE.Shape();
      const topPts = [
        new THREE.Vector2(bpMinX, firstS.yTop),
        ...data.slices.map((s) => new THREE.Vector2(s.x - totalLen / 2, s.yTop)),
        new THREE.Vector2(bpMaxX, lastS.yTop),
      ];
      const botPts = [
        new THREE.Vector2(bpMaxX, lastS.yBot),
        ...[...data.slices].reverse().map((s) => new THREE.Vector2(s.x - totalLen / 2, s.yBot)),
        new THREE.Vector2(bpMinX, firstS.yBot),
      ];

      bpShape.moveTo(botPts[botPts.length - 1].x, botPts[botPts.length - 1].y);
      bpShape.lineTo(topPts[0].x, topPts[0].y);
      bpShape.splineThru(topPts.slice(1));
      bpShape.lineTo(botPts[0].x, botPts[0].y);
      bpShape.splineThru(botPts.slice(1));
      bpShape.closePath();

      for (const h of bpHoles) {
        const hole = new THREE.Path();
        const x0 = h.x - h.w / 2;
        const x1 = h.x + h.w / 2;
        const y0 = h.yCenter - h.h / 2;
        const y1 = h.yCenter + h.h / 2;
        hole.moveTo(x0, y0);
        hole.lineTo(x1, y0);
        hole.lineTo(x1, y1);
        hole.lineTo(x0, y1);
        hole.closePath();
        bpShape.holes.push(hole);
      }

      const bpGeo = new THREE.ExtrudeGeometry(bpShape, {
        depth: bpThick,
        bevelEnabled: false,
        curveSegments: 24,
      });
      const bpMesh = new THREE.Mesh(bpGeo, this.bpMat || mat);
      bpMesh.position.set(0, 0, bpZ * scale);
      bpMesh.castShadow = false;
      bpMesh.receiveShadow = false;
      this.group.add(bpMesh);
    }

    this.scene.add(this.group);
  }

  renderSofa(params) {
    this.clearGroup();
    this.group = new THREE.Group();

    const data = buildSofaGeometry(params);
    const s = params.sofa || params;
    const xray = Boolean(s.xray);

    if (this.env) {
      this.env.updateForMode('sofa', {
        width: data.length,
        height: data.height,
        backplateThickness: 18
      });
    }

    const ribMat = this.slatMat.clone();
    if (xray) {
      ribMat.transparent = true;
      ribMat.opacity = 0.14;
      ribMat.depthWrite = false;
    }

    const rodMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.85,
      roughness: 0.25
    });

    const explodeShift = this.exploded ? 1.35 : 1.0;

    for (const rib of data.ribs) {
      if (!rib.pts || rib.pts.length < 3) continue;

      const shape = new THREE.Shape();
      shape.moveTo(rib.pts[0].z, rib.pts[0].y);
      for (let i = 1; i < rib.pts.length; i++) {
        shape.lineTo(rib.pts[i].z, rib.pts[i].y);
      }
      shape.closePath();

      if (rib.cutouts && rib.cutouts.length) {
        for (const c of rib.cutouts) {
          const hole = new THREE.Path();
          hole.moveTo(c.z0, c.y0);
          hole.lineTo(c.z1, c.y0);
          hole.lineTo(c.z1, c.y1);
          hole.lineTo(c.z0, c.y1);
          hole.closePath();
          shape.holes.push(hole);
        }
      }

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: rib.thick,
        bevelEnabled: !xray,
        bevelThickness: 0.8,
        bevelSize: 0.6,
        bevelSegments: 2
      });

      geo.translate(0, 0, -rib.thick / 2);
      geo.rotateY(-Math.PI / 2);

      const mesh = new THREE.Mesh(geo, ribMat);
      mesh.position.set(rib.x * explodeShift, 0, 0);
      mesh.castShadow = !xray;
      mesh.receiveShadow = !xray;
      this.group.add(mesh);
    }

    if (data.assembly?.rods?.length) {
      for (const rod of data.assembly.rods) {
        const ribStart = data.ribs[rod.ribStart - 1];
        const ribEnd = data.ribs[rod.ribEnd - 1];
        if (!ribStart || !ribEnd) continue;

        const x0 = ribStart.x * explodeShift;
        const x1 = ribEnd.x * explodeShift;
        const len = Math.max(rod.lengthMm, Math.abs(x1 - x0) + 30);
        const centerX = (x0 + x1) / 2;

        const rGeo = new THREE.CylinderGeometry(
          rod.holeDiameterMm / 2,
          rod.holeDiameterMm / 2,
          len,
          12
        );
        rGeo.rotateZ(Math.PI / 2);

        const rMesh = new THREE.Mesh(rGeo, rodMat);
        rMesh.position.set(centerX, rod.yMm, rod.zMm);
        rMesh.castShadow = false;
        this.group.add(rMesh);
      }
    }

    this.scene.add(this.group);
  }
}