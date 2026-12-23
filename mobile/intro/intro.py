"""Step 2 of the intro: the 3D scene. Everything is built here; there is no .blend file and nothing is downloaded.

blender -b --factory-startup -P mobile/intro/intro.py -- --out output/intro/frames [--frames 0-156,167-192] [--scale 100] [--samples 96] [--only ring]

Unit: the grey disc of the logo has radius 1. The post stands along Z, which is up; the first and last shots look straight down on it.
The story, in seconds: the app icon (0) is a medal; it is tossed like a coin; three plates drop on (HITS); the medal comes back,
threads on and locks upright (LOCK); the ring lights; the shot stands still from HOLD to GO, where the app may wait; then into daylight (END).
"""
import math, os, random, sys
import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector

FPS, HITS, LOCK, HOLD, GO, END = 60, (.66, .94, 1.20), 1.98, 2.60, 2.78, 3.22
FRAMES = round(END * FPS)
HERE = os.path.dirname(os.path.abspath(__file__)); DATA = os.path.join(HERE, '../../output/intro')
args = dict(zip([a[2:] for a in sys.argv[sys.argv.index('--') + 1::2]], sys.argv[sys.argv.index('--') + 2::2]))
START_RADIUS = 288 / 1080                    # the medal in the phone's start icon: 192 of 360 dp wide

# ---------- small tools ----------
clamp = lambda x, a=0., b=1.: max(a, min(b, x))
def smooth(x, a=0., b=1.): x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x)
def ease_out(x, power=3): return 1 - (1 - clamp(x)) ** power
def ease_in(x, power=2): return clamp(x) ** power
def ease(x): x = clamp(x); return 4 * x ** 3 if x < .5 else 1 - (-2 * x + 2) ** 3 / 2
def mix(a, b, x): return a + (b - a) * x
def rgb(code): return tuple((c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4) for c in (int(code[i:i + 2], 16) / 255 for i in (1, 3, 5))) + (1.,)

scene = bpy.context.scene
for thing in list(bpy.data.objects): bpy.data.objects.remove(thing)
def add(name, data, parent=None):
    thing = bpy.data.objects.new(name, data); scene.collection.objects.link(thing); thing.parent = parent; return thing
def empty(name, parent=None): return add(name, None, parent)
def mesh(name, verts, faces, material, angle=32, parent=None):
    m = bpy.data.meshes.new(name); m.from_pydata(verts, [], faces); m.update()
    m.materials.append(material); m.shade_smooth(); m.set_sharp_from_angle(angle=math.radians(angle)); return add(name, m, parent)

def rounded(points, radius=.02, steps=4):
    """Rounds the corners of a closed outline of (radius from the axis, z)."""
    out = []
    for i, p in enumerate(points):
        p, a, b = Vector(p), Vector(points[i - 1]), Vector(points[(i + 1) % len(points)])
        cut = min(radius, (a - p).length * .45, (b - p).length * .45)
        a, b = p + (a - p).normalized() * cut, p + (b - p).normalized() * cut
        out += [tuple(a.lerp(p, t).lerp(p.lerp(b, t), t)) for t in (k / steps for k in range(steps + 1))]
    return out
def lathe(name, outline, material, parts=256, wave=None, parent=None, **more):
    """Turns a closed outline around the axis. wave(angle) shifts the radius, for a knurled edge."""
    n, verts, faces = len(outline), [], []
    for i in range(parts):
        t = 2 * math.pi * i / parts
        for r, z in outline:
            k = r + (wave(i) if wave and r > .93 * max(q[0] for q in outline) else 0)
            verts.append((k * math.cos(t), k * math.sin(t), z))
        j = (i + 1) % parts
        faces += [(i * n + k, j * n + k, j * n + (k + 1) % n, i * n + (k + 1) % n) for k in range(n)]
    return mesh(name, verts, faces, material, parent=parent, **more)

def material(name, **values):
    m = bpy.data.materials.new(name); m.use_nodes = True
    shader = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    for key, value in values.items(): shader.inputs[key.replace('_', ' ')].default_value = value
    return m, m.node_tree, shader
def node(tree, kind, inputs=None, **props):
    n = tree.nodes.new(kind)
    for key, value in props.items(): setattr(n, key, value)
    for key, value in (inputs or {}).items():
        if hasattr(value, 'links') or isinstance(value, bpy.types.NodeSocket): tree.links.new(value, n.inputs[key])
        else: n.inputs[key].default_value = value
    return n
