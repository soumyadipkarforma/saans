import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  DirectionalLight,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Shape,
  ShapeGeometry,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector2,
} from 'three';
import { EASE, freeAll, rand, tint, type Part } from './cityKit';

const SMOG = 900;

// A dome with a vertical gradient: deep sky overhead, the band's haze colour at the horizon.
export function sky(): Part {
  const uTop = { value: new Color() };
  const uHorizon = { value: new Color() };
  const geometry = new SphereGeometry(160, 32, 16);
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: { uTop, uHorizon },
    vertexShader: /* glsl */ `varying float vY; void main() { vY = normalize(position).y;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `uniform vec3 uTop; uniform vec3 uHorizon; varying float vY;
      void main() { gl_FragColor = vec4(mix(uHorizon, uTop, smoothstep(0.0, 0.55, vY)), 1.0); }`,
  });
  const object = new Mesh(geometry, material);
  return {
    object,
    update: (look) => {
      uTop.value.lerp(tint.set(look.skyTop), EASE);
      uHorizon.value.lerp(tint.set(look.horizon), EASE);
    },
    dispose: freeAll(geometry, material),
  };
}

// The far city: three stepped skyline silhouettes that fade into the haze with distance.
export function skyline(): Part {
  const group = new Group();
  const layers = [-70, -95, -120].map((z, layer) => {
    const pts: [number, number][] = [[-160, -2]];
    for (let x = -160, i = 0; x < 160; i++) {
      const w = 3 + rand(i, layer + 1) * 6;
      const h = 4 + rand(i, layer + 4) * (14 - layer * 2) + (rand(i, 9) > 0.92 ? 12 : 0);
      pts.push([x, h], [x + w, h]);
      x += w;
    }
    pts.push([160, -2]);
    const geometry = new ShapeGeometry(new Shape(pts.map(([x, y]) => new Vector2(x, y))));
    const material = new MeshBasicMaterial({ color: '#7d8a99' });
    const mesh = new Mesh(geometry, material);
    mesh.position.z = z;
    group.add(mesh);
    return { geometry, material, layer };
  });
  return {
    object: group,
    update: (look) => {
      layers.forEach(({ material, layer }) => {
        // Nearer layers are darker; all sit in the horizon colour so they read as haze-softened.
        material.color.lerp(tint.set(look.horizon).multiplyScalar(0.55 + layer * 0.15), EASE);
      });
    },
    dispose: freeAll(...layers.flatMap((l) => [l.geometry, l.material])),
  };
}

// Grass, the street with its lane marks, and a small park pond that mirrors the sky.
export function ground(): Part {
  const group = new Group();
  const grassGeo = new PlaneGeometry(260, 260).rotateX(-Math.PI / 2);
  const grass = new MeshLambertMaterial({ color: '#5d9a4a' });
  const roadGeo = new PlaneGeometry(5, 220).rotateX(-Math.PI / 2).translate(0, 0.02, -60);
  const road = new MeshLambertMaterial({ color: '#4a4d52' });
  const dashGeo = new PlaneGeometry(0.18, 1.6).rotateX(-Math.PI / 2);
  const dashMat = new MeshBasicMaterial({ color: '#e9e4d4' });
  const dashes = new InstancedMesh(dashGeo, dashMat, 60);
  const dummy = new Object3D();
  for (let i = 0; i < 60; i++) {
    dummy.position.set(0, 0.03, 30 - i * 3.6);
    dummy.updateMatrix();
    dashes.setMatrixAt(i, dummy.matrix);
  }
  const pondGeo = new CircleGeometry(3.2, 40).rotateX(-Math.PI / 2).translate(-9, 0.04, -4);
  const pond = new MeshLambertMaterial({ color: '#6fb6d8' });
  group.add(new Mesh(grassGeo, grass), new Mesh(roadGeo, road), dashes, new Mesh(pondGeo, pond));
  return {
    object: group,
    update: (look) => {
      grass.color.lerp(tint.set(look.grass), EASE);
      pond.color.lerp(tint.set(look.skyTop).lerp(new Color(look.horizon), 0.4), EASE);
    },
    dispose: freeAll(grassGeo, grass, roadGeo, road, dashGeo, dashMat, pondGeo, pond),
  };
}

// The haze itself: soft particles hanging over the street, thicker and browner in bad air.
export function smog(dot: CanvasTexture): Part {
  const positions = new Float32Array(SMOG * 3);
  for (let i = 0; i < SMOG; i++) {
    positions[i * 3] = (rand(i, 9) - 0.5) * 60;
    positions[i * 3 + 1] = rand(i, 10) * 10;
    positions[i * 3 + 2] = 30 - rand(i, 11) * 110;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  const material = new PointsMaterial({
    map: dot,
    size: 0.7,
    transparent: true,
    opacity: 0.1,
    depthWrite: false,
    color: '#a99582',
  });
  const object = new Points(geometry, material);
  return {
    object,
    update: (look, t) => {
      material.opacity += (look.haze * 0.55 - material.opacity) * EASE;
      material.color.lerp(tint.set(look.horizon), EASE);
      object.position.x = Math.sin(t * 0.05) * 2;
    },
    dispose: freeAll(geometry, material),
  };
}

// The sun: a glowing disc that dims and reddens with smog, and the light it casts.
export function sun(dot: CanvasTexture): Part & { light: DirectionalLight } {
  const group = new Group();
  const glowMat = new SpriteMaterial({
    map: dot,
    color: '#fff4d6',
    blending: AdditiveBlending,
    fog: false,
  });
  const glow = new Sprite(glowMat);
  glow.scale.setScalar(26);
  const discMat = new SpriteMaterial({ map: dot, color: '#ffffff', fog: false });
  const disc = new Sprite(discMat);
  disc.scale.setScalar(7);
  group.add(glow, disc);
  group.position.set(-30, 34, -110);
  const light = new DirectionalLight('#fff4d6', 2.4);
  light.position.set(-12, 16, -8);
  return {
    object: group,
    light,
    update: (look) => {
      glowMat.color.lerp(tint.set(look.sun), EASE);
      discMat.color.lerp(tint.set(look.sun), EASE);
      light.color.lerp(tint, EASE);
      light.intensity += (look.sunPower - light.intensity) * EASE;
    },
    dispose: freeAll(glowMat, discMat),
  };
}
