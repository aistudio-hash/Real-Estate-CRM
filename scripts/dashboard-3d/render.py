"""Renders the small 3D illustrations on the dashboard (people, house, calendar, key, coins, cube) as transparent WebP.

    uv venv --python 3.13 /tmp/bvenv && VIRTUAL_ENV=/tmp/bvenv uv pip install bpy pillow
    /tmp/bvenv/bin/python scripts/dashboard-3d/render.py apps/admin/src/assets/dashboard-3d [name ...]

The app only ships the finished pictures: no 3D library runs in the browser.
"""
import math
import os
import sys
import tempfile

import bpy
from mathutils import Vector
from PIL import Image

OUT = os.path.abspath(sys.argv[1])
SIZE, FINAL = 640, 288  # shown at up to 96 px, so 3x


def rgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return (*[x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c], 1)


def mat(color, rough=0.28, metal=0.0, coat=0.6, emit=0.0, glass=0.0):
    m = bpy.data.materials.new(color)
    b = m.node_tree.nodes['Principled BSDF'].inputs
    b['Base Color'].default_value = rgb(color)
    b['Roughness'].default_value = rough
    b['Metallic'].default_value = metal
    b['Coat Weight'].default_value = coat
    b['Transmission Weight'].default_value = glass
    if emit:
        b['Emission Color'].default_value = rgb(color)
        b['Emission Strength'].default_value = emit
    return m


def done(o, m, bevel=0.0, smooth=True):
    o.data.materials.append(m)
    if bevel:
        mod = o.modifiers.new('b', 'BEVEL')
        mod.width, mod.segments, mod.limit_method = bevel, 6, 'ANGLE'
    if smooth:
        for p in o.data.polygons:
            p.use_smooth = True
        o.modifiers.new('n', 'WEIGHTED_NORMAL').keep_sharp = True
    return o


