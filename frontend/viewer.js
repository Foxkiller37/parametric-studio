import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { sampleHeight, sampleDepthMM } from '../core/heightmap.js';

function depthToHeatmapColor(t) {
  // Простая тепловая карта: синий -> бирюзовый -> зелёный -> жёлтый -> красный
  const stops = [
    [0.0,  0x2b5cff],
    [0.25, 0x00c2ff],
    [0.5,  0x38d97c],
    [0.75, 0xffc83d],
    [1.0,  0xff3b30],
  ];
  t = Math.max(0, Math.min(1, t));
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (t >= t0 && t <= t1) {
      const f = (t - t0) / (t1 - t0);
      return new THREE.Color(c0).lerp(new THREE.Color(c1), f);
    }
  }
  return new THREE.Color(stops[stops.length - 1][1]);
}

export class ParametricViewer {
  constructor(container) {
    this.container = container;
    this.showDepthMap = false;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x16181d);

    const w = container.clientWidth || 800;
    const h = container.clientHeight || 600;
    this.camera = new THREE.PerspectiveCamera(42, w / h, 1, 20000);
    this.camera.position.set(1100, 700, 1500);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;

    // Свет
    const ambient = new THREE.AmbientLight(0xffffff, 0.55);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.15);
    keyLight.position.set(1200, 1600, 1400);
    keyLight.castShadow = true;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x88aaff, 0.45);
    rimLight.position.set(-1200, -400, -900);
    this.scene.add(rimLight);

    // Группа для модели (легко пересобирать)
    this.modelGroup = new THREE.Group();
    this.scene.add(this.modelGroup);

    this.resizeHandler = () => this.onResize();
    window.addEventListener('resize', this.resizeHandler);

    this.animate = this.animate.bind(this);
    this.animate();
  }

  setDepthMap(enabled) {
    this.showDepthMap = Boolean(enabled);
  }

  resetCamera() {
    this.camera.position.set(1100, 700, 1500);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  clearModel() {
    while (this.modelGroup.children.length > 0) {
      const obj = this.modelGroup.children.pop();
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
        else obj.material.dispose();
      }
    }
  }

  update(params) {
    this.clearModel();

    const W = params.wall.width;
    const H = params.wall.height;
    const bpThick = params.wall.backplateThickness ?? 18;
    const margin = params.wall.edgeMargin ?? 20;
    const spacing = Math.max(8, params.slats.spacing ?? 35);
    const thick = Math.max(4, params.slats.thickness ?? 18);
    const res = Math.max(12, Math.min(120, params.slats.curveResolution ?? 48));
    const isHorizontal = params.slats.orientation === 'horizontal';

    // Задняя панель (Backplate)
    if (params.backplate?.enabled !== false) {
      const bpGeo = new THREE.BoxGeometry(W, H, bpThick);
      const bpMat = new THREE.MeshStandardMaterial({
        color: params.backplate?.color || '#2f2f2f',
        roughness: 0.85,
        metalness: 0.05
      });
      const bpMesh = new THREE.Mesh(bpGeo, bpMat);
      bpMesh.position.set(0, 0, -bpThick / 2);
      bpMesh.receiveShadow = true;
      this.modelGroup.add(bpMesh);
    }

    // Материал реек (общий, если без depthMap)
    const slatMatWood = new THREE.MeshStandardMaterial({
      color: params.slats.color || '#c8a175',
      roughness: 0.65,
      metalness: 0.04
    });

    const usableW = Math.max(20, W - margin * 2);
    const usableH = Math.max(20, H - margin * 2);
    const span = isHorizontal ? usableH : usableW;
    const length = isHorizontal ? usableW : usableH;
    const count = Math.max(1, Math.floor(span / spacing) + 1);
    const totalSpan = (count - 1) * spacing;
    const startOffset = -totalSpan / 2;

    for (let i = 0; i < count; i++) {
      const posAlongSpan = startOffset + i * spacing;
      const shape = new THREE.Shape();

      // Строим 2D профиль рейки (x = вдоль длины, y = вылет вперёд)
      shape.moveTo(-length / 2, 0);

      let avgH = 0;
      for (let j = 0; j <= res; j++) {
        const t = j / res;
        const along = -length / 2 + t * length;

        const u = isHorizontal
          ? (along + W / 2) / W
          : (posAlongSpan + W / 2) / W;
        const v = isHorizontal
          ? (posAlongSpan + H / 2) / H
          : (along + H / 2) / H;

        const hNorm = sampleHeight(u, v, params);
        const depth = sampleDepthMM(u, v, params);
        avgH += hNorm;
        shape.lineTo(along, depth);
      }
      avgH /= (res + 1);

      shape.lineTo(length / 2, 0);
      shape.closePath();

      const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
        depth: thick,
        bevelEnabled: false
      });
      // Центрируем толщину рейки относительно оси выдавливания
      extrudeGeo.translate(0, 0, -thick / 2);

      const mat = this.showDepthMap
        ? new THREE.MeshStandardMaterial({
            color: depthToHeatmapColor(avgH),
            roughness: 0.45,
            metalness: 0.05
          })
        : slatMatWood;

      const mesh = new THREE.Mesh(extrudeGeo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      if (isHorizontal) {
        // x уже вдоль ширины; поворачиваем профиль вокруг X, чтобы вылет шёл по +Z
        mesh.rotation.x = Math.PI / 2;
        mesh.position.set(0, posAlongSpan, 0);
      } else {
        // поворачиваем профиль вертикально (вдоль Y), вылет идёт по +Z
        mesh.rotation.y = Math.PI / 2;
        mesh.rotation.x = Math.PI / 2;
        mesh.rotation.z = Math.PI / 2;
        mesh.position.set(posAlongSpan, 0, 0);
      }

      this.modelGroup.add(mesh);
    }

    return { slatCount: count };
  }

  onResize() {
    const w = this.container.clientWidth || 800;
    const h = this.container.clientHeight || 600;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  animate() {
    requestAnimationFrame(this.animate);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
