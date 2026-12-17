/**
 * The landing page's 3D hero: the residency's tower at dusk in front of the Kharghar hills. setLevel(0..1) moves the
 * camera up the tower; the higher it goes, the further the haze opens towards the hills (the "horizon" of the name).
 * Plain three.js, built from boxes and ridgelines (no model files), paused when off screen.
 */
import * as THREE from 'three';

const FLOORS = 24;
const FLOOR_H = 3.2;
const TOWER_H = FLOORS * FLOOR_H;

export interface HorizonScene { setLevel(t: number): void; dispose(): void }

// Small deterministic noise so the skyline is the same on every visit.
function rand(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

function ridge(width: number, base: number, height: number, seed: number) {
  const r = rand(seed);
  const a = r() * 6, b = r() * 6, c = r() * 6;
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, -40);
  for (let x = -width / 2; x <= width / 2; x += 4) {
    const u = x / width;
    const y = base + height * (0.55 + 0.25 * Math.sin(u * 7 + a) + 0.14 * Math.sin(u * 17 + b) + 0.06 * Math.sin(u * 41 + c));
    shape.lineTo(x, y);
  }
  shape.lineTo(width / 2, -40);
  return new THREE.ShapeGeometry(shape);
}

function tower(floors: number, w: number, d: number, litShare: number, seed: number) {
  const g = new THREE.Group();
  const h = floors * FLOOR_H;
  const plaster = new THREE.MeshStandardMaterial({ color: '#d9ddd4', roughness: 0.92 });
  const slabMat = new THREE.MeshStandardMaterial({ color: '#b9c0b5', roughness: 0.85 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), plaster);
  body.position.y = h / 2;
  g.add(body);
  const slabs = new THREE.InstancedMesh(new THREE.BoxGeometry(w + 0.7, 0.28, d + 0.7), slabMat, floors);
  const m = new THREE.Matrix4();
  for (let f = 0; f < floors; f++) slabs.setMatrixAt(f, m.makeTranslation(0, (f + 1) * FLOOR_H - 0.14, 0));
  g.add(slabs);

  // Windows on the two faces the camera sees; lit ones are sorted by floor so they can switch on from the ground up.
  const r = rand(seed);
  const lit: THREE.Matrix4[] = [];
  const dark: THREE.Matrix4[] = [];
  const front = Math.floor(w / 2.2), side = Math.floor(d / 2.2);
  for (let f = 0; f < floors; f++) {
    const y = f * FLOOR_H + FLOOR_H * 0.55;
    for (let i = 0; i < front; i++) {
      const x = -w / 2 + (i + 0.5) * (w / front);
      (r() < litShare ? lit : dark).push(new THREE.Matrix4().makeTranslation(x, y, d / 2 + 0.06));
    }
    for (let i = 0; i < side; i++) {
      const z = -d / 2 + (i + 0.5) * (d / side);
      (r() < litShare ? lit : dark).push(new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(w / 2 + 0.06, y, z));
    }
  }
  const pane = new THREE.PlaneGeometry(1.3, 1.9);
  const litMesh = new THREE.InstancedMesh(pane, new THREE.MeshBasicMaterial({ color: '#ffc56b', toneMapped: false }), lit.length);
  lit.forEach((mm, i) => litMesh.setMatrixAt(i, mm));
  const darkMesh = new THREE.InstancedMesh(pane, new THREE.MeshStandardMaterial({ color: '#27323d', roughness: 0.25, metalness: 0.4 }), dark.length);
  dark.forEach((mm, i) => darkMesh.setMatrixAt(i, mm));
  // Lit panes start at count 0 (they switch on during the intro), so three.js must not cull them on an empty bounding sphere.
  litMesh.frustumCulled = false;
  g.add(litMesh, darkMesh);

  const crown = new THREE.Mesh(new THREE.BoxGeometry(w + 1.4, 0.5, d + 1.4), new THREE.MeshBasicMaterial({ color: '#ffc56b', toneMapped: false }));
  crown.position.y = h + 0.25;
  g.add(crown);
  return { group: g, litMesh, litTotal: lit.length };
}

