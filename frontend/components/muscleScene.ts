import { AmbientLight, BufferAttribute, BufferGeometry, Color, DirectionalLight, DoubleSide, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Raycaster, Scene, SphereGeometry, Vector2, WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { REGION_MESHES } from '../lib/muscleRegions';
import { buildAt, shapeMuscle } from '../lib/muscleShape';

export type Paint = { slug: string; color: string; side: 'left' | 'right' | null };
type Body = { geometry: BufferGeometry; shade: Float32Array; /** Region per vertex: an index into `slugs`, or -1. */ region: Int16Array; slugs: string[]; height: number };

const MODEL = '/models/muscles.glb', CACHE = 'physiquequest-models-v1';
const REST = '#d6cdbd', PLAIN = '#e9e2d5';
const HALF_TURN = Math.PI, TAP_PX = 8;

/** The model is saved on the phone after the first load, so the body also opens offline. */
async function modelBytes() {
  const cache = await globalThis.caches?.open(CACHE).catch(() => null);
  const saved = await cache?.match(MODEL);
  if (saved) return saved.arrayBuffer();
  const response = await fetch(MODEL, { credentials: 'omit' });
  if (!response.ok) throw new Error('Model unavailable');
  await cache?.put(MODEL, response.clone()).catch(() => {});
  return response.arrayBuffer();
}

/** Fine lines along each muscle, faded out where they would be smaller than a pixel. */
function fibreShader(shader: { vertexShader: string; fragmentShader: string }) {
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float fibre; varying float vFibre;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFibre = fibre;');
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
varying float vFibre;
float hash1(float n) { return fract(sin(n * 91.345) * 47453.545); }
float line1(float x) { float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(hash1(i), hash1(i + 1.), f); }
float strands(float u) { float c = u * 760., w = fwidth(c), a = 1. - smoothstep(.35, 1.1, w), b = 1. - smoothstep(.35, 1.1, w * 2.6); return .5 + (line1(c) - .5) * a * .7 + (line1(c * 2.6) - .5) * b * .4; }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
float strand = vFibre > -5. ? strands(vFibre) : .5;
diffuseColor.rgb *= .56 + .88 * strand;`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (vFibre > -5.) { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
  vec3 slope = sign(det) * (dFdx(strand) * r1 + dFdy(strand) * r2) * .0022; normal = normalize(abs(det) * normal - slope); }`);
}

/** The head's right half is inside out in the model, so its left half stands in for both. */
function mirrored(geometry: BufferGeometry) {
  const x = geometry.attributes.position, old = geometry.index!, kept: number[] = [];
  for (let k = 0; k < old.count; k += 3) { const face = [0, 1, 2].map(corner => old.getX(k + corner)); if (face.reduce((sum, at) => sum + x.getX(at), 0) >= 0) kept.push(...face); }
  // The cut edge is pulled onto the middle, so the halves meet.
  geometry.computeBoundingBox();
  const edge = geometry.boundingBox!.max.x * .06;
  for (const at of kept) if (x.getX(at) < edge) { x.setX(at, 0); geometry.attributes.normal.setX(at, 0); }
  geometry.setIndex(kept);
  const other = geometry.clone().scale(-1, 1, 1);
  other.setIndex(kept.map((_, k) => kept[k % 3 === 0 ? k : k % 3 === 1 ? k + 1 : k - 1]));
  return [geometry, other];
}