def bump(tree, shader, scale, strength, detail=6., distance=.01, stretch=None, coat=False):
    where = node(tree, 'ShaderNodeTexCoord').outputs['Object']
    if stretch: where = node(tree, 'ShaderNodeMapping', {'Vector': where, 'Scale': stretch}).outputs[0]
    noise = node(tree, 'ShaderNodeTexNoise', {'Vector': where, 'Scale': scale, 'Detail': detail, 'Roughness': .6})
    out = node(tree, 'ShaderNodeBump', {'Height': noise.outputs[0], 'Strength': strength, 'Distance': distance}).outputs[0]
    tree.links.new(out, shader.inputs['Normal'])
    return noise.outputs[0]

# ---------- materials ----------
def steel(name, colour=(.62, .63, .64, 1), rough=.22, turned=.0, scratches=.05):
    m, tree, shader = material(name, Base_Color=colour, Metallic=1., Roughness=rough, Anisotropic=turned)
    if turned: tree.links.new(node(tree, 'ShaderNodeTangent', direction_type='RADIAL', axis='Z').outputs[0], shader.inputs['Tangent'])
    if scratches: bump(tree, shader, 90, scratches, distance=.004)
    return m
def rubber(name, colour, rough=.62):
    m, tree, shader = material(name, Base_Color=colour, Roughness=rough, Specular_IOR_Level=.38)
    grain = bump(tree, shader, 55, .28, detail=9, distance=.012)
    # Chalk and wear: a little lighter and rougher in patches.
    where = node(tree, 'ShaderNodeTexCoord').outputs['Object']
    dust = node(tree, 'ShaderNodeTexNoise', {'Vector': where, 'Scale': 5.5, 'Detail': 10., 'Roughness': .78}).outputs[0]
    patch = node(tree, 'ShaderNodeMapRange', {'Value': dust, 'From Min': .55, 'From Max': .85, 'To Min': 0., 'To Max': .09}).outputs[0]
    blend = node(tree, 'ShaderNodeMix', data_type='RGBA'); blend.inputs[6].default_value = colour; blend.inputs[7].default_value = (.62, .63, .6, 1)
    tree.links.new(patch, blend.inputs[0]); tree.links.new(blend.outputs[2], shader.inputs['Base Color'])
    return m
STEEL = steel('steel', rough=.2, turned=.55)
POLISHED = steel('polished', (.72, .73, .73, 1), .1, scratches=.02)
DARK = steel('dark steel', (.2, .21, .22, 1), .34, turned=.4)
BLACK, GREEN = rubber('black rubber', (.012, .013, .014, 1)), rubber('green rubber', (.004, .052, .029, 1), .5)
PRINT = rubber('raised letters', (.72, .7, .62, 1), .42)
LIME = rubber('lime line', (.42, .70, .05, 1), .45)
CHALK, _, _ = material('chalk', Base_Color=(.9, .9, .87, 1), Roughness=.9)

def face_material():
    """One surface for the whole medal. Masks from relief.npz choose enamel, silver, polished skin or steel edges.
    REAL goes from 0, the flat colours of the app icon, to 1, the real thing."""
    global REAL
    m, tree, shader = material('medal face', Coat_Roughness=.03, Coat_IOR=1.5)
    read = lambda name: node(tree, 'ShaderNodeAttribute', attribute_name=name).outputs['Fac']
    green, edge, disc, skin = read('green'), read('steel'), read('disc'), read('skin'); REAL = node(tree, 'ShaderNodeValue').outputs[0]
    def blend(share, a, b, colour=False):
        n = node(tree, 'ShaderNodeMix', data_type='RGBA' if colour else 'FLOAT'); ia, ib, out = (6, 7, 2) if colour else (2, 3, 0)
        for value, slot in ((a, ia), (b, ib), (share, 0)):
            if isinstance(value, bpy.types.NodeSocket): tree.links.new(value, n.inputs[slot])
            else: n.inputs[slot].default_value = value
        return n.outputs[out]
    def layers(first, *steps, colour=False):
        for mask, over in steps: first = blend(mask, first, over, colour)
        return first
    def when_real(flat, *steps, colour=False): return blend(REAL, flat, layers(*steps, colour=colour), colour)
    link = lambda out, name: tree.links.new(out, shader.inputs[name])
    icon = layers(rgb('#ffffff'), (disc, rgb('#d1d2ce')), (green, rgb('#1b512d')), colour=True)
    link(when_real(icon, (.80, .79, .74, 1), (disc, (.56, .575, .57, 1)), (skin, (.70, .71, .70, 1)), (green, (.0045, .078, .032, 1)), (edge, (.78, .79, .78, 1)), colour=True), 'Base Color')
    link(when_real(0., 0., (disc, 1.), (skin, 1.), (green, 0.), (edge, 1.)), 'Metallic')
    link(when_real(.9, .3, (disc, .3), (skin, .33), (green, .28), (edge, .12)), 'Roughness')
    link(when_real(0., .9, (disc, 0.), (skin, 0.), (green, 1.), (edge, 0.)), 'Coat Weight')
    link(when_real(0., .5), 'Specular IOR Level')
    link(layers(0., (disc, .82), (skin, .0), (green, 0.), (edge, 0.)), 'Anisotropic')
    link(node(tree, 'ShaderNodeTangent', direction_type='RADIAL', axis='Z').outputs[0], 'Tangent')
    bump(tree, shader, 34, .05, distance=.004)
    return m

