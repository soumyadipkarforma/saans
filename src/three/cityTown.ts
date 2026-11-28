import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
} from 'three';
import { EASE, freeAll, rand, tint, type Part } from './cityKit';

const HOUSES = 28;
const TREES = 40;
const BIRDS = 7;

// Two rows of homes with gable roofs and windows. Worse air lights more windows: people stay in.
export function houses(): Part {
  const group = new Group();
  const bodyGeo = new BoxGeometry(1, 1, 1);
  const bodyMat = new MeshLambertMaterial({ color: '#ffffff' });
  // A triangular prism lying along x with its ridge up: base 1 wide, 0.75 tall, centred on its base.
  const roofGeo = new CylinderGeometry(0.577, 0.577, 1, 3)
    .rotateZ(Math.PI / 2)
    .rotateX(-Math.PI / 2)
    .translate(0, 0.289, 0);
  const roofMat = new MeshLambertMaterial({ color: '#a4543a' });
  const windowGeo = new PlaneGeometry(0.34, 0.42);
  const windowMat = new MeshBasicMaterial({ color: '#ffd28a', transparent: true, opacity: 0.2 });
  const bodies = new InstancedMesh(bodyGeo, bodyMat, HOUSES);
  const roofs = new InstancedMesh(roofGeo, roofMat, HOUSES);
  const windows = new InstancedMesh(windowGeo, windowMat, HOUSES * 6);
  const dummy = new Object3D();
  for (let i = 0; i < HOUSES; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const w = 3 + rand(i, 1) * 2;
    const h = 2.4 + rand(i, 2) * (i % 5 === 0 ? 6 : 2.2);
    const x = side * (6.5 + rand(i, 3) * 3);
    const z = 26 - Math.floor(i / 2) * 7.5 - rand(i, 4) * 2;
    dummy.position.set(x, h / 2, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(w, h, 3.4);
    dummy.updateMatrix();
    bodies.setMatrixAt(i, dummy.matrix);
    bodies.setColorAt(i, tint.setHSL(0.07 + rand(i, 5) * 0.1, 0.32, 0.7 + rand(i, 6) * 0.14));
    dummy.position.set(x, h, z);
    dummy.scale.set(w * 1.06, 1.3, 3.8);
    dummy.updateMatrix();
    roofs.setMatrixAt(i, dummy.matrix);
    for (let k = 0; k < 6; k++) {
      const row = Math.floor(k / 3);
      dummy.position.set(x - side * 1.72, 0.9 + row * 1.05, z - 1 + (k % 3));
      dummy.rotation.set(0, side * (Math.PI / 2) * -1, 0);
      dummy.scale.setScalar(row * 1.05 + 0.9 < h - 0.3 ? 1 : 0);
      dummy.updateMatrix();
      windows.setMatrixAt(i * 6 + k, dummy.matrix);
    }
  }
  group.add(bodies, roofs, windows);
  return {
    object: group,
    update: (look) => {
      windowMat.opacity += (0.12 + look.windows * 0.88 - windowMat.opacity) * EASE;
    },
    dispose: freeAll(bodyGeo, bodyMat, roofGeo, roofMat, windowGeo, windowMat),
  };
}

// Low-poly trees along the pavements and around the pond; leaves dull as the air worsens.
export function trees(): Part {
  const group = new Group();
  const trunkGeo = new CylinderGeometry(0.12, 0.17, 1, 6);
  const trunkMat = new MeshLambertMaterial({ color: '#6b4f35' });
  const crownGeo = new IcosahedronGeometry(0.95, 0);
  const crownMat = new MeshLambertMaterial({ color: '#3f9d4b', flatShading: true });
  const trunks = new InstancedMesh(trunkGeo, trunkMat, TREES);
  const crowns = new InstancedMesh(crownGeo, crownMat, TREES);
  const dummy = new Object3D();
  for (let i = 0; i < TREES; i++) {
    const nearPond = i < 8;
    const side = i % 2 === 0 ? -1 : 1;
    const x = nearPond ? -9 + Math.cos(i) * 4.6 : side * (3.6 + rand(i, 7) * 1.2);
    const z = nearPond ? -4 + Math.sin(i) * 4.6 : 28 - (i - 8) * 3.4;
    const s = 0.8 + rand(i, 8) * 0.7;
    dummy.position.set(x, 0.5 * s, z);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x, 1.5 * s, z);
    dummy.scale.set(s, s * 1.15, s);
    dummy.updateMatrix();
    crowns.setMatrixAt(i, dummy.matrix);
  }
  group.add(trunks, crowns);
  return {
    object: group,
    update: (look, t) => {
      crownMat.color.lerp(tint.set(look.leaves), EASE);
      crowns.rotation.z = Math.sin(t * 0.7) * 0.003;
    },
    dispose: freeAll(trunkGeo, trunkMat, crownGeo, crownMat),
  };
}

// A few birds wheeling over the park. They thin out and leave as the air gets worse.
export function birds(): Part {
  const group = new Group();
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(
      new Float32Array([-0.5, 0.12, 0, 0, 0, 0, 0, 0, 0.08, 0.5, 0.12, 0, 0, 0, 0, 0, 0, 0.08]),
      3,
    ),
  );
  const material = new MeshBasicMaterial({ color: '#2b2f36', side: DoubleSide, transparent: true });
  const flock = Array.from({ length: BIRDS }, (_, i) => {
    const bird = new Mesh(geometry, material);
    bird.scale.setScalar(0.9 + rand(i, 12) * 0.5);
    group.add(bird);
    return bird;
  });
  return {
    object: group,
    update: (look, t) => {
      material.opacity += (look.birds * 0.85 - material.opacity) * EASE;
      group.visible = material.opacity > 0.02;
      flock.forEach((bird, i) => {
        const a = t * 0.12 + i * 0.6;
        bird.position.set(
          Math.cos(a) * (14 + i),
          13 + Math.sin(t * 0.5 + i) * 1.2,
          -12 + Math.sin(a) * 10,
        );
        bird.rotation.y = -a;
        bird.scale.y = 0.6 + Math.abs(Math.sin(t * 6 + i)) * 0.6;
      });
    },
    dispose: freeAll(geometry, material),
  };
}