def box(x, y, z, sx, sy, sz, m, bevel=0.02, rot=(0, 0, 0)):
    """Centre x, y; z is the underside."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z + sz / 2), rotation=rot)
    o = bpy.context.object
    o.scale = (sx, sy, sz)
    bpy.ops.object.transform_apply(location=False, rotation=False)
    return done(o, m, bevel)


def cyl(loc, r, h, m, bevel=0.0, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, location=loc, rotation=rot, vertices=96)
    return done(bpy.context.object, m, bevel)


def ball(loc, r, m, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=64, ring_count=32)
    o = bpy.context.object
    o.scale = scale
    return done(o, m)


def ring(loc, r, t, m, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=t, location=loc, rotation=rot, major_segments=96, minor_segments=24)
    return done(bpy.context.object, m)


def prism(pts, y, depth, m, bevel=0.02):
    """Extrudes an x/z outline along y."""
    n = len(pts)
    v = [(x, y - depth / 2, z) for x, z in pts] + [(x, y + depth / 2, z) for x, z in pts]
    f = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [((i + 1) % n, i, n + i, n + (i + 1) % n) for i in range(n)]
    me = bpy.data.meshes.new('p')
    me.from_pydata(v, [], f)
    o = bpy.data.objects.new('p', me)
    bpy.context.collection.objects.link(o)
    return done(o, m, bevel)


def group(objs, loc=(0, 0, 0), rot=(0, 0, 0)):
    e = bpy.data.objects.new('g', None)
    bpy.context.collection.objects.link(e)
    for o in objs:
        o.parent = e
    e.location, e.rotation_euler = loc, rot


def person(x, y, s, m):
    ball((x, y, 1.52 * s), 0.46 * s, m)
    # Shoulders: a dome with a flat base.
    o = ball((x, y, 0.08 * s), 0.86 * s, m, (1, 0.62, 1.02))
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    b = o.modifiers.new('c', 'BOOLEAN')
    bpy.ops.mesh.primitive_cube_add(size=4, location=(x, y, -2))
    cut = bpy.context.object
    cut.hide_render = True
    b.object, b.operation = cut, 'DIFFERENCE'


def people():
    person(0.72, 0.75, 0.86, mat('#21BFAF', 0.22))
    person(-0.3, 0, 1.0, mat('#0A5A96', 0.2))
    return (0.12, 0, 0.98), 3.0, 14, 10


def house():
    wall, roof, glow = mat('#DCEBF5', 0.5), mat('#024873', 0.35), mat('#FFB255', 0.4, emit=0.9)
    trim, leaf, ground = mat('#03738C', 0.35), mat('#17907F', 0.6), mat('#0B3B63', 0.4)
    box(0, 0, 0, 3.7, 2.9, 0.12, ground, 0.05)
    box(-0.1, 0, 0.12, 2.2, 1.7, 1.75, wall)
    prism([(-1.2, 1.87), (1.0, 1.87), (-0.1, 2.72)], 0, 1.68, wall)
    for side in (-1, 1):  # two roof slabs over the gable
        a = math.atan2(0.85, 1.1)
        box(-0.1 + side * 0.62, 0, 2.28, 1.62, 2.05, 0.13, roof, 0.03, (0, side * a, 0))
    box(0.55, 0.35, 2.2, 0.26, 0.26, 0.75, trim)
    y = -0.86
    for x, z, w, h in ((-0.7, 1.22, 0.5, 0.45), (0.5, 1.22, 0.5, 0.45), (-0.72, 0.42, 0.56, 0.52)):
        box(x, y, z - 0.05, w + 0.1, 0.05, h + 0.1, roof, 0.01)
        box(x, y - 0.03, z, w, 0.05, h, glow, 0.005)
        box(x, y - 0.06, z, 0.035, 0.03, h, roof, 0)
    box(0.42, y, 0.12, 0.92, 0.06, 0.95, roof, 0.01)
    box(0.42, y - 0.03, 0.16, 0.8, 0.05, 0.85, glow, 0.005)
    box(0.42, y - 0.06, 0.16, 0.035, 0.03, 0.85, roof, 0)
    box(-0.1, y - 0.22, 1.08, 2.3, 0.5, 0.07, trim, 0.02)
    for z in (0.45, 1.25):  # side windows
        box(1.01, 0.05, z - 0.05, 0.05, 0.8, 0.5, roof, 0.01)
        box(1.03, 0.05, z, 0.05, 0.7, 0.4, glow, 0.005)
    for x, yy, s in ((-1.5, -0.9, 1.0), (1.5, -0.75, 1.15), (1.5, 0.6, 0.85)):
        cyl((x, yy, 0.25), 0.05, 0.3, ground)
        ball((x, yy, 0.62 * s), 0.28 * s, leaf, (1, 1, 1.35))
    return (0, 0, 1.22), 4.1, 32, 16


def calendar():
    white, teal, blue = mat('#F2F8FC', 0.35), mat('#0A5A96', 0.22), mat('#9CC6DE', 0.4)
    parts = [box(0, 0, 0, 2.3, 0.34, 2.1, white, 0.14), box(0, -0.02, 1.52, 2.34, 0.4, 0.62, teal, 0.14)]
    for x in (-0.6, 0.6):
        parts.append(cyl((x, -0.02, 2.17), 0.1, 0.5, mat('#C9DCE8', 0.2, 0.9), 0.04))
    for r in range(3):
        for c in range(4):
            parts.append(box(-0.72 + c * 0.48, -0.19, 1.12 - r * 0.42, 0.28, 0.06, 0.26, blue, 0.03))
    tick = mat('#21BFAF', 0.2)
    parts.append(cyl((0.82, -0.36, 0.28), 0.52, 0.22, tick, 0.07, (math.pi / 2, 0, 0)))
    parts.append(prism([(0.55, 0.3), (0.65, 0.4), (0.77, 0.28), (1.02, 0.53), (1.12, 0.43), (0.77, 0.08)], -0.5, 0.08, mat('#FFFFFF', 0.3), 0.01))
    group(parts)
    return (0.1, 0, 1.12), 3.15, 24, 10


def key():
    steel, teal, dark = mat('#D3DEE6', 0.16, 1.0, 0), mat('#0C93A6', 0.2), mat('#024873', 0.3)
    q = math.pi / 2
    k = [ring((0, 0, 0), 0.4, 0.17, steel, (q, 0, 0)), box(0, 0, -2.05, 0.25, 0.2, 1.65, steel, 0.06)]
    for z, w in ((-1.95, 0.42), (-1.62, 0.3), (-1.32, 0.42)):
        k.append(box(-0.12 - w / 2, 0, z, w, 0.17, 0.19, steel, 0.04))
    k.append(cyl((0, 0, -0.48), 0.2, 0.16, steel, 0.04))
    group(k, (-0.35, -0.1, 0.25), (0, math.radians(38), 0))
    ring((0.1, 0.05, 0.62), 0.46, 0.055, steel, (q, 0.25, 0.35))
    tag = [prism([(-0.62, -1.35), (0.62, -1.35), (0.62, -0.5), (0.8, -0.5), (0, 0.18), (-0.8, -0.5), (-0.62, -0.5)], 0, 0.3, teal, 0.07),
           box(0, -0.15, -1.3, 0.34, 0.06, 0.52, dark, 0.02), ring((0, 0, 0.2), 0.12, 0.045, steel, (0, q, 0))]
    group(tag, (0.72, 0.1, 0.02), (0, math.radians(-7), math.radians(-14)))
    return (-0.12, 0, -0.42), 3.7, 14, 6


def coins():
    top, side = mat('#2FD0C0', 0.2, 0.35), mat('#0C93A6', 0.24, 0.35)
    for x, y, n, r in ((0.45, 0.35, 7, 0.78), (-0.75, 0.0, 4, 0.78), (0.35, -1.0, 2, 0.78)):
        for i in range(n):
            j = 0.05 * math.sin(i * 2.4 + x)
            c = (x + j, y + j * 0.6, 0.13 + i * 0.27)
            cyl(c, r, 0.24, side if i % 2 else top, 0.05)
        ring((c[0], c[1], c[2] + 0.115), r * 0.76, 0.035, top)
    return (-0.05, -0.1, 0.78), 3.3, 20, 24


def cube():
    box(0, 0, -0.7, 1.4, 1.4, 1.4, mat('#8FD8FF', 0.05, glass=0.95, coat=1), 0.16)
    box(0, 0, -0.36, 0.72, 0.72, 0.72, mat('#21BFAF', 0.15, emit=0.5), 0.12)
    return (0, 0, 0), 2.7, 35, 26


def light(loc, energy, size, color='#FFFFFF'):
    d = bpy.data.lights.new('l', 'AREA')
    d.energy, d.size, d.color = energy, size, rgb(color)[:3]
    o = bpy.data.objects.new('l', d)
    o.location = loc
    o.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.collection.objects.link(o)


def render(name, build):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    target, width, azimuth, elevation = build()
    a, e = math.radians(azimuth), math.radians(elevation)
    d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
    cam.data.type, cam.data.ortho_scale = 'ORTHO', width
    cam.location = Vector(target) + d * 12
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    s.collection.objects.link(cam)
    s.camera = cam
    light((-4, -5, 6), 520, 4)
    light((5, -3, 2.5), 160, 4, '#BFE9FF')
    light((2.5, 5, 4), 420, 3, '#7FF0E4')  # teal rim, keeps the outline clear on dark cards
    s.world = bpy.data.worlds.new('w')
    bg = s.world.node_tree.nodes['Background'].inputs
    bg[0].default_value, bg[1].default_value = rgb('#CFE6F5'), 0.55
    s.render.engine = 'CYCLES'
    s.cycles.samples, s.cycles.use_denoising = 160, True
    s.render.film_transparent = s.cycles.film_transparent_glass = True
    s.view_settings.view_transform = 'Standard'
    s.render.resolution_x = s.render.resolution_y = SIZE
    tmp = os.path.join(tempfile.mkdtemp(), 'r.png')
    s.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    im = Image.open(tmp).convert('RGBA')
    im = im.crop(im.getbbox())
    im.thumbnail((FINAL, FINAL), Image.LANCZOS)
    im.save(os.path.join(OUT, f'{name}.webp'), quality=88, method=6)
    print('saved', name, im.size)


SCENES = {f.__name__: f for f in (people, house, calendar, key, coins, cube)}
os.makedirs(OUT, exist_ok=True)
for n in sys.argv[2:] or SCENES:
    render(n, SCENES[n])