# ---------- the medal ----------
medal = empty('medal')
def medal_face():
    d = np.load(os.path.join(DATA, 'relief.npz')); half, h = float(d['half_width']), d['height']; n = h.shape[0]
    grid = np.linspace(-half, half, n); x, y = np.meshgrid(grid, grid[::-1]); inside = np.hypot(x, y) < 1.372
    index = np.full((n, n), -1); index[inside] = np.arange(inside.sum())
    a, b, c, e = index[:-1, :-1], index[1:, :-1], index[1:, 1:], index[:-1, 1:]
    ok = (a >= 0) & (b >= 0) & (c >= 0) & (e >= 0); quads = np.stack([a[ok], b[ok], c[ok], e[ok]], 1)
    m = bpy.data.meshes.new('face'); m.vertices.add(int(inside.sum())); m.vertices.foreach_set('co', np.stack([x[inside], y[inside], h[inside]], 1).astype(np.float32).ravel())
    m.loops.add(quads.size); m.loops.foreach_set('vertex_index', quads.astype(np.int32).ravel())
    m.polygons.add(len(quads)); m.polygons.foreach_set('loop_start', np.arange(0, quads.size, 4, dtype=np.int32)); m.update(); m.validate()
    for name in ('green', 'steel', 'disc', 'skin'): m.attributes.new(name, 'FLOAT', 'POINT').data.foreach_set('value', np.clip(d[name][inside], 0, 1).astype(np.float32))
    m.materials.append(face_material()); m.shade_smooth(); return add('face', m, medal)
FACE = medal_face()
RIM = lathe('rim', rounded([(1.355, -.06), (1.355, .085), (1.40, .115), (1.455, .10), (1.475, .055), (1.475, -.255), (1.44, -.29), (1.3, -.29), (1.3, -.1)], .012), POLISHED, 960, lambda i: .008 * math.sin(2 * math.pi * i / 8), medal)
BACK = lathe('back', rounded([(.40, -.30), (.40, -.02), (1.31, -.02), (1.31, -.262), (1.12, -.262), (1.08, -.235), (.86, -.235), (.82, -.262), (.70, -.262), (.70, -.40), (.66, -.43), (.44, -.43)], .012), STEEL, 256, parent=medal)
MEDAL_BACK = -.43

# ---------- the bar ----------
bar = empty('bar'); FRONT = MEDAL_BACK - .02        # front of the last plate when everything is on
THICK = (.98, .98, .78); SEAT = [FRONT]             # z of each plate's front face, last plate first
for t in reversed(THICK[1:]): SEAT.append(SEAT[-1] - t)
SEAT = SEAT[::-1]; SHOULDER = SEAT[0] - THICK[0]
def groove(z, w=.05, d=.02): return [(.36, z - w), (.36 - d, z - w), (.36 - d, z + w), (.36, z + w)]
outline = [(0.001, SHOULDER - .1), (.36, SHOULDER - .1)] + groove(FRONT - 1.2) + groove(FRONT - .62) + groove(FRONT - .3, .03)
thread = [p for k in range(9) for p in ((.335, FRONT + .03 + k * .042), (.31, FRONT + .051 + k * .042))]
SLEEVE = lathe('sleeve', outline + [(.36, FRONT - .02)] + thread + [(.30, -.10), (.26, -.06), (0.001, -.06)], STEEL, 192, parent=bar, angle=24)
lathe('shoulder', rounded([(.12, SHOULDER - .42), (.60, SHOULDER - .42), (.72, SHOULDER - .30), (.72, SHOULDER), (.12, SHOULDER)], .04), POLISHED, 192, parent=bar)
lathe('shaft', [(0.001, SHOULDER - 16), (.2, SHOULDER - 16), (.2, SHOULDER - .3), (0.001, SHOULDER - .3)], DARK, 96, parent=bar)

