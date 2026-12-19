// three.js view of the game state. Everything here is built from primitives (no model files).
import * as THREE from 'three';
import { laneX } from './game.js';

const C = {
  skyTop: '#0b1630', skyBottom: '#2a4580',
  snow: 0xeef4fb, road: 0xc3d2e6,
  red: 0xd7302b, white: 0xffffff, dark: 0x1a1a2e, skin: 0xf1c27d, brown: 0x8a5a3b,
  gold: 0xf2c14e, green: 0x246b53, greenDark: 0x1e5a46, blue: 0x3a6fd8, orange: 0xf08a24,
};

const ROAD_W = 6;

function starShape(outer, inner) {
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer, a = Math.PI / 2 + (i * Math.PI) / 5;
    i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return sh;
}
function heartShape(k) {
  const sh = new THREE.Shape();
  sh.moveTo(0, -0.9 * k);
  sh.bezierCurveTo(-0.2 * k, -0.6 * k, -1 * k, -0.2 * k, -1 * k, 0.3 * k);
  sh.bezierCurveTo(-1 * k, 0.8 * k, -0.4 * k, 1 * k, 0, 0.55 * k);
  sh.bezierCurveTo(0.4 * k, 1 * k, 1 * k, 0.8 * k, 1 * k, 0.3 * k);
  sh.bezierCurveTo(1 * k, -0.2 * k, 0.2 * k, -0.6 * k, 0, -0.9 * k);
  return sh;
}
const EXTRUDE = { depth: 0.12, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 2 };

/** A glowing power-up (star or heart) with a soft halo so it reads from far away. */
function makePower(kind) {
  const g = new THREE.Group();
  const color = kind === 'star' ? 0xffd84a : 0xff4d6d;
  const geo = new THREE.ExtrudeGeometry(kind === 'star' ? starShape(0.5, 0.22) : heartShape(0.4), EXTRUDE);
  geo.center();
  const mesh = new THREE.Mesh(geo, lambert(color, { emissive: color, emissiveIntensity: 0.6 }));
  const halo = new THREE.Mesh(
    new THREE.CircleGeometry(0.75, 24),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide }),
  );
  g.add(halo, mesh);
  g.userData.halo = halo;
  return g;
}
// 2-player race: road centres at ±6 m with a strip of pine trees between them, so each half of
// the split screen shows its own road and not the rival's runner.
const LANE_2P = 6;
const TREE_COUNT = 70;
const TREE_SPAN = 130; // trees live between z = 12 and z = -118

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });

export class World {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    this.scene = new THREE.Scene();
    this.scene.background = canvasTexture(2, 256, (g, w, h) => {
      const grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, C.skyTop);
      grad.addColorStop(1, C.skyBottom);
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
    });
    this.scene.fog = new THREE.Fog(C.skyBottom, 30, 115);

    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 400);
    // High chase camera: Santa sits in the lower third so obstacles ahead stay visible above his hat.
    this.camBase = new THREE.Vector3(0, 7.5, 10);
    this.camLook = new THREE.Vector3(0, 0, -16);
    this.camera.position.copy(this.camBase);
    this.camera.lookAt(this.camLook);
    this.cameras = [this.camera, this.camera.clone()];
    this.shakes = [0, 0];
    this.players = 1;
    this.lanes = [0];
    this.menuView = 0; // 0 = gameplay framing, 1 = menu framing (Santa off to the right of the title)
    this.menuTarget = 0;

    this.scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x6a7fa8, 1.6));
    const moonLight = new THREE.DirectionalLight(0xfff1d6, 1.6);
    moonLight.position.set(-6, 12, 6);
    this.scene.add(moonLight);

    this.rand = Math.random;
    this.buildSky();
    this.buildGround();
    this.buildTrees();
    this.buildSnow();
    this.runners = [this.buildRunner('santa'), this.buildRunner('elf')];
    for (const r of this.runners) this.scene.add(r.root);
    this.santa = this.runners[0];
    this.setPlayers(1);

    this.obstacleMeshes = new Map();
    this.pickupMeshes = new Map();
    this.pools = { snowman: [], gifts: [], sled: [], arch: [], tower: [], pickup: [], star: [], heart: [] };
    this.effects = [];
    this.time = 0;

    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  /** 1 = one road in the middle; 2 = two roads side by side, rendered as a split screen. */
  setPlayers(n) {
    this.players = n;
    this.lanes = n === 2 ? [-LANE_2P, LANE_2P] : [0];
    this.roads.forEach((r, i) => { r.visible = i < n; r.position.x = this.lanes[i] ?? 0; });
    const half = ROAD_W / 2 + 0.5;
    this.banks.forEach((b, i) => {
      const lane = this.lanes[i >> 1];
      b.visible = lane !== undefined;
      b.position.x = (lane ?? 0) + (i % 2 ? half : -half);
    });
    this.treeInner = (n === 2 ? LANE_2P : 0) + half + 1.5;
    this.treeMiddle = n === 2 ? LANE_2P - half - 1.8 : 0; // room for trees between the roads
    for (const t of this.trees) this.placeTree(t, t.z);
    this.updateTrees(0, 0);
    this.runners.forEach((r, i) => {
      r.root.visible = i < n;
      r.shadow.visible = i < n;
      r.root.position.x = r.shadow.position.x = this.lanes[i] ?? 0;
    });
  }

  // ---------- scenery ----------

  buildSky() {
    const moon = new THREE.Mesh(
      new THREE.CircleGeometry(9, 40),
      new THREE.MeshBasicMaterial({ color: 0xfff4d6, fog: false }),
    );
    moon.position.set(70, 70, -260);
    moon.lookAt(0, 0, 0);
    this.scene.add(moon);

    const n = 400, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI - Math.PI / 2, e = 0.12 + Math.random() * 0.9;
      pos.set([Math.sin(a) * 300, Math.sin(e) * 300, -Math.cos(a) * 300], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.2, fog: false, sizeAttenuation: false })));
  }

  buildGround() {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), lambert(C.snow));
    ground.rotation.x = -Math.PI / 2;
    ground.position.z = -150;
    this.scene.add(ground);

    const ROAD_L = 160;
    // One road per player, each with its own texture so it scrolls at that player's speed.
    this.roads = [0, 1].map(() => {
      const tex = canvasTexture(256, 256, (g, w, h) => {
        g.fillStyle = '#c3d2e6'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#b4c5de'; g.fillRect(w / 3, 0, w / 3, h);        // centre lane a touch darker
        g.fillStyle = '#ffffff';
        for (const x of [w / 3, (2 * w) / 3]) g.fillRect(x - 3, 0, 6, h * 0.55); // lane dashes
        g.fillStyle = '#e3ebf6'; g.fillRect(0, 0, 8, h); g.fillRect(w - 8, 0, 8, h);
      });
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 4;
      tex.repeat.set(1, ROAD_L / 6);
      const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W, ROAD_L), lambert(0xffffff, { map: tex }));
      road.rotation.x = -Math.PI / 2;
      road.position.set(0, 0.01, -ROAD_L / 2 + 15);
      this.scene.add(road);
      return road;
    });

    // Snowbanks along both edges of each road
    const bankGeo = new THREE.CylinderGeometry(0.5, 0.5, ROAD_L, 12, 1);
    bankGeo.rotateX(Math.PI / 2);
    this.banks = [0, 1, 2, 3].map(() => { // two edges per road
      const bank = new THREE.Mesh(bankGeo, lambert(0xf8fbff));
      bank.scale.set(1.2, 0.5, 1);
      bank.position.set(0, 0, -ROAD_L / 2 + 15);
      this.scene.add(bank);
      return bank;
    });

    // Distant village houses (static, near the horizon)
    const houseColors = [0x8c3b3b, 0x3b5c8c, 0x2e6b55, 0x5b3a29];
    const windowMat = new THREE.MeshBasicMaterial({ color: 0xffd36b });
    for (let i = 0; i < 16; i++) {
      const side = i % 2 ? 1 : -1;
      const h = new THREE.Group();
      const w = 3 + Math.random() * 2;
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, 2.4, 3), lambert(houseColors[i % 4]));
      body.position.y = 1.2;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.8, 1.6, 4), lambert(0xf4f8fc));
      roof.position.y = 3.2; roof.rotation.y = Math.PI / 4;
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), windowMat);
      win.position.set(-side * (w / 2 + 0.01), 1.3, 0); win.rotation.y = -side * Math.PI / 2;
      const win2 = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), windowMat);
      win2.position.set(0, 1.3, 1.51);
      h.add(body, roof, win, win2);
      h.position.set(side * (16 + Math.random() * 20), 0, -60 - Math.random() * 90);
      this.scene.add(h);
    }
  }

  buildTrees() {
    const foliageA = new THREE.ConeGeometry(1.3, 2.2, 8); foliageA.translate(0, 1.9, 0);
    const foliageB = new THREE.ConeGeometry(0.95, 1.8, 8); foliageB.translate(0, 3.1, 0);
    const cap = new THREE.ConeGeometry(0.5, 0.8, 8); cap.translate(0, 3.85, 0);
    const trunk = new THREE.CylinderGeometry(0.18, 0.22, 0.9, 6); trunk.translate(0, 0.45, 0);
    this.treeParts = [
      new THREE.InstancedMesh(foliageA, lambert(C.green), TREE_COUNT),
      new THREE.InstancedMesh(foliageB, lambert(C.greenDark), TREE_COUNT),
      new THREE.InstancedMesh(cap, lambert(0xf4f8fc), TREE_COUNT),
      new THREE.InstancedMesh(trunk, lambert(0x5b3a29), TREE_COUNT),
    ];
    for (const m of this.treeParts) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(m);
    }
    this.treeInner = ROAD_W / 2 + 2;
    this.treeMiddle = 0;
    this.trees = Array.from({ length: TREE_COUNT }, (_, i) => this.placeTree({}, 12 - (i / TREE_COUNT) * TREE_SPAN));
    this.treeMatrix = new THREE.Matrix4();

    // Twinkling baubles on near trees: a few small emissive spheres per side, recycled with trees
    const baubleGeo = new THREE.SphereGeometry(0.13, 8, 6);
    this.baubles = new THREE.InstancedMesh(baubleGeo, new THREE.MeshBasicMaterial(), TREE_COUNT * 3);
    const palette = [0xe8473f, 0xf2c14e, 0x4ea8ff, 0x3dd68c].map((c) => new THREE.Color(c));
    for (let i = 0; i < TREE_COUNT * 3; i++) this.baubles.setColorAt(i, palette[i % 4]);
    this.scene.add(this.baubles);
    this.updateTrees(0, 0);
  }

  placeTree(t, z) {
    const side = Math.random() < 0.5 ? -1 : 1;
    if (this.treeMiddle > 0 && Math.random() < 0.3) t.x = (Math.random() * 2 - 1) * this.treeMiddle;
    else t.x = side * (this.treeInner + Math.random() * 14);
    t.z = z;
    t.s = 0.7 + Math.random() * 0.8;
    t.r = Math.random() * Math.PI;
    return t;
  }

  /** Trees on the left scroll with the left player, trees on the right with the right one. */
  updateTrees(dzLeft, dzRight = dzLeft) {
    const m = this.treeMatrix, q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const bm = new THREE.Matrix4();
    this.trees.forEach((t, i) => {
      t.z += t.x < 0 ? dzLeft : dzRight;
      if (t.z > 12) this.placeTree(t, t.z - TREE_SPAN);
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, t.r);
      m.compose(p.set(t.x, 0, t.z), q, s.setScalar(t.s));
      for (const part of this.treeParts) part.setMatrixAt(i, m);
      if (this.baubles) {
        for (let k = 0; k < 3; k++) {
          const a = t.r + k * 2.1;
          const y = 1.4 + k * 0.7;
          const r = 1.15 - k * 0.3;
          bm.makeTranslation(t.x + Math.cos(a) * r * t.s, y * t.s, t.z + Math.sin(a) * r * t.s);
          this.baubles.setMatrixAt(i * 3 + k, bm);
        }
      }
    });
    for (const part of this.treeParts) part.instanceMatrix.needsUpdate = true;
    if (this.baubles) this.baubles.instanceMatrix.needsUpdate = true;
  }

  buildSnow() {
    const n = 1400;
    const pos = new Float32Array(n * 3);
    this.snowSpeed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos.set([(Math.random() - 0.5) * 50, Math.random() * 16, 10 - Math.random() * 80], i * 3);
      this.snowSpeed[i] = 0.8 + Math.random() * 1.4;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dot = canvasTexture(32, 32, (c) => {
      const grad = c.createRadialGradient(16, 16, 0, 16, 16, 16);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = grad; c.fillRect(0, 0, 32, 32);
    });
    this.snow = new THREE.Points(g, new THREE.PointsMaterial({
      size: 0.18, map: dot, transparent: true, depthWrite: false, color: 0xffffff,
    }));
    this.scene.add(this.snow);
  }

  updateSnow(dt, dz) {
    const a = this.snow.geometry.attributes.position;
    const arr = a.array;
    for (let i = 0; i < this.snowSpeed.length; i++) {
      const j = i * 3;
      arr[j + 1] -= this.snowSpeed[i] * dt;
      arr[j] += Math.sin(this.time * 0.8 + i) * 0.3 * dt;
      arr[j + 2] += dz;
      if (arr[j + 1] < 0) arr[j + 1] += 16;
      if (arr[j + 2] > 10) arr[j + 2] -= 80;
    }
    a.needsUpdate = true;
  }

  // ---------- characters ----------

  /** 'santa' (player 1) or 'elf' (player 2): same rig, different outfit. */
  buildRunner(kind) {
    const elf = kind === 'elf';
    const root = new THREE.Group();
    const body = new THREE.Group(); // squash/stretch target
    root.add(body);
    const red = lambert(elf ? 0x2e8b66 : C.red), white = lambert(C.white), dark = lambert(C.dark);

    const legGeo = new THREE.CapsuleGeometry(0.15, 0.42, 4, 8);
    const bootGeo = new THREE.BoxGeometry(0.26, 0.2, 0.38);
    const legs = [-1, 1].map((side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.18, 0.78, 0);
      const leg = new THREE.Mesh(legGeo, dark); leg.position.y = -0.36;
      const boot = new THREE.Mesh(bootGeo, dark); boot.position.set(0, -0.7, -0.06);
      pivot.add(leg, boot);
      body.add(pivot);
      return pivot;
    });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.45, 6, 14), red);
    torso.position.y = 1.25; torso.scale.z = 0.9;
    const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.47, 0.14, 16), white);
    trim.position.y = 0.86;
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.13, 16), dark);
    belt.position.y = 1.08;
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.05), lambert(C.gold));
    buckle.position.set(0, 1.08, -0.41);
    body.add(torso, trim, belt, buckle);

    const armGeo = new THREE.CapsuleGeometry(0.12, 0.42, 4, 8);
    const mitten = new THREE.SphereGeometry(0.13, 10, 8);
    const arms = [-1, 1].map((side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.5, 1.55, 0);
      const arm = new THREE.Mesh(armGeo, red); arm.position.y = -0.3;
      const hand = new THREE.Mesh(mitten, lambert(elf ? C.red : C.green)); hand.position.y = -0.6;
      pivot.add(arm, hand);
      pivot.rotation.z = side * 0.25;
      body.add(pivot);
      return pivot;
    });

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), lambert(C.skin));
    head.position.y = 1.98;
    const hat = new THREE.Group();
    hat.position.y = 2.18;
    const coneH = elf ? 0.95 : 0.62;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.3, coneH, 14), elf ? lambert(C.red) : red);
    cone.position.set(0, coneH / 2, 0.08); cone.rotation.x = elf ? 0.75 : 0.55;
    const brim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.08, 8, 20), elf ? lambert(C.gold) : white);
    brim.rotation.x = Math.PI / 2;
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), elf ? lambert(C.gold) : white);
    pom.position.set(0, elf ? 0.68 : 0.52, elf ? 0.62 : 0.32);
    hat.add(cone, brim, pom);
    body.add(head, hat);

    if (elf) {
      // Pointy ears instead of a beard and sack
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.32, 8), lambert(C.skin));
        ear.position.set(side * 0.32, 2.02, 0); ear.rotation.z = -side * 1.1;
        body.add(ear);
      }
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.12, 8), lambert(C.red));
      collar.position.y = 1.7;
      body.add(collar);
      root.scale.setScalar(0.92);
    } else {
      const beard = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), white);
      beard.position.set(0, 1.86, -0.12); beard.scale.set(1.05, 1.1, 0.8);
      const sack = new THREE.Mesh(new THREE.SphereGeometry(0.45, 14, 12), lambert(C.brown));
      sack.position.set(0, 1.5, 0.45); sack.scale.set(1, 1.1, 0.75);
      const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, 0.3, 8), lambert(0x5b3a29));
      tie.position.set(0, 2.0, 0.5);
      body.add(beard, sack, tie);
    }

    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.6, 24),
      new THREE.MeshBasicMaterial({ color: 0x5a6f96, transparent: true, opacity: 0.45, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    this.scene.add(shadow);

    // Star power: a spinning golden ring of sparkles around the runner
    const aura = new THREE.Group();
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.9 });
    for (let i = 0; i < 8; i++) {
      const sp = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), sparkMat);
      const a = (i / 8) * Math.PI * 2;
      sp.position.set(Math.cos(a) * 0.85, 0.4 + (i % 2) * 1.3, Math.sin(a) * 0.85);
      aura.add(sp);
    }
    const glow = new THREE.Mesh(
      new THREE.CircleGeometry(0.95, 28),
      new THREE.MeshBasicMaterial({ color: 0xffd84a, transparent: true, opacity: 0.4, depthWrite: false }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.03;
    aura.add(glow);
    aura.visible = false;
    root.add(aura);

    return { root, body, legs, arms, hat, shadow, aura, phase: 0, squash: 0 };
  }

  makeObstacle(type) {
    const g = new THREE.Group();
    if (type === 'snowman') {
      const snow = lambert(0xffffff), dark = lambert(C.dark);
      const s1 = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), snow); s1.position.y = 0.45;
      const s2 = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), snow); s2.position.y = 1.05;
      const s3 = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), snow); s3.position.y = 1.5;
      const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.07, 8, 16), lambert(0xe8473f));
      scarf.rotation.x = Math.PI / 2; scarf.position.y = 1.3;
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 16), dark); brim.position.y = 1.72;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.32, 16), dark); top.position.y = 1.9;
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.3, 8), lambert(C.orange));
      nose.rotation.x = Math.PI / 2; nose.position.set(0, 1.5, 0.38);
      const eyeGeo = new THREE.SphereGeometry(0.04, 6, 6);
      const e1 = new THREE.Mesh(eyeGeo, dark); e1.position.set(-0.09, 1.58, 0.23);
      const e2 = new THREE.Mesh(eyeGeo, dark); e2.position.set(0.09, 1.58, 0.23);
      const stickGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.7, 5);
      const a1 = new THREE.Mesh(stickGeo, lambert(0x5b3a29)); a1.position.set(-0.55, 1.15, 0); a1.rotation.z = 1.0;
      const a2 = new THREE.Mesh(stickGeo, lambert(0x5b3a29)); a2.position.set(0.55, 1.15, 0); a2.rotation.z = -1.0;
      g.add(s1, s2, s3, scarf, brim, top, nose, e1, e2, a1, a2);
    } else if (type === 'gifts') {
      const box = (w, h, d, color, ribbon) => {
        const b = new THREE.Group();
        b.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(color)));
        const r1 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, h + 0.02, 0.12), lambert(ribbon));
        const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, h + 0.02, d + 0.02), lambert(ribbon));
        b.add(r1, r2);
        return b;
      };
      const a = box(1.1, 0.7, 0.95, C.blue, C.gold); a.position.y = 0.35;
      const b = box(0.75, 0.5, 0.7, 0xe8473f, 0xffffff); b.position.y = 0.95; b.rotation.y = 0.5;
      g.add(a, b);
    } else if (type === 'arch') {
      this.buildArch(g);
    } else if (type === 'tower') {
      // Giant stack of presents, far too tall to jump over
      const boxes = [[1.5, 1.0, 0xe8473f, C.gold], [1.3, 0.9, 0x2f9e5b, 0xffffff], [1.1, 0.8, C.blue, C.gold], [0.85, 0.6, C.gold, 0xe8473f]];
      let y = 0;
      boxes.forEach(([w, h, color, ribbon], i) => {
        const b = new THREE.Group();
        b.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, w), lambert(color)));
        b.add(new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, h + 0.02, 0.14), lambert(ribbon)));
        b.add(new THREE.Mesh(new THREE.BoxGeometry(0.14, h + 0.02, w + 0.02), lambert(ribbon)));
        b.position.y = y + h / 2;
        b.rotation.y = i % 2 ? 0.35 : -0.2;
        y += h;
        g.add(b);
      });
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), new THREE.MeshBasicMaterial({ color: 0xffe27a }));
      star.position.y = y + 0.3;
      g.add(star);
    } else {
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.4, 1.6), lambert(0xc0392b));
      base.position.y = 0.45;
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 0.2), lambert(0xc0392b));
      back.position.set(0, 0.85, -0.7);
      const runnerGeo = new THREE.BoxGeometry(0.08, 0.08, 1.9);
      const r1 = new THREE.Mesh(runnerGeo, lambert(C.gold)); r1.position.set(-0.5, 0.08, 0);
      const r2 = new THREE.Mesh(runnerGeo, lambert(C.gold)); r2.position.set(0.5, 0.08, 0);
      const strutGeo = new THREE.BoxGeometry(0.06, 0.22, 0.06);
      for (const x of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) {
        const s = new THREE.Mesh(strutGeo, lambert(C.gold)); s.position.set(x, 0.18, z); g.add(s);
      }
      g.add(base, back, r1, r2);
    }
    // Warning ring on the ground (pulses as the obstacle gets close in the player's lane):
    // gold = jump, blue = duck, red = change lane
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 0.92, 40),
      new THREE.MeshBasicMaterial({ color: type === 'arch' ? 0x4ea8ff : type === 'tower' ? 0xff5a4f : C.gold, transparent: true, opacity: 0, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    g.add(ring);
    g.userData.ring = ring;
    return g;
  }

  /** Candy-cane posts with a tinsel garland sagging across the road: duck under it. */
  buildArch(g) {
    const stripes = canvasTexture(16, 64, (c, w, h) => {
      c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#e8473f';
      for (let y = 0; y < h; y += 16) c.fillRect(0, y, w, 8);
    });
    stripes.wrapS = stripes.wrapT = THREE.RepeatWrapping;
    stripes.repeat.set(1, 3);
    const post = new THREE.CylinderGeometry(0.13, 0.13, 3, 12);
    const half = ROAD_W / 2 - 0.15;
    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(post, lambert(0xffffff, { map: stripes }));
      p.position.set(side * half, 1.5, 0);
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.13, 8, 16, Math.PI), lambert(0xffffff, { map: stripes }));
      hook.position.set(side * (half - 0.3), 3, 0);
      g.add(p, hook);
    }
    // Garland: a sagging tube from post to post, lowest point just above the duck height
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const x = -half + (2 * half * i) / 16;
      const k = x / half;
      pts.push(new THREE.Vector3(x, 1.62 + 1.0 * k * k, 0));
    }
    const garland = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.2, 8),
      lambert(0x2f9e5b, { emissive: 0x0d3a22 }),
    );
    g.add(garland);
    // Hanging baubles and lights that mark the bottom edge
    const colors = [0xe8473f, 0xf2c14e, 0x4ea8ff, 0xffffff];
    for (let i = 1; i < 16; i += 2) {
      const p = pts[i];
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshBasicMaterial({ color: colors[(i >> 1) % 4] }));
      b.position.set(p.x, p.y - 0.25, 0.05);
      g.add(b);
    }
  }

  makePickup() {
    const g = new THREE.Group();
    const colors = [0xe8473f, 0x3dd68c, 0x4ea8ff, 0xf2c14e];
    const c = colors[Math.floor(Math.random() * colors.length)];
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: 0.35 }));
    const rib = lambert(0xffffff);
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.08), rib);
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.44), rib);
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.03, 6, 12), rib);
    bow.position.y = 0.26;
    g.add(box, r1, r2, bow);
    return g;
  }

  take(pool, make) {
    const m = pool.pop() || make();
    m.visible = true;
    m.scale.setScalar(1);
    this.scene.add(m);
    return m;
  }

  release(pool, m) {
    this.scene.remove(m);
    pool.push(m);
  }

  // ---------- per-frame sync ----------

  /**
   * Draw one frame. games: one game state per player (1 or 2). events: one drained event
   * list per player. speeds: how fast each player's world scrolls this frame (0 when paused).
   */
  sync(games, dt, { running = true, events = [], speeds } = {}) {
    this.time += dt;
    const n = this.players;
    const dzs = games.map((g, i) => (running ? (speeds?.[i] ?? g.speed) * dt : 0));

    this.roads.forEach((r, i) => { r.material.map.offset.y += (dzs[i] ?? dzs[0]) / 6; });
    this.updateTrees(dzs[0], dzs[n - 1]);
    this.updateSnow(dt, dzs[0]);

    // Obstacles and pickups, keyed per player
    const seen = new Set();
    const seenP = new Set();
    games.forEach((g, pi) => {
      const x = this.lanes[pi] ?? 0;
      const v = Math.max(1, speeds?.[pi] ?? g.speed);
      const myLane = g.player.lane;
      for (const o of g.obstacles) {
        // One mesh per blocked lane; a garland is one mesh across the whole road.
        for (const lane of o.high ? [null] : o.lanes) {
          const key = pi + ':' + o.id + ':' + lane;
          seen.add(key);
          let m = this.obstacleMeshes.get(key);
          if (!m) {
            m = this.take(this.pools[o.type], () => this.makeObstacle(o.type));
            m.userData.type = o.type;
            this.obstacleMeshes.set(key, m);
          }
          m.position.set(x + (lane === null ? 0 : laneX(lane)), 0, o.z);
          const ttr = -o.z / v;
          const ring = m.userData.ring;
          if (lane === null) ring.position.x = laneX(myLane);
          const warn = (lane === null || lane === myLane) && !o.cleared && !o.hit && ttr > 0 && ttr < 1.1;
          ring.material.opacity = warn ? 0.55 + 0.45 * Math.sin(this.time * 18) : 0;
          if (o.hit) m.rotation.z = Math.min(m.rotation.z + dt * 6, 0.5);
          else m.rotation.z = 0;
        }
      }
      for (const k of g.pickups) {
        const key = pi + ':' + k.id;
        seenP.add(key);
        const kind = k.kind && k.kind !== 'gift' ? k.kind : 'pickup';
        let m = this.pickupMeshes.get(key);
        if (!m) {
          m = this.take(this.pools[kind], () => (kind === 'pickup' ? this.makePickup() : makePower(kind)));
          m.userData.pool = kind;
          this.pickupMeshes.set(key, m);
        }
        m.position.set(x + laneX(k.lane ?? 0), k.y + Math.sin(this.time * 4 + k.id) * 0.1, k.z);
        if (kind === 'pickup') m.rotation.y = this.time * 2 + k.id;
        else {
          m.children[1].rotation.y = Math.sin(this.time * 3) * 0.6;
          m.userData.halo.scale.setScalar(1 + Math.sin(this.time * 6) * 0.12);
        }
      }
    });
    for (const [key, m] of this.obstacleMeshes) {
      if (!seen.has(key)) { this.release(this.pools[m.userData.type], m); this.obstacleMeshes.delete(key); }
    }
    for (const [key, m] of this.pickupMeshes) {
      if (!seenP.has(key)) {
        this.pickupMeshes.delete(key);
        // Collected gifts pop upward before returning to the pool
        if (m.position.z > -2) this.effects.push({ m, t: 0 });
        else this.release(this.pools[m.userData.pool], m);
      }
    }
    this.effects = this.effects.filter((e) => {
      e.t += dt;
      e.m.position.y += dt * 4;
      e.m.scale.setScalar(1 + e.t * 3);
      e.m.rotation.y += dt * 10;
      if (e.t > 0.3) { this.release(this.pools[e.m.userData.pool], e.m); return false; }
      return true;
    });

    games.forEach((g, i) => this.syncRunner(i, g, dt, running && dzs[i] > 0, events[i] || [], speeds?.[i] ?? g.speed));

    // Cameras follow the jump a little and shake on hits
    this.menuView += (this.menuTarget - this.menuView) * Math.min(1, dt * 3);
    const W = window.innerWidth, H = window.innerHeight;
    const r = this.renderer;
    if (n === 1) {
      this.placeCamera(0, games[0], dt, this.menuView, W / H);
      r.setScissorTest(false);
      r.setViewport(0, 0, W, H);
      r.render(this.scene, this.camera);
    } else {
      // Split screen: player 1 on the left half, player 2 on the right
      r.setScissorTest(true);
      for (let i = 0; i < 2; i++) {
        this.placeCamera(i, games[i], dt, 0, W / 2 / H);
        r.setViewport(i * W / 2, 0, W / 2, H);
        r.setScissor(i * W / 2, 0, W / 2, H);
        r.render(this.scene, this.cameras[i]);
      }
      r.setScissorTest(false);
    }
  }

  placeCamera(i, g, dt, menu, aspect) {
    const cam = this.cameras[i];
    if (Math.abs(cam.aspect - aspect) > 1e-3) { cam.aspect = aspect; cam.updateProjectionMatrix(); }
    this.shakes[i] = Math.max(0, this.shakes[i] - dt * 2.5);
    const k = this.shakes[i] * 0.5;
    const sx = (Math.random() - 0.5) * k, sy = (Math.random() - 0.5) * k;
    // Follow half of the sideways lane movement: the side lanes stay in view without swinging
    const x = (this.lanes[i] ?? 0) + (g ? g.player.x * 0.5 : 0) - 3.2 * menu;
    const py = g ? g.player.y : 0;
    cam.position.set(this.camBase.x + x + sx, this.camBase.y - 3.8 * menu + py * 0.2 + sy, this.camBase.z - 2.5 * menu);
    cam.lookAt(this.camLook.x + x, this.camLook.y - 0.6 * menu + py * 0.25, this.camLook.z);
  }

  syncRunner(i, g, dt, running, events, speed) {
    const s = this.runners[i], p = g.player;
    s.root.position.y = p.y;
    s.root.position.x = s.shadow.position.x = (this.lanes[i] ?? 0) + p.x;
    // Lean into a lane change
    s.root.rotation.z = THREE.MathUtils.lerp(s.root.rotation.z, -(laneX(p.lane) - p.x) * 0.22, Math.min(1, dt * 14));
    s.shadow.scale.setScalar(Math.max(0.35, 1 - p.y * 0.25));
    s.shadow.material.opacity = Math.max(0.12, 0.45 - p.y * 0.12);

    if (p.onGround) {
      s.phase += dt * (running ? speed * 0.95 : 2);
      const swing = running ? 0.9 : 0.1;
      s.legs[0].rotation.x = Math.sin(s.phase) * swing;
      s.legs[1].rotation.x = -Math.sin(s.phase) * swing;
      s.arms[0].rotation.x = -Math.sin(s.phase) * swing * 0.8;
      s.arms[1].rotation.x = Math.sin(s.phase) * swing * 0.8;
      s.body.position.y = running ? Math.abs(Math.sin(s.phase)) * 0.1 : 0;
    } else {
      // Tuck legs, throw arms up
      s.legs[0].rotation.x = THREE.MathUtils.lerp(s.legs[0].rotation.x, -0.9, dt * 12);
      s.legs[1].rotation.x = THREE.MathUtils.lerp(s.legs[1].rotation.x, 0.5, dt * 12);
      s.arms[0].rotation.x = THREE.MathUtils.lerp(s.arms[0].rotation.x, -2.6, dt * 12);
      s.arms[1].rotation.x = THREE.MathUtils.lerp(s.arms[1].rotation.x, -2.6, dt * 12);
      s.body.position.y = 0;
    }
    for (const e of events) {
      if (e.type === 'land') s.squash = 1;
      if (e.type === 'jump' || e.type === 'save') s.squash = -1;
      if (e.type === 'hit') this.shakes[i] = 1;
    }
    s.squash *= Math.max(0, 1 - dt * 8);
    const k = s.squash;
    // Duck: crouch low (squashed body, lean forward, arms tucked)
    s.duck = THREE.MathUtils.lerp(s.duck || 0, p.ducking ? 1 : 0, Math.min(1, dt * 18));
    const d = s.duck;
    s.body.scale.set(1 + k * 0.15 + d * 0.12, (1 - k * 0.18) * (1 - 0.55 * d), 1 + k * 0.15 + d * 0.12);
    if (d > 0.05) {
      s.arms[0].rotation.x = THREE.MathUtils.lerp(s.arms[0].rotation.x, -1.2, d);
      s.arms[1].rotation.x = THREE.MathUtils.lerp(s.arms[1].rotation.x, -1.2, d);
    }
    // Stumble (versus) or duck: lean forward
    const lean = g.stumble > 0 ? -0.45 : -0.35 * d;
    s.body.rotation.x = THREE.MathUtils.lerp(s.body.rotation.x, lean, dt * 10);
    s.hat.rotation.x = -p.vy * 0.03;
    s.root.visible = g.invulnerable > 0 ? Math.floor(this.time * 14) % 2 === 0 : true;
    // Star: sparkles while active, blinking in the last 2 seconds
    const st = g.star || 0;
    s.aura.visible = st > 0 && (st > 2 || Math.floor(this.time * 8) % 2 === 0);
    if (s.aura.visible) s.aura.rotation.y = this.time * 4;
  }
}
