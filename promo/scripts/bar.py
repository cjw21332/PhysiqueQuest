"""The bar on the early-access page: an empty sleeve, three plates sliding on, then the medal threading home.
It borrows the models of the app's launch film (mobile/intro/intro.py; run mobile/intro/prepare.py first) and lights them for daylight.

blender -b --factory-startup -P promo/scripts/bar.py -- --view wide|tall|face --out <folder> [--frames 0-83] [--scale 100] [--samples 64]
`face` is one still, the loaded bar seen nearly head on: --view face --frames 83. Then: python promo/scripts/bar-frames.py
"""
import os, sys
INTRO = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../mobile/intro/intro.py')
source = open(INTRO, encoding='utf8').read().split('# ---------- light ----------')[0]
exec(compile(source.replace('os.path.dirname(os.path.abspath(__file__))', repr(os.path.dirname(os.path.abspath(INTRO)))), INTRO, 'exec'))

# Each part has its own stretch of frames; between them the bar rests, so the words can be read.
LOAD = 21; COUNT = LOAD * 4                 # frames 0-20 plate 1, 21-41 plate 2, 42-62 plate 3, 63-83 medal
view = args.get('view', 'wide'); wide = view == 'wide'
REAL.default_value = 1.
turn = empty('turn')
for o in (bar, medal): o.parent = turn

def area(name, at, size, watts, colour=(1, 1, 1)):
    l = bpy.data.lights.new(name, 'AREA'); l.shape, l.size, l.size_y, l.color, l.energy = 'RECTANGLE', size[0], size[1], colour, watts
    o = add(name, l); o.location = at; o.visible_camera = False
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = (Vector((0, 0, -1.4)) - Vector(at)).to_track_quat('-Z', 'Y')
area('window', (-7, 7, 8), (7, 7), 1500, (1., .985, .95))
area('sky', (3, 11, -2), (12, 6), 900, (.93, .97, 1.))
area('rim', (9, 2, -7), (3, 9), 900)
area('fill', (8, -4, 8), (5, 5), 260)
world = bpy.data.worlds.new('day'); scene.world = world; world.use_nodes = True
background = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
# Steel needs something to mirror: a bright room above, a warm dark floor below.
up = node(world.node_tree, 'ShaderNodeSeparateXYZ', {0: node(world.node_tree, 'ShaderNodeTexCoord').outputs['Generated']}).outputs[1]
ramp = node(world.node_tree, 'ShaderNodeValToRGB', {0: node(world.node_tree, 'ShaderNodeMapRange', {'Value': up, 'From Min': -1., 'From Max': 1.}).outputs[0]})
ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = (.05, .055, .05, 1), (.95, .95, .92, 1)
ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = .36, .72
world.node_tree.links.new(ramp.outputs[0], background.inputs[0]); background.inputs[1].default_value = .75

camera = add('camera', bpy.data.cameras.new('camera')); scene.camera = camera
camera.data.lens, camera.data.sensor_fit = (62, 'HORIZONTAL') if wide else (62, 'VERTICAL')
look, way = (Vector((0, 0, -.6)), Vector((-.30, .16, .94)).normalized()) if view == 'face' else (Vector((0, 0, -1.5)), Vector((.66, .20, .80)).normalized())
camera.location = look + way * (21 if wide else 29); camera.rotation_mode = 'QUATERNION'; right = Vector((0, 1, 0)).cross(way).normalized()
camera.rotation_quaternion = Matrix((right, way.cross(right), way)).transposed().to_quaternion()
camera.data.shift_x, camera.data.shift_y = (-.205, .0) if wide else (-.02, .19)
if view == 'face': look += Vector((-.35, 0, 0)); camera.location = look + way * 17.4; camera.data.shift_x = camera.data.shift_y = 0

def travel(f, i): return clamp((f - i * LOAD) / (LOAD - 1))
def pose(f):
    for i, p in enumerate(PLATES):
        go = travel(f, i); p.location.z = SEAT[i] + (15 if wide else 17) * (1 - ease_out(go, 2.2)); p.rotation_euler.z = (1.1, -.9, .8)[i] * (1 - ease_out(go, 2)) + (.35, 1.9, 0)[i]
        for o in p.children: o.hide_render = f < i * LOAD + 1
    go = travel(f, 3); medal.location.z = 15 * (1 - ease_out(clamp(go / .62), 2)) + .62 * (1 - smooth(go, .5, 1)) if go < 1 else 0
    medal.rotation_euler.z = 2 * math.pi * 1.5 * (1 - ease_out(go, 1.8))
    for o in (FACE, RIM, BACK): o.hide_render = f < 3 * LOAD + 1

r = scene.render; r.resolution_x, r.resolution_y, r.resolution_percentage = ((1600, 900) if wide else (1200, 1200) if view == 'face' else (800, 1300)) + (int(args.get('scale', 100)),)
r.film_transparent, r.use_persistent_data = True, True
r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGBA'
scene.view_settings.view_transform, scene.view_settings.look = 'AgX', 'AgX - Medium High Contrast'; scene.view_settings.exposure = float(args.get('exposure', .35))
r.engine = 'CYCLES'; prefs = bpy.context.preferences.addons['cycles'].preferences; prefs.compute_device_type = 'OPTIX'; prefs.get_devices()
for device in prefs.devices: device.use = device.type == 'OPTIX'
c = scene.cycles; c.device, c.samples, c.use_adaptive_sampling, c.adaptive_threshold, c.use_denoising, c.denoiser = 'GPU', int(args.get('samples', 64)), True, .02, True, 'OPTIX'
c.max_bounces, c.caustics_reflective, c.caustics_refractive = 6, False, False
import time
for part in args.get('frames', f'0-{COUNT - 1}').split(','):
    a, _, b = part.partition('-')
    for f in range(int(a), int(b or a) + 1):
        path = os.path.join(os.path.abspath(args['out']), f'{f:03d}.png')
        if os.path.exists(path) and args.get('again') != '1': continue
        begun = time.time(); pose(f); r.filepath = path; bpy.ops.render.render(write_still=True); print(f'FRAME {f} {time.time() - begun:.1f}s', flush=True)