# ---------- the plates ----------
def arc_text(text, radius, size, centre, below, parent, z, material):
    font = bpy.data.fonts.load(os.path.join(DATA, 'plate.ttf'), check_existing=True)
    glyphs, total = [], 0
    for ch in text:
        c = bpy.data.curves.new('letter', 'FONT'); c.font, c.body, c.size = font, ch if ch != ' ' else 'i', size
        c.align_x = 'CENTER'; c.extrude, c.bevel_depth, c.bevel_resolution, c.resolution_u = .022, 0 if ch == 'G' and below else .012 * size, 2, 6
        o = add('letter', c, parent); bpy.context.view_layer.update(); w = o.dimensions.x * (.95 if ch != ' ' else 1.) + size * .15
        glyphs.append((o, total + w / 2, ch)); total += w
    for o, at, ch in glyphs:
        if ch == ' ': bpy.data.objects.remove(o); continue
        turn = (at - total / 2) / radius
        t = centre + turn if below else centre - turn
        o.location = (radius * math.cos(t), radius * math.sin(t), z); o.rotation_euler = (0, 0, t + math.pi / 2 if below else t - math.pi / 2)
        o.data.materials.append(material)
def plate(name, radius, thick, colour, stripe, words=False):
    p = empty(name, bar); T = thick
    front = [(.60, 0), (1.18, 0), (1.27, -.10), (radius - .56, -.10), (radius - .46, 0), (radius - .30, 0), (radius - .27, -.022), (radius - .22, -.022), (radius - .19, 0), (radius - .07, 0), (radius, -.07), (radius, -T * .40), (radius - .05, -T * .43)]
    lathe(name + ' body', rounded(front + [(r, -T - z) for r, z in reversed(front)], .03), colour, 320, parent=p)
    lathe(name + ' hub', rounded([(.375, .012), (.52, .012), (.61, -.02), (.61, -T + .02), (.52, -T - .012), (.375, -T - .012)], .015), STEEL, 192, parent=p)
    lathe(name + ' line', [(radius - .09, -T * .44), (radius - .035, -T * .44), (radius - .035, -T * .56), (radius - .09, -T * .56)], stripe, 320, parent=p)
    ink = PRINT if words else colour        # painted on the top plate, plain rubber on the others
    arc_text('PHYSIQUE QUEST', 2.0, .43, math.pi / 2, False, p, -.10, ink)
    arc_text('45 LB   20.4 KG', 2.36, .28, -math.pi / 2, True, p, -.10, ink)
    return p
PLATES = [plate('plate 1', 3.26, THICK[0], BLACK, PRINT), plate('plate 2', 3.26, THICK[1], BLACK, LIME), plate('plate 3', 3.26, THICK[2], GREEN, PRINT, True)]

# ---------- light ----------
def area(name, at, look, size, watts, colour=(1, 1, 1), roll=0.):
    l = bpy.data.lights.new(name, 'AREA'); l.shape, l.size, l.size_y, l.color, l.energy = 'RECTANGLE', size[0], size[1], colour, watts
    o = add(name, l); o.visible_camera = False; aim(o, at, look, roll); o['watts'] = watts; return o
def aim(o, at, look, roll=0.):
    way = Vector(look) - Vector(at); o.location = at
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = way.to_track_quat('-Z', 'Y') @ Quaternion((0, 0, 1), roll)
FLAT = area('flat', (0, 0, 14), (0, 0, 0), (16, 16), 1950)
KEY = area('key', (-4.6, 4.2, 5.6), (-.2, .2, 0), (2.2, 2.2), 430, (1., .97, .92))
FRONT_SOFT = area('front', (-5.5, -8, 5), (0, 0, -1.6), (3, 5), 520, (1., .98, .95))
LEFT_RIM = area('left rim', (-7.5, 6, 1.5), (0, 0, -1.6), (1.1, 8), 1500, (.84, .94, 1.))
RIGHT_RIM = area('right rim', (7.5, 5, -.5), (0, 0, -1.8), (1.1, 8), 1900, (.80, 1., .88))
SWEEP = area('sweep', (-8, 2.5, 7), (0, 0, 0), (.35, 7), 520)
world = bpy.data.worlds.new('dark'); scene.world = world; world.use_nodes = True
background = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND'); background.inputs[0].default_value = (.5, .62, .66, 1); background.inputs[1].default_value = .012