export function createHorizonScene(canvas: HTMLCanvasElement, { reducedMotion }: { reducedMotion: boolean }): HorizonScene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  const haze = new THREE.Color('#8a7a8f');
  scene.fog = new THREE.Fog(haze, 60, 180);

  // Dusk sky: indigo overhead, a warm band low over the hills.
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color('#141c33') }, mid: { value: new THREE.Color('#4b4566') }, low: { value: new THREE.Color('#f0a072') } },
    vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 low; varying vec3 p;
      void main(){ float h = clamp(p.y * 1.6 + 0.08, 0.0, 1.0);
        vec3 c = mix(low, mid, smoothstep(0.0, 0.35, h)); c = mix(c, top, smoothstep(0.3, 1.0, h));
        float sun = pow(max(dot(p, normalize(vec3(-0.55, 0.06, -0.83))), 0.0), 220.0);
        gl_FragColor = vec4(c + vec3(1.0, 0.78, 0.5) * sun * 1.4, 1.0); }`,
  }));
  scene.add(sky);

  // Hill ridges, nearest and darkest first.
  const ridges: [number, number, number, string, number][] = [
    [-170, 0, 20, '#27322b', 3], [-260, 4, 38, '#3e4a4a', 7], [-380, 10, 62, '#5f6680', 11], [-520, 18, 84, '#8b8aa3', 19],
  ];
  for (const [z, base, h, color, seed] of ridges) {
    const mesh = new THREE.Mesh(ridge(1600, base, h, seed), new THREE.MeshBasicMaterial({ color }));
    mesh.position.set(0, 0, z);
    scene.add(mesh);
  }

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), new THREE.MeshStandardMaterial({ color: '#1b231e', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // The neighbourhood: low buildings around the site, a few windows lit.
  const r = rand(42);
  const town = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#3a4440', roughness: 0.95 }), 160);
  const glow = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.9, 1.2), new THREE.MeshBasicMaterial({ color: '#ffcf86', toneMapped: false }), 220);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  let g = 0;
  for (let i = 0; i < 160; i++) {
    let x = 0, z = 0;
    do { x = (r() - 0.5) * 320; z = -r() * 150 + 20; } while (Math.abs(x) < 26 && z > -30);
    const h = 4 + r() * r() * 22, w = 6 + r() * 8, d = 6 + r() * 8;
    town.setMatrixAt(i, m.compose(p.set(x, h / 2, z), q.identity(), s.set(w, h, d)));
    for (let k = 0; k < 2 && g < 220; k++) if (r() < 0.6) glow.setMatrixAt(g++, m.makeTranslation(x - w / 4 + r() * w / 2, 1.5 + r() * (h - 2.5), z + d / 2 + 0.05));
  }
  glow.count = g;
  scene.add(town, glow);

  const main = tower(FLOORS, 18, 12, 0.42, 7);
  main.group.position.set(8, 0, 0);
  const wing = tower(16, 12, 10, 0.3, 13);
  wing.group.position.set(-12, 0, -16);
  scene.add(main.group, wing.group);

  // The floor the visitor is looking at: a thin gold band around the tower.
  const band = new THREE.Mesh(new THREE.BoxGeometry(18.9, 0.32, 12.9), new THREE.MeshBasicMaterial({ color: '#ffd27f', toneMapped: false, transparent: true, opacity: 0.95 }));
  band.position.x = 8;
  scene.add(band);

  scene.add(new THREE.HemisphereLight('#ffd8b4', '#20262e', 1.1));
  const sun = new THREE.DirectionalLight('#ffb27d', 1.8);
  sun.position.set(-90, 45, -40);
  scene.add(sun);
  const fill = new THREE.DirectionalLight('#9fb3ff', 0.35);
  fill.position.set(60, 30, 80);
  scene.add(fill);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.5, 2000);
  let level = 0.55, shown = reducedMotion ? 0.55 : 0.05;
  let px = 0, py = 0, tx = 0, ty = 0;
  const start = performance.now();

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  const onPointer = (e: PointerEvent) => { tx = (e.clientX / window.innerWidth - 0.5) * 2; ty = (e.clientY / window.innerHeight - 0.5) * 2; };
  if (!reducedMotion) window.addEventListener('pointermove', onPointer, { passive: true });

  let visible = true;
  const io = new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; if (visible) loop(); });
  io.observe(canvas);

  let raf = 0;
  const target = new THREE.Vector3();
  function frame(now: number) {
    const k = reducedMotion ? 1 : 0.06;
    shown += (level - shown) * k;
    px += (tx - px) * 0.05; py += (ty - py) * 0.05;
    const narrow = camera.aspect < 1;
    const y = 4 + shown * (TOWER_H - 4);
    // The tower sits in the right third on wide screens, centred on phones; the text keeps the left.
    camera.position.set((narrow ? 26 : 62) + px * 5, y + 4 - py * 2, (narrow ? 150 : 118));
    target.set(narrow ? -10 : -14, y - 6 + shown * 10, 0);
    camera.lookAt(target);
    const fog = scene.fog as THREE.Fog;
    fog.near = 40 + shown * 140; fog.far = 170 + shown * 620;
    band.position.y = Math.min(FLOORS - 1, Math.round(shown * (FLOORS - 1))) * FLOOR_H + FLOOR_H * 0.55;
    // Windows switch on from the ground up during the first two seconds.
    const t = reducedMotion ? 1 : Math.min(1, (now - start) / 2200);
    main.litMesh.count = Math.round(main.litTotal * t);
    wing.litMesh.count = Math.round(wing.litTotal * t);
    renderer.render(scene, camera);
  }
  function loop() {
    cancelAnimationFrame(raf);
    const tick = (now: number) => {
      if (!visible || document.hidden) return;
      frame(now);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  const onVis = () => { if (!document.hidden) loop(); };
  document.addEventListener('visibilitychange', onVis);
  loop();

  return {
    setLevel(t) { level = Math.min(1, Math.max(0, t)); if (reducedMotion) frame(performance.now()); },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect();
      window.removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVis);
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose());
      });
      renderer.dispose();
    },
  };
}