/** All meshes joined into one, so the whole body is a single draw. */
async function loadBody(): Promise<Body> {
  const { scene } = await new GLTFLoader().parseAsync(await modelBytes(), '');
  scene.updateMatrixWorld(true);
  const slugs = Object.keys(REGION_MESHES);
  const pieces: { geometry: BufferGeometry; region: number; name: string }[] = [];
  for (const node of scene.children) {
    // The skeleton of the hands and feet hides under their skin.
    if (node.name === 'context_bone') continue;
    const region = slugs.findIndex(slug => REGION_MESHES[slug].includes(node.name));
    node.traverse(item => {
      if (!(item as Mesh).isMesh) return;
      const geometry = (item as Mesh).geometry.clone().applyMatrix4(item.matrixWorld);
      for (const piece of node.name === 'body_context' ? mirrored(geometry) : [geometry]) pieces.push({ geometry: piece, region, name: node.name });
    });
  }
  const vertices = pieces.reduce((sum, piece) => sum + piece.geometry.attributes.position.count, 0), corners = pieces.reduce((sum, piece) => sum + piece.geometry.index!.count, 0);
  const fibres = new Float32Array(vertices);
  const position = new Float32Array(vertices * 3), normal = new Float32Array(vertices * 3), shade = new Float32Array(vertices), region = new Int16Array(vertices), index = new Uint32Array(corners);
  const reach = pieces.map(({ geometry }) => { geometry.computeBoundingBox(); return geometry.boundingBox!; });
  const floor = Math.min(...reach.map(box => box.min.y)), tall = Math.max(...reach.map(box => box.max.y)) - floor;
  let v = 0, i = 0;
  for (const { geometry, region: id, name } of pieces) {
    const { position: p, normal: n, color: c } = geometry.attributes;
    for (let k = 0; k < p.count; k++) {
      position.set([p.getX(k), p.getY(k), p.getZ(k)], (v + k) * 3);
      normal.set([n.getX(k), n.getY(k), n.getZ(k)], (v + k) * 3);
      shade[v + k] = c ? (c.getX(k) + c.getY(k) + c.getZ(k)) / 3 : 1;
      region[v + k] = id;
    }
    if (id >= 0) {
      const { fibre, groove } = shapeMuscle({ position: position.subarray(v * 3, (v + p.count) * 3), normal: normal.subarray(v * 3, (v + p.count) * 3) }, slugs[id], name, tall);
      for (let k = 0; k < p.count; k++) { fibres[v + k] = fibre[k]; shade[v + k] *= groove[k]; }
    } else { fibres.fill(-9, v, v + p.count); for (let k = v; k < v + p.count; k++) shade[k] = .82 + .18 * shade[k]; }
    for (let k = 0; k < geometry.index!.count; k++) index[i + k] = geometry.index!.getX(k) + v;
    v += p.count; i += geometry.index!.count;
    geometry.dispose();
  }
  for (let k = 0; k < vertices; k++) {
    const [wide, deep] = buildAt((position[k * 3 + 1] - floor) / tall - .5);
    position[k * 3] *= wide; position[k * 3 + 2] *= deep;
    // Deeper creases between the muscles.
    shade[k] **= 1.5;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('fibre', new BufferAttribute(fibres, 1));
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!, height = box.max.y - box.min.y;
  geometry.translate(-(box.max.x + box.min.x) / 2, -(box.max.y + box.min.y) / 2, -(box.max.z + box.min.z) / 2);
  return { geometry, shade, region, slugs, height };
}
let body: Promise<Body> | undefined;

export async function muscleScene(canvas: HTMLCanvasElement, events: { onPick: (slug: string) => void; onTurn: (side: 'front' | 'back') => void; onLost: () => void }) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });
  let model: Body;
  try { model = await (body ??= loadBody()); }
  catch (error) { body = undefined; renderer.dispose(); throw error; }

  // Each view paints its own colours on the shared shape.
  const geometry = new BufferGeometry();
  for (const name of ['position', 'normal', 'fibre']) geometry.setAttribute(name, model.geometry.getAttribute(name));
  geometry.setIndex(model.geometry.index);
  const colors = new BufferAttribute(new Float32Array(model.shade.length * 3), 3);
  geometry.setAttribute('color', colors);
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: .62, metalness: 0, /* Gaps between muscles show the far side, not the page. */ side: DoubleSide });
  const mesh = new Mesh(geometry, material);
  material.onBeforeCompile = fibreShader;
  // Closes the slits between the muscles of the trunk.
  const core = new Mesh(new SphereGeometry(1, 20, 14), new MeshBasicMaterial({ color: '#7d7666' }));
  core.scale.set(.052, .15, .026).multiplyScalar(model.height); core.position.y = .16 * model.height;
  const hips = new Mesh(core.geometry, core.material);
  hips.scale.set(.05, .045, .032).multiplyScalar(model.height); hips.position.y = .035 * model.height;
  mesh.add(core, hips);
  const scene = new Scene();
  scene.add(mesh, new AmbientLight('#fff', .45), new HemisphereLight('#fffdf6', '#b9ae9a', 1.3));
  const key = new DirectionalLight('#fff', 2.05), rim = new DirectionalLight('#fff', .6);
  key.position.set(-1.2, 1.6, 2.4); rim.position.set(2.2, .8, -1.4);
  scene.add(key, rim);
  const camera = new PerspectiveCamera(22, 1, .1, 100);

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let angle = 0, speed = 0, target: number | null = null, frame = 0, side: 'front' | 'back' = 'front', gone = false;
  const draw = () => { mesh.rotation.y = angle; renderer.render(scene, camera); };
  const facing = () => { const next = Math.cos(angle) >= 0 ? 'front' : 'back'; if (next !== side) { side = next; events.onTurn(side); } };
  // Frames run only while something moves.
  let last = 0;
  const tick = (now: number) => {
    // Steps of a 60 Hz screen, so slow phones turn as fast as quick ones.
    const steps = last ? Math.min(6, (now - last) / 16.7) : 1;
    frame = 0; last = now;
    if (gone) return;
    if (target !== null) { const rest = target - angle; angle += rest * (1 - .84 ** steps); if (Math.abs(rest) < .004) { angle = target; target = null; } }
    else if (!drag) { angle += speed * steps; speed *= .94 ** steps; if (Math.abs(speed) < .0008) speed = 0; }
    facing(); draw();
    if (target !== null || speed && !drag) wake(); else last = 0;
  };
  const wake = () => { frame ||= requestAnimationFrame(tick); };

  const resize = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.position.z = model.height * 1.06 / 2 / Math.tan(camera.fov * Math.PI / 360);
    camera.updateProjectionMatrix();
    draw();
  });
  resize.observe(canvas);

  let drag: { id: number; x: number; from: number; moved: number } | null = null;
  const down = (event: PointerEvent) => { drag = { id: event.pointerId, x: event.clientX, from: event.clientX, moved: 0 }; speed = 0; target = null; canvas.setPointerCapture(event.pointerId); };
  const move = (event: PointerEvent) => {
    if (drag?.id !== event.pointerId) return;
    speed = (event.clientX - drag.x) * .011; drag.x = event.clientX; drag.moved = Math.max(drag.moved, Math.abs(event.clientX - drag.from));
    angle += speed; wake();
  };
  const up = (event: PointerEvent) => {
    if (drag?.id !== event.pointerId) return;
    const tapped = drag.moved < TAP_PX && event.type === 'pointerup';
    drag = null;
    if (still || tapped) speed = 0;
    if (tapped) {
      const box = canvas.getBoundingClientRect(), ray = new Raycaster();
      ray.setFromCamera(new Vector2((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - box.top) / box.height * 2), camera);
      const hit = ray.intersectObject(mesh, false)[0], id = hit?.face ? model.region[hit.face.a] : -1;
      events.onPick(id >= 0 ? model.slugs[id] : '');
    }
    wake();
  };
  const lost = (event: Event) => { event.preventDefault(); events.onLost(); };
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('webglcontextlost', lost);

  return {
    paint(parts: Paint[]) {
      const rest = new Color(REST), plain = new Color(PLAIN), x = model.geometry.getAttribute('position');
      const tones = parts.map(part => ({ ...part, tone: new Color(part.color), id: model.slugs.indexOf(part.slug) }));
      for (let k = 0; k < model.shade.length; k++) {
        const id = model.region[k];
        // The body faces the viewer, so the person's left is on the positive side.
        const tone = id < 0 ? plain : tones.find(part => part.id === id && (!part.side || (part.side === 'left') === x.getX(k) > 0))?.tone ?? rest;
        colors.setXYZ(k, tone.r * model.shade[k], tone.g * model.shade[k], tone.b * model.shade[k]);
      }
      colors.needsUpdate = true;
      draw();
    },
    /** Turns the short way round. */
    face(next: 'front' | 'back', jump = false) {
      const turns = Math.round((angle - (next === 'back' ? HALF_TURN : 0)) / (2 * HALF_TURN));
      const goal = turns * 2 * HALF_TURN + (next === 'back' ? HALF_TURN : 0);
      speed = 0;
      if (jump || still) { target = null; angle = goal; facing(); draw(); } else { target = goal; wake(); }
    },
    turn(by: number) { target = (target ?? angle) + by; if (still) { angle = target; target = null; } wake(); },
    dispose() {
      gone = true; cancelAnimationFrame(frame); resize.disconnect();
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('webglcontextlost', lost);
      geometry.dispose(); material.dispose(); core.geometry.dispose(); core.material.dispose(); renderer.dispose();
    },
  };
}