def ring_light():
    m = bpy.data.materials.new('ring light'); m.use_nodes = True; tree = m.node_tree; tree.nodes.clear()
    part = node(tree, 'ShaderNodeSeparateXYZ', {0: node(tree, 'ShaderNodeTexCoord').outputs['Object']})
    turn = node(tree, 'ShaderNodeMath', {0: part.outputs[0], 1: part.outputs[1]}, operation='ARCTAN2').outputs[0]
    share = node(tree, 'ShaderNodeMath', {0: node(tree, 'ShaderNodeMath', {0: turn, 1: 2 * math.pi}, operation='DIVIDE').outputs[0]}, operation='FRACT').outputs[0]
    drawn, power = node(tree, 'ShaderNodeValue'), node(tree, 'ShaderNodeValue')
    on = node(tree, 'ShaderNodeMath', {0: share, 1: drawn.outputs[0]}, operation='LESS_THAN').outputs[0]
    glow = node(tree, 'ShaderNodeEmission', {'Color': (.42, 1., .34, 1), 'Strength': node(tree, 'ShaderNodeMath', {0: on, 1: power.outputs[0]}, operation='MULTIPLY').outputs[0]})
    tree.links.new(glow.outputs[0], node(tree, 'ShaderNodeOutputMaterial').inputs[0])
    global RING; RING = lathe('ring', rounded([(1.50, -.40), (1.56, -.40), (1.56, -.36), (1.50, -.36)], .008), m, 256, parent=bar); return drawn.outputs[0], power.outputs[0]
RING_DRAWN, RING_POWER = ring_light()

# ---------- motion ----------
camera = add('camera', bpy.data.cameras.new('camera')); scene.camera = camera
camera.data.sensor_fit, camera.data.sensor_width, camera.data.lens = 'HORIZONTAL', 36, 70
HALF_TAN = 18 / camera.data.lens; NEAR = 1.475 / (2 * START_RADIUS) / HALF_TAN
IMPACTS = [(HITS[0], .055), (HITS[1], .06), (HITS[2], .07), (LOCK, .035)]
def shake(t, which):
    total = 0
    for i, (hit, size) in enumerate(IMPACTS):
        if t > hit: total += size * math.exp(-(t - hit) / .075) * math.sin(2 * math.pi * (15 + 2 * which) * (t - hit) + which * 1.3 + i)
    return total
def camera_at(t):
    out, back = ease((t - .13) / .53), ease((t - 1.16) / .84)
    rise = mix(mix(mix(90, 14, out), 20, smooth(t, .6, 1.25)), 90, back)
    swing = mix(mix(0, 15, out), -9, smooth(t, .55, 1.3)) * (1 - back)
    away = mix(mix(mix(NEAR, 12.4, out), 11.6, smooth(t, .6, 1.25)), 9.9, back)
    if t > LOCK: away = mix(9.9, 9.5, ease_out((t - LOCK) / (HOLD - LOCK), 2))
    look = Vector((0, 0, mix(mix(0, -.75, out), -.55, smooth(t, .6, 1.25)) * (1 - back)))
    if t > GO: go = ease_in((t - GO) / (END - GO), 2.2); away = mix(9.5, 2.1, go); look = look.lerp(Vector((0, .1, 0)), go)
    e, a = math.radians(rise), math.radians(swing - 90)
    behind = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))); right = Vector((-math.sin(a), math.cos(a), 0)); up = behind.cross(right)
    at = look + away * behind + right * shake(t, 0) + up * shake(t, 1)
    roll = shake(t, 2) * .12; right, up = right * math.cos(roll) + up * math.sin(roll), up * math.cos(roll) - right * math.sin(roll)
    return at, Matrix((right, up, behind)).transposed().to_quaternion(), away
def medal_at(t):
    if t < 1.0:                             # tossed like a coin, up and out of the shot
        go = clamp((t - .15) / .50)
        return Vector((.35 * go, .5 * go, 15 * go ** 1.75)), Euler((2 * math.pi * 1.6 * go ** 1.35, .3 * go, 0)), t < .66
    come, thread = clamp((t - 1.26) / .36), clamp((t - 1.60) / (LOCK - 1.60))
    z = mix(15, .62, ease_out(come, 1.7)) if t < 1.62 else mix(.62, 0, ease_out(thread, 1.6))
    left = 1 - clamp((t - 1.26) / (LOCK - 1.26)); turn = 2 * math.pi * 3.2 * left ** 1.55
    if t > LOCK: turn = -math.radians(2.2) * math.exp(-(t - LOCK) / .05) * math.sin((t - LOCK) * 60); z = -.012 * math.exp(-(t - LOCK) / .04)
    if t > HOLD: turn, z = 0, 0
    return Vector((0, 0, z)), Euler((0, 0, turn)), t > 1.2
