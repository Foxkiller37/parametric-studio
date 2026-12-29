// frontend/environment.js — интерьерное окружение без человека: декор на стене и свет из окна
import * as THREE from 'three';

export class SceneEnvironment {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'interior_environment';
    this.scene.add(this.group);

    this.visible = true;
    this.mode = 'wall';

    this.floorMat = new THREE.MeshStandardMaterial({
      color: 0xdadce0,
      roughness: 0.92,
      metalness: 0.0
    });
    this.wallMat = new THREE.MeshStandardMaterial({
      color: 0xf1f3f4,
      roughness: 0.95,
      metalness: 0.0
    });
    this.plinthMat = new THREE.MeshStandardMaterial({
      color: 0xe2e4e8,
      roughness: 0.85
    });
    this.frameMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.6,
      metalness: 0.1
    });
    this.artMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.9
    });
    this.propMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.82,
      metalness: 0.02
    });

    this.buildStatic();
    this.buildDecor();
    this.buildWindowLight();
    this.updateForMode('wall', { width: 1500, height: 900, backplateThickness: 21 });
  }

  buildStatic() {
    // Пол
    const floorGeo = new THREE.PlaneGeometry(14000, 14000);
    this.floor = new THREE.Mesh(floorGeo, this.floorMat);
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.group.add(this.floor);

    // Фоновая стена
    const wallGeo = new THREE.PlaneGeometry(10000, 3400);
    this.backWall = new THREE.Mesh(wallGeo, this.wallMat);
    this.backWall.receiveShadow = true;
    this.group.add(this.backWall);

    // Плинтус 90×18 мм
    const plinthGeo = new THREE.BoxGeometry(10000, 90, 18);
    this.plinth = new THREE.Mesh(plinthGeo, this.plinthMat);
    this.plinth.receiveShadow = true;
    this.group.add(this.plinth);
  }

  makePosterFrame(w, h) {
    const g = new THREE.Group();
    const border = 18;
    const depth = 22;

    const frame = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), this.frameMat);
    frame.castShadow = true;
    frame.receiveShadow = true;
    g.add(frame);

    const art = new THREE.Mesh(
      new THREE.PlaneGeometry(w - border * 2, h - border * 2),
      this.artMat
    );
    art.position.z = depth / 2 + 1;
    g.add(art);

    // Лёгкий абстрактный акцент внутри рамки (для масштаба)
    const accent = new THREE.Mesh(
      new THREE.BoxGeometry((w - border * 2) * 0.55, (h - border * 2) * 0.35, 2),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.9 })
    );
    accent.position.set(0, (h - border * 2) * -0.1, depth / 2 + 1.5);
    g.add(accent);

    return g;
  }

  buildDecor() {
    // 1. Статичные рамки/постеры на стене (ориентир масштаба вместо человека)
    this.posterLeft = this.makePosterFrame(380, 520);
    this.posterRight = this.makePosterFrame(320, 420);
    this.group.add(this.posterLeft, this.posterRight);

    // 2. Низкий журнальный столик (только для режима дивана: 1000×550×420 мм)
    this.coffeeTable = new THREE.Group();
    const top = new THREE.Mesh(new THREE.BoxGeometry(1000, 36, 550), this.propMat);
    top.position.set(0, 402, 0);
    const tLegGeo = new THREE.CylinderGeometry(20, 16, 384, 10);
    for (const [lx, lz] of [[-420, -210], [420, -210], [-420, 210], [420, 210]]) {
      const leg = new THREE.Mesh(tLegGeo, this.propMat);
      leg.position.set(lx, 192, lz);
      this.coffeeTable.add(leg);
    }
    this.coffeeTable.add(top);
    this.coffeeTable.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this.group.add(this.coffeeTable);
  }

  buildWindowLight() {
    // Мягкий дневной свет «из окна» слева-сверху, падающий на стену по диагонали
    this.windowLight = new THREE.SpotLight(0xfff5e4, 1.35, 9500, Math.PI / 5, 0.55, 1.0);
    this.windowLight.position.set(-2400, 1400, 1900);
    this.windowLight.target.position.set(200, 0, 0);
    this.windowLight.castShadow = true;
    this.windowLight.shadow.mapSize.width = 2048;
    this.windowLight.shadow.mapSize.height = 2048;
    this.windowLight.shadow.bias = -0.0005;

    this.group.add(this.windowLight);
    this.group.add(this.windowLight.target);
  }

  setVisible(flag) {
    this.visible = Boolean(flag);
    this.group.visible = this.visible;
  }

  updateForMode(mode, bounds = {}) {
    this.mode = mode || 'wall';
    const w = Number(bounds.width || 1500);
    const h = Number(bounds.height || 900);
    const bpThick = Number(bounds.backplateThickness || 21);

    if (this.mode === 'sofa') {
      const floorY = 0;
      const wallZ = -700;
      this.floor.position.y = floorY;
      this.backWall.position.set(0, floorY + 1700, wallZ);
      this.plinth.position.set(0, floorY + 45, wallZ + 9);

      // Постеры над спинкой дивана
      this.posterLeft.position.set(-Math.min(w * 0.25, 420), 1480, wallZ + 12);
      this.posterRight.position.set(Math.min(w * 0.25, 420), 1430, wallZ + 12);

      this.coffeeTable.visible = true;
      this.coffeeTable.position.set(0, floorY, 920);
      this.windowLight.target.position.set(0, 700, wallZ);
    } else {
      const floorY = -Math.max(950, h / 2 + 550);
      const wallZ = -bpThick - 4;
      this.floor.position.y = floorY;
      this.backWall.position.set(0, floorY + 1700, wallZ);
      this.plinth.position.set(0, floorY + 45, wallZ + 9);

      // Постеры по бокам от стены/полок с запасом, чтобы не пересекаться
      const sideOffset = w / 2 + 420;
      this.posterLeft.position.set(-sideOffset, 120, wallZ + 12);
      this.posterRight.position.set(sideOffset, 60, wallZ + 12);

      this.coffeeTable.visible = false;
      this.windowLight.target.position.set(150, 0, wallZ);
    }
  }
}