def plate_at(i, t):
    hit, start = HITS[i], HITS[i] - .37
    z = SEAT[i] + (13 - SEAT[i]) * (1 - ease_in((t - start) / .37, 1.55))
    if t > hit:
        z = SEAT[i] + .045 * math.exp(-(t - hit) / .045) * abs(math.sin((t - hit) * 38))
        for later in HITS[i + 1:]:
            if t > later: z += .016 * math.exp(-(t - later) / .04) * math.sin((t - later) * 45)
        if t > HOLD: z = SEAT[i]
    spin = (.9, -.7, .55)[i] * (1 - ease_out((t - start) / .5)) + (.35, 1.9, 0)[i]
    return z, spin, t > start

def steady(o, q):
    """q and -q are the same turn; without this the blur between two frames can run the long way round."""
    last = o.get('last'); q = -q if last and sum(a * b for a, b in zip(last, q)) < 0 else q
    o['last'] = tuple(q); o.rotation_quaternion = q
def key(owner, path, frame, **more): owner.keyframe_insert(path, frame=frame, **more)
def energy(o, frame, share): o.data.energy = o['watts'] * max(0, share); key(o.data, 'energy', frame)
camera.rotation_mode = medal.rotation_mode = 'QUATERNION'
camera.data.dof.use_dof = True; camera.data.dof.aperture_fstop = .55       # one unit is about 7 cm: a real 50 mm look at this distance
for f in range(-1, FRAMES + 2):
    t = f / FPS
    at, turn, away = camera_at(t); camera.location = at; steady(camera, turn)
    key(camera, 'location', f); key(camera, 'rotation_quaternion', f)
    camera.data.dof.focus_distance = max(1., away - 1.4 * smooth(t, .3, .6) * (1 - smooth(t, 1.3, 1.9))); key(camera.data.dof, 'focus_distance', f)
    place, turn, seen = medal_at(t); medal.location = place; steady(medal, Quaternion((0, 0, 1), turn.z) if t > 1 else turn.to_quaternion())
    key(medal, 'location', f); key(medal, 'rotation_quaternion', f)
    for o in (FACE, RIM, BACK): o.hide_render = not seen; key(o, 'hide_render', f)
    for i, p in enumerate(PLATES):
        z, spin, seen = plate_at(i, t); p.location.z = z; p.rotation_euler.z = spin; key(p, 'location', f, index=2); key(p, 'rotation_euler', f, index=2)
        for o in p.children: o.hide_render = not seen; key(o, 'hide_render', f)
    REAL.default_value = smooth(t, .05, .34); key(REAL, 'default_value', f)
    RING.hide_render = t < LOCK - .05; key(RING, 'hide_render', f)
    pulse = sum(.55 * math.exp(-(t - hit) / .09) for hit in HITS if t > hit)
    flat = 1 - smooth(t, .10, .42)
    energy(FLAT, f, flat); energy(KEY, f, mix(.3, .10, smooth(t, .2, .5)) + .9 * smooth(t, 1.3, 1.9)); side = smooth(t, .2, .5); energy(FRONT_SOFT, f, side); energy(LEFT_RIM, f, side * (1 + pulse)); energy(RIGHT_RIM, f, side * (1 + pulse))
    pass_ = (t - LOCK - .02) / .52; energy(SWEEP, f, math.sin(math.pi * clamp(pass_)) ** .6 if 0 < pass_ < 1 else 0)
    aim(SWEEP, (mix(-8, 8, clamp(pass_)), 2.8, 7.5), (0, 0, 0), .35); steady(SWEEP, SWEEP.rotation_quaternion.copy()); key(SWEEP, 'location', f); key(SWEEP, 'rotation_quaternion', f)
    RING_DRAWN.default_value = ease((t - LOCK + .04) / .46); RING_POWER.default_value = 0 if t < LOCK - .04 else 27 * mix(1.8, 1, smooth(t, LOCK, HOLD - .02)); key(RING_DRAWN, 'default_value', f); key(RING_POWER, 'default_value', f)
scene.render.fps = FPS

# ---------- chalk and haze ----------
random.seed(11)
def cloud_material(name, colour, power, scale):
    """A soft puff on a card: noise times a round falloff, lit by itself. Object colour alpha fades it."""
    m = bpy.data.materials.new(name); m.use_nodes = True; tree = m.node_tree; tree.nodes.clear()
    where = node(tree, 'ShaderNodeTexCoord').outputs['Object']; info = node(tree, 'ShaderNodeObjectInfo')
    away = node(tree, 'ShaderNodeVectorMath', {0: where}, operation='LENGTH').outputs['Value']
    fall = node(tree, 'ShaderNodeMapRange', {'Value': away, 'From Min': 0., 'From Max': 1., 'To Min': 1., 'To Max': 0.}, interpolation_type='SMOOTHERSTEP').outputs[0]
    shifted = node(tree, 'ShaderNodeVectorMath', {0: where, 1: node(tree, 'ShaderNodeCombineXYZ', {0: node(tree, 'ShaderNodeMath', {0: info.outputs['Random'], 1: 40.}, operation='MULTIPLY').outputs[0]}).outputs[0]}, operation='ADD').outputs[0]
    noise = node(tree, 'ShaderNodeTexNoise', {'Vector': shifted, 'Scale': scale, 'Detail': 7., 'Roughness': .62, 'Distortion': .6}).outputs[0]
    body = node(tree, 'ShaderNodeMapRange', {'Value': noise, 'From Min': .38, 'From Max': .72}).outputs[0]
    share = node(tree, 'ShaderNodeMath', {0: node(tree, 'ShaderNodeMath', {0: fall, 1: body}, operation='MULTIPLY').outputs[0], 1: info.outputs['Alpha']}, operation='MULTIPLY').outputs[0]
    glow = node(tree, 'ShaderNodeEmission', {'Color': colour, 'Strength': power})
    tree.links.new(node(tree, 'ShaderNodeMixShader', {0: share, 1: node(tree, 'ShaderNodeBsdfTransparent').outputs[0], 2: glow.outputs[0]}).outputs[0], node(tree, 'ShaderNodeOutputMaterial').inputs[0]); return m
PUFF = cloud_material('chalk cloud', (.80, .86, .84, 1), .34, 1.7)
GLOW = cloud_material('back glow', (.16, .42, .33, 1), .115, .55)
card = bpy.data.meshes.new('card'); card.from_pydata([(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)], [], [(0, 1, 2, 3)]); card.materials.append(PUFF)
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1); ball = bpy.context.active_object; speck = ball.data; bpy.data.objects.remove(ball)
for v in speck.vertices: v.co *= random.uniform(.72, 1.18)
speck.shade_smooth(); speck.materials.append(CHALK)
def flight(start, push, drag, fall, age):
    slow = (1 - math.exp(-drag * age)) / drag; return start + push * slow + Vector((0, 0, -fall)) * (age - slow) / drag
def keyed(o, first, last, state):
    """Shows an object only while it lives."""
    o.hide_render = True; key(o, 'hide_render', first - 1); o.hide_render = False; key(o, 'hide_render', first); o.hide_render = True; key(o, 'hide_render', last)
    for f in range(first, last + 1):
        place, size, alpha = state((f - first) / FPS); o.location, o.scale = place, size if isinstance(size, Vector) else (size,) * 3; key(o, 'location', f); key(o, 'scale', f)
        if alpha is not None: o.color = (1, 1, 1, alpha); key(o, 'color', f)
def burst(hit, z, radius, count, clouds, force=1.):
    first = round(hit * FPS)
    for _ in range(count):
        a, edge = random.uniform(0, 2 * math.pi), random.random() < .8
        r_ = radius * random.uniform(.96, 1.0) if edge else random.uniform(.5, 1.1); out_ = Vector((math.cos(a), math.sin(a), 0))
        push = (out_ * random.uniform(2, 15) + Vector((random.gauss(0, 1.2), random.gauss(0, 1.2), random.uniform(-.5, 6.5)))) * force
        start, drag, life, size = out_ * r_ + Vector((0, 0, z)), random.uniform(3, 7), random.uniform(.35, 1.15), random.uniform(.003, .012) * (1.7 if random.random() < .05 else 1)
        last = min(first + round(life * FPS), round(1.9 * FPS) if hit < LOCK - .1 else round(HOLD * FPS) - 1)
        keyed(add('speck', speck), first, last, lambda age, s=start, p=push, d=drag, l=life, w=size: (flight(s, p, d, 7, age), w * (1 - (age / l) ** 3), None))
    for k in range(clouds):
        a = 2 * math.pi * (k + random.random()) / clouds; out_ = Vector((math.cos(a), math.sin(a), 0)); life, w = random.uniform(.45, .85), random.uniform(.7, 1.25); o = add('puff', card)
        # In front of the plate a cloud lies along its edge; beside and behind it faces the camera. It must never cut through the plate.
        front = out_.y < -.35; o.rotation_euler = (math.radians(80), 0, a + math.pi / 2 if front else 0); o.visible_shadow = o.visible_glossy = o.visible_diffuse = False
        start = radius + (.10 if front else .1 + w * 1.25 if out_.y < .25 else 0)
        keyed(o, first, min(first + round(life * FPS), round(1.62 * FPS)), lambda age, d=out_, l=life, w=w, s=start: (d * (s + 1.3 * (1 - math.exp(-5 * age))) + Vector((0, 0, z + .4 * age)), Vector((1.7, .75, 1)) * w * (.35 + 1.1 * (1 - math.exp(-6 * age))), .42 * min(1, age * 30) * (1 - smooth(age / l)) ** 1.3))
for i, hit in enumerate(HITS): burst(hit, SEAT[i] - THICK[i], 3.26, 260, 30, (.85, .95, 1.1)[i])
burst(LOCK, -.40, 1.56, 90, 0, .55)
# Light in the air behind the stack, so black rubber stands out from a black room. Seen from above it is only an edge.
glow_card = bpy.data.meshes.new('glow'); glow_card.from_pydata([(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)], [], [(0, 1, 2, 3)]); glow_card.materials.append(GLOW)
air = add('air', glow_card); air.location, air.scale, air.rotation_euler = (0, 6, 1.2), (7.5, 9.5, 1), (math.pi / 2, 0, 0); air.visible_glossy = air.visible_diffuse = air.visible_shadow = False
for f in range(-1, FRAMES + 2): t = f / FPS; air.color = (1, 1, 1, smooth(t, .28, .7) * (1 - smooth(t, 1.35, 1.75))); key(air, 'color', f)
# A few motes hang in the light the whole time.
for _ in range(70):
    a, d, z0 = random.uniform(0, 2 * math.pi), random.uniform(.6, 4.2), random.uniform(-3, 5); base = Vector((d * math.cos(a), d * math.sin(a), z0)); way = Vector([random.gauss(0, .22) for _ in range(3)]); w = random.uniform(.003, .008)
    keyed(add('mote', speck), round(.36 * FPS), round(1.75 * FPS), lambda age, b=base, v=way, w=w: (b + v * age, w * min(1, age * 4), None))

# ---------- render ----------
out, scale, samples = os.path.abspath(args.get('out', os.path.join(DATA, 'frames'))), int(args.get('scale', 100)), int(args.get('samples', 96))
r = scene.render; r.resolution_x, r.resolution_y, r.resolution_percentage = 1080, 1920, scale
r.film_transparent, r.use_motion_blur, r.motion_blur_shutter, r.use_persistent_data = True, args.get('blur', '1') == '1', .55, True
r.image_settings.file_format, r.image_settings.color_mode, r.image_settings.color_depth, r.image_settings.exr_codec = 'OPEN_EXR', 'RGBA', '16', 'DWAA'
engine = args.get('engine', 'CYCLES')
if engine == 'CYCLES':
    r.engine = 'CYCLES'; prefs = bpy.context.preferences.addons['cycles'].preferences; prefs.compute_device_type = 'OPTIX'; prefs.get_devices()
    for device in prefs.devices: device.use = device.type == 'OPTIX'
    c = scene.cycles; c.device, c.samples, c.use_adaptive_sampling, c.adaptive_threshold = 'GPU', samples, True, .02
    c.use_denoising, c.denoiser, c.denoising_input_passes = True, 'OPTIX', 'RGB_ALBEDO_NORMAL'
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.sample_clamp_indirect, c.caustics_reflective, c.caustics_refractive, c.transparent_max_bounces = 7, 2, 5, 0, 6, False, False, 64
else: r.engine = 'BLENDER_EEVEE'; scene.eevee.taa_render_samples = samples
if args.get('only') == 'ring':             # the ring's own light, so the waiting loop can make it breathe without rendering again
    for o in bpy.data.objects: o.hide_render = o.hide_render or o.type == 'LIGHT'
    background.inputs[1].default_value = 0
frames = []
for part in args.get('frames', f'0-{round(HOLD * FPS)},{round(GO * FPS)}-{FRAMES - 1}').split(','):
    a, _, b = part.partition('-'); a, _, step = a.partition('/'); b, _, step = (b or a).partition('/'); frames += range(int(a), int(b) + 1, int(step or 1))
import time
for f in frames:
    path = os.path.join(out, f'{f:04d}.exr')
    if os.path.exists(path) and args.get('again') != '1': continue
    begun = time.time(); scene.frame_set(f); r.filepath = path; bpy.ops.render.render(write_still=True); print(f'FRAME {f} {time.time() - begun:.1f}s', flush=True)
