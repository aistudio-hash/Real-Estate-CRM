"""Renders the illustrative 3D project film used by ProjectCover (Blender as a Python module, Cycles on the CPU).

  render.py stills OUT      one picture per camera stop and state, small: to check the look
  render.py film OUT        every picture the film needs, then OUT/film/%04d.png (see README.md for ffmpeg)

The film works like a development viewer: the site from the air, one building with some homes highlighted, its front,
then the roof lifts off to show the floor plan and one home. The camera glides between still views, so only the moves
are rendered frame by frame; holds and fades are made from the still views. The buildings are invented.
"""
import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Vector
from PIL import Image

FPS = 24
FH = 3.2            # floor height
CUT = 2             # the floor shown as a plan (0 is the ground floor)
W, D, BAYS, FLOORS = 45.0, 17.0, 6, 5
BAY = W / BAYS

# Camera stops: look-at point, compass angle, height angle (degrees), distance.
STOPS = {
    'site': ((14, 26, 2), -128, 27, 215),
    'side': ((12, 24, 2), -38, 34, 205),
    'corner': ((-1, 0, 6), -138, 25, 100),
    'front': ((1.5, 0, 10.2), -90, 2.2, 84),
    'top': ((0, -0.6, 8), -90, 89.9, 88),
    'home': ((BAY * 1.5, -4.2, 8), -90, 89.9, 31),
}
# (kind, stop, state, seconds) or ('move', from, to, state, seconds). States: plain, lit (homes highlighted), plan (roof off).
FILM = [
    ('hold', 'site', 'plain', 1.3), ('move', 'site', 'side', 'plain', 1.3), ('hold', 'side', 'plain', 1.0),
    ('move', 'side', 'corner', 'plain', 1.2), ('fade', 'corner', 'plain', 'lit', 0.35), ('hold', 'corner', 'lit', 1.2),
    ('fade', 'corner', 'lit', 'plain', 0.2), ('move', 'corner', 'front', 'plain', 1.0), ('fade', 'front', 'plain', 'lit', 0.35),
    ('hold', 'front', 'lit', 1.5), ('fade', 'front', 'lit', 'plain', 0.3), ('move', 'front', 'top', 'plain', 1.4),
    ('hold', 'top', 'plain', 0.3), ('fade', 'top', 'plain', 'plan', 0.45), ('hold', 'top', 'plan', 0.8),
    ('move', 'top', 'home', 'plan', 0.9), ('hold', 'home', 'plan', 1.4),
]


# ---------- materials ----------
def nodes(m):
    m.use_nodes = True
    return m.node_tree.nodes, m.node_tree.links


def material(name, color, rough=0.7, noise=None, coat=0.0):
    m = bpy.data.materials.new(name)
    n, links = nodes(m)
    b = next(x for x in n if x.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Coat Weight'].default_value = coat
    if noise:
        other, scale = noise
        geo, tex, ramp = n.new('ShaderNodeNewGeometry'), n.new('ShaderNodeTexNoise'), n.new('ShaderNodeValToRGB')
        tex.inputs['Scale'].default_value, tex.inputs['Detail'].default_value = scale, 8
        e = ramp.color_ramp.elements
        e[0].position, e[1].position, e[0].color, e[1].color = 0.36, 0.64, (*color, 1), (*other, 1)
        links.new(geo.outputs['Position'], tex.inputs['Vector'])
        links.new(tex.outputs[0], ramp.inputs[0]); links.new(ramp.outputs[0], b.inputs['Base Color'])
    return m


def see_through(name, tint, gloss, strength):
    """Window glass: mostly transparent, with a sharp reflection."""
    m = bpy.data.materials.new(name)
    n, links = nodes(m)
    n.clear()
    out, mix, clear, shine, fres = (n.new('ShaderNode' + t) for t in ('OutputMaterial', 'MixShader', 'BsdfTransparent', 'BsdfAnisotropic', 'Fresnel'))
    clear.inputs[0].default_value, shine.inputs[0].default_value = (*tint, 1), (*gloss, 1)
    shine.inputs['Roughness'].default_value, fres.inputs[0].default_value = 0.03, strength
    links.new(fres.outputs[0], mix.inputs[0]); links.new(clear.outputs[0], mix.inputs[1]); links.new(shine.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], out.inputs[0])
    return m


def overlay(name, color, strength, cover):
    """A see-through coloured pane that shows at full colour whatever the light."""
    m = bpy.data.materials.new(name)
    n, links = nodes(m)
    n.clear()
    out, mix, clear, glow = (n.new('ShaderNode' + t) for t in ('OutputMaterial', 'MixShader', 'BsdfTransparent', 'Emission'))
    glow.inputs[0].default_value, glow.inputs[1].default_value, mix.inputs[0].default_value = (*color, 1), strength, cover
    links.new(clear.outputs[0], mix.inputs[1]); links.new(glow.outputs[0], mix.inputs[2]); links.new(mix.outputs[0], out.inputs[0])
    m.cycles.emission_sampling = 'NONE'
    return m


def materials():
    return {
        'cream': material('cream', (0.66, 0.585, 0.47), 0.8, noise=((0.72, 0.65, 0.54), 0.25)),
        'white': material('white', (0.76, 0.74, 0.70), 0.75),
        'wall': material('wall', (0.80, 0.78, 0.75), 0.8),
        'brown': material('brown', (0.17, 0.115, 0.085), 0.8, noise=((0.22, 0.155, 0.11), 1.5)),
        'dark': material('dark', (0.035, 0.037, 0.042), 0.5),
        'wood': material('wood', (0.33, 0.19, 0.10), 0.6),
        'floor': material('floor', (0.52, 0.40, 0.33), 0.45, noise=((0.58, 0.46, 0.385), 0.8)),
        'tile': material('tile', (0.58, 0.58, 0.60), 0.35),
        'deck': material('deck', (0.50, 0.395, 0.285), 0.8, noise=((0.57, 0.46, 0.34), 1.2)),
        'path': material('path', (0.50, 0.42, 0.32), 0.95, noise=((0.62, 0.535, 0.42), 0.4)),
        'asphalt': material('asphalt', (0.20, 0.175, 0.15), 0.95, noise=((0.27, 0.235, 0.195), 0.2)),
        'grass': material('grass', (0.030, 0.050, 0.013), 0.95, noise=((0.085, 0.095, 0.032), 0.07)),
        'lawn': material('lawn', (0.085, 0.15, 0.035), 0.95, noise=((0.12, 0.195, 0.05), 0.9)),
        'leaf': material('leaf', (0.028, 0.062, 0.013), 0.75, noise=((0.095, 0.125, 0.030), 0.11)),
        'palm': material('palm', (0.055, 0.115, 0.022), 0.5, noise=((0.11, 0.17, 0.04), 0.3)),
        'bark': material('bark', (0.15, 0.105, 0.07), 0.9),
        'cloth': material('cloth', (0.70, 0.67, 0.61), 0.9),
        'grey': material('grey', (0.30, 0.30, 0.31), 0.8),
        'yellow': material('yellow', (0.75, 0.42, 0.03), 0.6),
        'red': material('red', (0.55, 0.06, 0.03), 0.6),
        'steel': material('steel', (0.30, 0.34, 0.40), 0.25, coat=0.5),
        'city': material('city', (0.36, 0.37, 0.39), 0.75),
        'cityglass': material('cityglass', (0.06, 0.085, 0.12), 0.12, coat=0.6),
        'hotel': material('hotel', (0.62, 0.36, 0.10), 0.7),
        'water': material('water', (0.03, 0.19, 0.30), 0.04, coat=1.0),
        'glass': see_through('glass', (0.86, 0.90, 0.91), (0.9, 0.95, 1.0), 1.5),
        'rail': see_through('rail', (0.80, 0.88, 0.88), (0.9, 0.95, 1.0), 1.35),
        'pane': overlay('pane', (0.80, 0.17, 0.15), 0.55, 0.30),
        'edge': overlay('edge', (0.85, 0.12, 0.10), 0.75, 0.9),
        'pick': overlay('pick', (1.0, 1.0, 1.0), 2.4, 1.0),
    }


# ---------- geometry ----------
class Boxes:
    """Boxes gathered per (group, material), one mesh each. Groups are shown or hidden per state."""
    def __init__(self):
        self.data = {}

    def add(self, mat, cx, cy, z0, w, d, h, rot=0.0, origin=(0, 0, 0), group='base'):
        verts, faces = self.data.setdefault((group, mat), ([], []))
        i, c, s = len(verts), math.cos(rot), math.sin(rot)
        for z in (z0, z0 + h):
            for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                x, y = cx + sx * w / 2, cy + sy * d / 2
                verts.append((origin[0] + x * c - y * s, origin[1] + x * s + y * c, origin[2] + z))
        faces += [(i + a, i + b, i + e, i + g) for a, b, e, g in
                  ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))]


GROUPS = {}   # group name -> objects


def link(obj, group='base'):
    bpy.context.collection.objects.link(obj)
    GROUPS.setdefault(group, []).append(obj)
    return obj


def new_mesh(name, verts, faces, mats, idx=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    for m in mats:
        mesh.materials.append(m)
    if idx:
        mesh.polygons.foreach_set('material_index', idx)
    return mesh


def foliage(rng, crowns, leaves, size, verts, faces, idx, mat):
    """Leaves as small tilted quads on overlapping crowns (x, y, z, radius)."""
    for cx, cy, cz, r in crowns:
        for _ in range(leaves):
            v = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized()
            p = Vector((cx, cy, cz)) + v * r * rng.uniform(0.75, 1.08)
            n = (v + Vector((rng.gauss(0, .55), rng.gauss(0, .55), rng.gauss(0, .55)))).normalized()
            t = n.orthogonal().normalized() * size
            u = n.cross(t) * 0.7
            b = len(verts)
            verts.extend((p + t, p + u, p - t, p - u)); faces.append((b, b + 1, b + 2, b + 3)); idx.append(mat)


def trunk(verts, faces, idx, r0, r1, h, bend=0.0, steps=1):
    rings = []
    for k in range(steps + 1):
        t = k / steps
        rings.append(len(verts))
        r = r0 + (r1 - r0) * t
        verts.extend((bend * t * t + r * math.cos(a * math.pi / 3), r * math.sin(a * math.pi / 3), h * t) for a in range(6))
    for p, q in zip(rings, rings[1:]):
        for a in range(6):
            faces.append((p + a, p + (a + 1) % 6, q + (a + 1) % 6, q + a)); idx.append(0)


def plants(mats, rng):
    pair = [mats['bark'], mats['leaf']]
    trees, shrubs, palms = [], [], []
    for _ in range(3):
        v, f, i = [], [], []
        trunk(v, f, i, 0.03, 0.018, 0.5)
        foliage(rng, [(rng.uniform(-.2, .2), rng.uniform(-.2, .2), rng.uniform(.42, .8), rng.uniform(.14, .25)) for _ in range(9)], 330, 0.02, v, f, i, 1)
        trees.append(new_mesh('tree', v, f, pair, i))
        v, f, i = [], [], []
        foliage(rng, [(rng.uniform(-.5, .5), rng.uniform(-.5, .5), rng.uniform(.0, .28), rng.uniform(.16, .36)) for _ in range(8)], 170, 0.034, v, f, i, 1)
        shrubs.append(new_mesh('shrub', v, f, pair, i))
        v, f, i = [], [], []
        bend = rng.uniform(-.12, .12)
        trunk(v, f, i, 0.028, 0.017, 0.74, bend, 4)
        for k in range(20):   # fronds: an arched rib with a leaflet each side at every step
            a, lift, length = k * 2.4 + rng.uniform(-.2, .2), rng.uniform(-.05, .30), rng.uniform(.36, .46)
            dx, dy = math.cos(a), math.sin(a)
            for s in range(1, 17):
                t = s / 16
                r, z = length * t, 0.74 + lift * t - (0.16 + lift * .75) * t * t
                w = 0.115 * math.sin(math.pi * min(1, .12 + t * .88)) ** .7 + .01
                for side in (-1, 1):
                    b = len(v)
                    p0 = (bend + r * dx, r * dy, z)
                    tip = (p0[0] - dy * side * w + dx * w * .55, p0[1] + dx * side * w + dy * w * .55, z - w * .45)
                    v.extend((p0, (p0[0] + dx * .017, p0[1] + dy * .017, z), tip)); f.append((b, b + 1, b + 2)); i.append(1)
        palms.append(new_mesh('palm', v, f, [mats['bark'], mats['palm']], i))
    return trees, shrubs, palms


def catmull(points, u):
    n = len(points)
    i, t = int(math.floor(u)), u - math.floor(u)
    a, b, c, d = (Vector(points[max(0, min(n - 1, k))]) for k in (i - 1, i, i + 1, i + 2))
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)


class World:
    def __init__(self, seed=5):
        self.rng, self.b, self.keep_out = random.Random(seed), Boxes(), []
        self.mats = materials()
        self.trees, self.shrubs, self.palms = plants(self.mats, self.rng)

    def plant(self, kinds, x, y, z, size, group='base'):
        o = link(bpy.data.objects.new('p', self.rng.choice(kinds)), group)
        s = size * self.rng.uniform(0.75, 1.25)
        o.location, o.scale, o.rotation_euler[2] = (x, y, z), (s, s, s), self.rng.uniform(0, 6.28)

    def free(self, x, y, margin=0.0):
        return all((x - cx) ** 2 + (y - cy) ** 2 > (q + margin) ** 2 for cx, cy, q in self.keep_out)

    def strip(self, mat, points, width, z=0.06):
        verts, faces, line = [], [], [catmull(points, i / 14) for i in range((len(points) - 1) * 14 + 1)]
        for i, p in enumerate(line):
            d = (line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized()
            for s in (-1, 1):
                verts.append((p.x - d.y * s * width / 2, p.y + d.x * s * width / 2, z))
            if i:
                faces.append((2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i))
            self.keep_out.append((p.x, p.y, width / 2 + 0.8))
        link(bpy.data.objects.new('strip', new_mesh('strip', verts, faces, [self.mats[mat]])))

    def umbrella(self, x, y, z, rot, o, group):
        c, s = math.cos(rot), math.sin(rot)
        px, py = o[0] + x * c - y * s, o[1] + x * s + y * c
        v = [(px + sx * 1.6, py + sy * 1.6, o[2] + z + 2.3) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))] + [(px, py, o[2] + z + 2.95)]
        link(bpy.data.objects.new('umbrella', new_mesh('umbrella', v, [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], [self.mats['cloth']])), group)
        self.b.add('dark', x, y, z, .07, .07, 2.8, rot, o, group)
        for k in (-1, 1):
            self.b.add('grey', x + k * 1.5, y - .6, z + .12, .75, 1.9, .25, rot, o, group)
            self.b.add('cloth', x + k * 1.5, y + .15, z + .37, .7, .6, .25, rot, o, group)

    # ----- a building -----
    def home(self, f, i, rot, o, group, hero):
        """One bay of one floor: living room and bedroom behind the balcony, bathroom and kitchen, corridor, a rear room."""
        rng, z, m = self.rng, f * FH, -1 if i % 2 else 1      # neighbours are mirrored
        cx = -W / 2 + BAY * (i + .5)
        def add(mat, x, y, z0, w, d, h): self.b.add(mat, cx + m * x, y, z + z0, w, d, h, rot, o, group)
        front, back, h = -D / 2, D / 2, 2.75
        core = i in (2, 3)
        # Party wall, room walls (with door gaps), corridor.
        if i < BAYS - 1: self.b.add('wall', cx + BAY / 2, .8, z + .3, .24, D - 1.6, h, rot, o, group)
        add('wall', .35, front + 3.0, .3, .13, 4.4, h)
        add('wall', 2.2, front + 5.3, .3, 3.0, .13, h); add('wall', -.1, front + 6.6, .3, .13, 2.6, h)
        add('wall', 1.6, front + 7.9, .3, 3.5, .13, h); add('wall', 3.0, front + 6.6, .3, .13, 2.6, h)
        add('wall', -1.9, front + 9.6, .3, 3.6, .15, h); add('wall', 2.3, front + 9.6, .3, 2.7, .15, h)
        add('wall', -1.5, front + 11.4, .3, 4.4, .15, h); add('wall', 3.0, front + 11.4, .3, 1.4, .15, h)
        add('wall', .6, front + 13.6, .3, .13, 4.2, h)
        add('tile', 1.45, front + 6.6, .3, 2.95, 2.4, .02)
        # Bathroom, kitchen, bed, sofa.
        add('white', 2.5, front + 6.0, .3, .6, .5, .42); add('white', .5, front + 7.4, .3, 1.0, .55, .8); add('wood', 1.7, front + 7.5, .3, .8, .5, .8)
        add('grey', -3.3, front + 7.6, .3, .62, 3.2, .9); add('dark', -3.3, front + 6.9, 1.2, .5, .6, .03); add('steel', -3.3, front + 8.4, 1.2, .5, .7, .03)
        add('cloth', 2.0, front + 3.6, .3, 1.7, 2.1, .5); add('white', 2.0, front + 4.4, .8, 1.5, .4, .14); add('grey', 2.0, front + 3.0, .81, 1.72, 1.0, .05)
        add('grey', -3.0, front + 3.0, .3, .9, 2.2, .45); add('grey', -3.35, front + 3.0, .7, .25, 2.2, .4); add('wood', -1.6, front + 3.0, .3, .7, 1.1, .35)
        add('wood', -1.6, front + 5.4, .3, 1.5, .9, .74)
        for k in (-1, 1): add('dark', -1.6 + k * 1.0, front + 5.4, .3, .4, .45, .8)
        if core:
            for k in range(8): add('tile', -2.2 + k * .28, back - 2.4, .3 + k * .17, .27, 1.4, .17)
            add('steel', 2.2, back - 2.3, .3, 1.7, 1.8, h - .3)
        else:
            add('cloth', -1.9, back - 1.9, .3, 1.7, 2.1, .5); add('white', -1.9, back - 1.1, .8, 1.5, .4, .14)
            add('wood', 2.3, back - 2.6, .3, 1.3, .6, .74); add('wood', 3.3, front + 12.4, .3, .5, 1.6, 2.0)
        # Glazing and curtains, front and rear.
        gw = BAY - 1.0
        self.b.add('glass', cx, front + .25, z + .3, gw, .05, FH - .55, rot, o, group)
        for k in range(5): add('dark', -gw / 2 + gw * k / 4, front + .25, .3, .07, .09, FH - .55)
        add('dark', 0, front + .25, FH - .28, gw, .1, .08)
        for x in (-gw / 2 + .5, .75, gw / 2 - .5):
            if rng.random() < .9: add('cloth', x, front + .5, .32, rng.uniform(.6, 1.7), .08, h - .15)
        # Balcony: deck, rail, a table, chairs, a pot plant.
        add('rail', 0, front - 2.15, .3, BAY - 1.15, .04, 1.05); add('steel', 0, front - 2.15, 1.34, BAY - 1.15, .06, .05)
        chair = rng.choice(['yellow', 'red', 'cloth', 'wood', 'cloth', 'wood'])
        add('wood', -1.7, front - 1.1, .3, .7, .7, .5)
        for k in (-1, 1): add(chair, -1.7 + k * .85, front - 1.1, .3, .55, .6, .42); add(chair, -1.7 + k * 1.1, front - 1.1, .7, .1, .6, .4)
        if rng.random() < .6: add('cloth', 1.7, front - 1.0, .3, 1.8, .75, .42)
        c, s = math.cos(rot), math.sin(rot)
        px, py = cx + m * 3.0, front - 1.3
        if hero and rng.random() < .7:
            self.plant(self.shrubs, o[0] + px * c - py * s, o[1] + px * s + py * c, o[2] + z + .75, .9, group)
            self.b.add('white', px, py, z + .3, .5, .5, .45, rot, o, group)

    def building(self, x, y, rot=0.0, floors=FLOORS, hero=False):
        o, rng, c, s = (x, y, 0.0), self.rng, math.cos(rot), math.sin(rot)
        def at(px, py): return x + px * c - py * s, y + px * s + py * c
        for f in range(floors + 1):
            group = 'above' if hero and f > CUT else 'base'
            z = f * FH
            def add(mat, *a): self.b.add(mat, *a, rot, o, group)
            add('white', 0, -1.0, z, W + .5, D + 2.6, .3)            # slab, projecting as the balcony
            if f == floors:
                break
            add('floor', 0, .15, z + .28, W, D - .3, .025); add('deck', 0, -D / 2 - 1.05, z + .28, W, 2.1, .025)
            for i in range(BAYS):
                self.home(f, i, rot, o, group, hero)
                # Rear wall with windows.
                cx = -W / 2 + BAY * (i + .5)
                add('white' if i % 3 != 1 else 'brown', cx, D / 2, z, BAY, .3, FH)
                add('cityglass', cx, D / 2 + .13, z + 1.1, 2.6, .1, 1.5); add('white', cx, D / 2 + .2, z + 1.0, 2.8, .2, .1)
            for i in range(BAYS + 1):                                # broad piers between homes
                add('cream', -W / 2 + BAY * i, -D / 2 - 1.05, z, 1.05, 2.9, FH)
            for e in (-1, 1):                                        # end walls: brown at the back, small windows, corner balconies
                add('white', e * W / 2, -2.2, z, .35, 9.6, FH); add('brown', e * (W / 2 + .06), 5.55, z, .4, 5.9, FH)
                for wy in (-4.6, -.6, 5.4): add('cityglass', e * (W / 2 + .2), wy, z + 1.2, .12, .9, 1.3)
                add('white', e * (W / 2 + .95), -7.2, z, 1.9, 2.6, .3); add('rail', e * (W / 2 + 1.85), -7.2, z + .3, .04, 2.5, 1.0)
        # Roof terrace: planted strip at the front, deck, stair heads, umbrellas.
        g, z = 'above' if hero else 'base', floors * FH + .3
        def top(mat, *a): self.b.add(mat, *a, rot, o, g)
        top('deck', 0, 2.2, z, W - .6, D - 5.2, .06); top('lawn', 0, -4.6, z, W - 8, 5.6, .12)
        for e in (-1, 1):
            top('white', e * W / 2, .2, z, .35, D, 1.05); top('deck', e * (W / 2 - 2.4), -4.6, z + .02, 4.2, 5.8, .06)
        top('white', 0, D / 2, z, W + .4, .35, 1.05); top('white', 0, -D / 2 + .6, z, W, .3, .8)
        for i in range(BAYS + 1):
            top('cream', -W / 2 + BAY * i, -D / 2 - 1.05, z - .3, 1.05, 2.9, 2.1)
            top('dark', -W / 2 + BAY * i, -D / 2 - .5, z + 1.8, .3, .3, .9)
        for i in range(BAYS):                                        # slatted sunshade over the top balconies
            for k in range(14): top('white', -W / 2 + BAY * i + .75 + k * .46, -D / 2 - 1.1, z + .1, .12, 2.2, .16)
        for sx, sw in ((-8.5, 5.0), (8.5, 5.0), (0, 3.4)):
            top('white', sx, D / 2 - 1.5, z, sw, 3.0, 2.6); top('white', sx, D / 2 - 1.5, z + 2.6, sw + .4, 3.4, .2)
        for ux, uy in ((-W / 2 + 4, 4.6), (-W / 2 + 3, -1.2), (-W / 2 + 8, .8), (W / 2 - 4, 4.6), (W / 2 - 3, -1.2), (W / 2 - 8, .8)):
            self.umbrella(ux, uy, z + .06, rot, o, g)
        for _ in range(15 if hero else 11):
            self.plant(self.palms, *at(rng.uniform(-W / 2 + 5, W / 2 - 5), rng.uniform(-7.0, -2.4)), z, 3.7, g)
        for _ in range(26):
            self.plant(self.shrubs, *at(rng.uniform(-W / 2 + 4.6, W / 2 - 4.6), rng.uniform(-7.2, -6.2)), z, 1.0, g)
        for k in range(-3, 4):
            px, py = at(k * 6.2, 0); self.keep_out.append((px, py, 12.2))
        # Planting around the base.
        for k in range(46):
            a = rng.uniform(0, 6.28)
            px, py = (W / 2 + 4) * math.copysign(abs(math.cos(a)) ** .5, math.cos(a)), (D / 2 + 5.5) * math.copysign(abs(math.sin(a)) ** .5, math.sin(a)) - 1
            palm = k % 4 == 0
            self.plant(self.palms if palm else self.shrubs, *at(px, py), 0, 4.6 if palm else 1.5)

    def highlight(self):
        """The coloured panes over some of the main building's homes, and one picked out in white."""
        picked = {(0, 0), (4, 0), (2, 0), (3, 0), (1, 1), (4, 2), (3, 2), (1, 3), (3, 3), (4, 5), (3, 5), (2, 5), (0, 5), (0, 4), (1, 5)}
        for f, i in picked | {(2, 4)}:
            cx, cy, z, w, h = -W / 2 + BAY * (i + .5), -D / 2 - 2.33, f * FH + .32, BAY - 1.1, FH - .34
            pick = (f, i) == (2, 4)
            if not pick: self.b.add('pane', cx, cy, z, w, .03, h, group='lit')
            for dx, dz, ew, eh in ((0, 0, w, .1), (0, h - .1, w, .1), (-w / 2 + .05, 0, .1, h), (w / 2 - .05, 0, .1, h)):
                self.b.add('pick' if pick else 'edge', cx + dx, cy - .03, z + dz, ew, .03, eh, group='lit')
        for f in (1, 2, 4):                                          # and the end homes, for the corner view
            self.b.add('pane', -W / 2 - .3, -2.2, f * FH + .1, .03, 9.4, FH - .2, group='lit')

    def surroundings(self):
        rng, add = self.rng, self.b.add
        # Ground, winding paths, parking.
        link(bpy.data.objects.new('ground', new_mesh('ground', [(-1500, -1500, 0), (1500, -1500, 0), (1500, 1500, 0), (-1500, 1500, 0)], [(0, 1, 2, 3)], [self.mats['grass']])))
        self.strip('path', [(-330, -10), (-190, -52), (-90, -44), (-30, -36), (40, -40), (110, -22), (150, 40), (170, 130), (260, 260)], 5.5)
        self.strip('path', [(-46, -34), (-37, -8), (-34, 18), (-8, 25), (26, 21), (38, 4), (40, -36)], 2.4, .07)
        self.strip('path', [(-120, -46), (-150, -90), (-120, -170), (-160, -300)], 2.0)
        self.strip('asphalt', [(-120, 330), (-20, 190), (30, 112), (100, 88), (180, 140), (300, 150)], 11)
        add('asphalt', 66, 74, .05, 64, 26, .04, -.25); self.keep_out += [(48, 78, 18), (84, 70, 18)]
        for k in range(17):
            cx, cy = 38 + k * 3.4, 88.5 - k * .87
            add('white', cx - 1.6, cy, .1, .12, 4.6, .02, -.25)
            if rng.random() < .65:
                col, o = rng.choice(['white', 'dark', 'steel', 'grey', 'red']), (cx, cy, .1)
                add(col, 0, 0, .3, 1.8, 4.3, .65, -.25, o); add('cityglass', 0, -.2, .95, 1.6, 2.3, .55, -.25, o); add(col, 0, -.2, 1.45, 1.5, 1.9, .06, -.25, o)
        # Neighbours: a terracotta-gold hotel round a pool, terraced towers, low houses.
        for hx, hy, hw, hr in ((124, 150, 62, .15), (96, 172, 44, 1.45), (150, 178, 40, 1.75)):
            for f in range(6):
                add('hotel', 0, 0, f * 3.3, hw, 15, .7, hr, (hx, hy, 0)); add('dark', 0, 0, f * 3.3 + .7, hw - 1.4, 13.6, 2.6, hr, (hx, hy, 0))
                for k in range(int(hw / 3.6)): add('hotel', -hw / 2 + 1.8 + k * 3.6, 0, f * 3.3 + .7, .8 if k % 2 else 1.7, 14.8, 2.6, hr, (hx, hy, 0))
            add('hotel', 0, 0, 19.8, hw, 15, .9, hr, (hx, hy, 0)); add('deck', 0, 0, 20.7, hw - 2, 13, .05, hr, (hx, hy, 0))
            self.keep_out.append((hx, hy, hw * .55))
        add('water', 124, 172, .1, 22, 11, .1, .15)
        for tx, ty, tr, th in ((-66, 190, .2, 17), (-150, 170, .35, 15), (70, 300, -.1, 18), (-40, 330, 0, 19), (232, 210, .3, 18), (250, 96, .5, 15), (222, 20, .8, 13)):
            for f in range(th):
                add('city', 0, 0, f * 3.4, 38, 22, .9, tr, (tx, ty, 0)); add('cityglass', 0, 0, f * 3.4 + .9, 36, 20, 2.5, tr, (tx, ty, 0))
                for k in range(8): add('city', -18.4 + k * 5.26, 0, f * 3.4 + .9, .35, 21.6, 2.5, tr, (tx, ty, 0))
            add('city', 0, 0, th * 3.4, 39, 23, 1.2, tr, (tx, ty, 0)); add('city', 0, 0, th * 3.4, 14, 10, 5, tr, (tx, ty, 0))
            self.keep_out.append((tx, ty, 24))
        for _ in range(230):
            a, r = rng.uniform(-.5, 3.6), rng.uniform(270, 760)
            hx, hy, hr = r * math.cos(a), r * math.sin(a), rng.uniform(0, 3)
            if not self.free(hx, hy, 12): continue
            add(rng.choice(['white', 'city', 'cream']), 0, 0, 0, rng.uniform(10, 26), rng.uniform(9, 15), rng.uniform(4, 12), hr, (hx, hy, 0)); self.keep_out.append((hx, hy, 12))
        # Scrub, thicker close by; trees and palms in groups.
        for k in range(9): self.keep_out.append((-24 + k * 6, -17, 5.5))   # keeps the front in view
        for k in range(7): self.keep_out.append((-14 + k * 4.7, -56, 13))
        def scatter(kinds, count, reach, size, margin, mask=0.0):
            for _ in range(count):
                r, a = reach * rng.random() ** .62, rng.uniform(0, 6.28)
                x, y = 10 + r * math.cos(a), r * math.sin(a)
                if mask and math.sin(x * .05 + 1) + math.sin(y * .043 + x * .02) + rng.uniform(-.7, .7) < mask: continue
                if kinds is not self.shrubs and abs(x) < 36 and -80 < y < 0: continue   # the front stays in view
                if self.free(x, y, margin): self.plant(kinds, x, y, -.1, size)
        scatter(self.shrubs, 17000, 330, 3.4, .5); scatter(self.trees, 2300, 420, 9.0, 3, .15); scatter(self.palms, 420, 160, 8.0, 1.5)

    def finish(self):
        for (group, mat), (verts, faces) in self.b.data.items():
            link(bpy.data.objects.new(mat, new_mesh(mat, verts, faces, [self.mats[mat]])), group)


def sky(scene):
    world = scene.world = bpy.data.worlds.new('sky')
    n, links = nodes(world)
    bg = next(x for x in n if x.type == 'BACKGROUND')
    coord, sep, grad = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeValToRGB')
    e = grad.color_ramp.elements
    e[0].position, e[0].color, e[1].position, e[1].color = 0.0, (.62, .62, .62, 1), .5, (.17, .27, .42, 1)
    tex, stretch, ramp, mix = n.new('ShaderNodeTexNoise'), n.new('ShaderNodeMapping'), n.new('ShaderNodeValToRGB'), n.new('ShaderNodeMixRGB')
    stretch.inputs['Scale'].default_value = (1, 1, 3.2)
    tex.inputs['Scale'].default_value, tex.inputs['Detail'].default_value, tex.inputs['Roughness'].default_value = 3.4, 9, .56
    c = ramp.color_ramp.elements
    c[0].position, c[1].position = .46, .60
    mix.inputs[2].default_value = (.92, .89, .85, 1)
    links.new(coord.outputs['Generated'], sep.inputs[0]); links.new(sep.outputs['Z'], grad.inputs[0])
    links.new(coord.outputs['Generated'], stretch.inputs[0]); links.new(stretch.outputs[0], tex.inputs['Vector']); links.new(tex.outputs[0], ramp.inputs[0])
    links.new(ramp.outputs[0], mix.inputs[0]); links.new(grad.outputs[0], mix.inputs[1]); links.new(mix.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = .85


# ---------- camera and film ----------
def pose(stop):
    (x, y, z), az, el, dist = STOPS[stop]
    return np.array([x, y, z, az, el, dist], float)


def ease(t):
    return t ** 3 * (t * (6 * t - 15) + 10)


def between(a, b, t):
    p = pose(a) + (pose(b) - pose(a)) * ease(t)
    p[5] = math.exp(math.log(pose(a)[5]) * (1 - ease(t)) + math.log(pose(b)[5]) * ease(t))
    return p


def place(cam, p, frame):
    az, el = math.radians(p[3]), math.radians(p[4])
    away = Vector((math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el)))
    cam.location = Vector(p[:3]) + away * p[5]
    cam.rotation_mode, cam.rotation_quaternion = 'QUATERNION', away.to_track_quat('Z', 'Y')
    cam.keyframe_insert('location', frame=frame); cam.keyframe_insert('rotation_quaternion', frame=frame)


def show(state):
    for group, objects in GROUPS.items():
        hidden = (group == 'lit' and state != 'lit') or (group == 'above' and state == 'plan')
        for o in objects:
            if o.hide_render != hidden: o.hide_render = hidden


def setup(small):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene, w = bpy.context.scene, World()
    w.building(0, 0, hero=True); w.building(66, 26, -.5); w.building(-64, 40, .45); w.building(6, 66, .12, floors=4)
    w.highlight(); w.surroundings(); w.finish()
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy, sun.data.angle, sun.data.color = 5.2, .012, (1.0, .80, .58)
    sun.rotation_euler = (math.radians(61), 0, math.radians(-38))    # low, from the front left
    scene.collection.objects.link(sun)
    sky(scene)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.lens, cam.data.clip_end = 35, 4000
    scene.collection.objects.link(cam); scene.camera = cam
    r, c = scene.render, scene.cycles
    r.engine, r.fps, r.use_persistent_data = 'CYCLES', FPS, True
    r.resolution_x, r.resolution_y, r.resolution_percentage = 1200, 500, 60 if small else 100
    c.device, c.use_adaptive_sampling, c.adaptive_threshold, c.use_light_tree = 'CPU', True, .05, False
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces, c.caustics_reflective = 4, 2, 2, 8, False
    c.use_denoising, c.denoiser, c.denoising_prefilter = True, 'OPENIMAGEDENOISE', 'FAST'
    r.motion_blur_shutter = .55
    v = scene.view_settings
    v.view_transform, v.look, v.exposure = 'AgX', 'AgX - High Contrast', .25
    r.image_settings.file_format = 'PNG'
    return scene, cam


def grade(img):
    """Darker edges and a dark left side, as in a viewer with a list on the left."""
    h, w = img.shape[:2]
    y, x = np.mgrid[0:h, 0:w]
    x, y = x / w, y / h
    edge = 1 - .42 * np.clip(((x - .54) / .62) ** 2 + ((y - .5) / .80) ** 2 - .12, 0, 1)
    left = 1 - .5 * np.clip((.30 - x) / .30, 0, 1) ** 1.2
    return np.clip(img * (edge * left)[..., None], 0, 255)


def main():
    mode, out = sys.argv[1], sys.argv[2]
    scene, cam = setup(mode == 'stills')
    os.makedirs(out, exist_ok=True)

    def render(path, samples, blur=False, frame=1):
        if os.path.exists(path): return
        scene.cycles.samples, scene.render.use_motion_blur, scene.render.filepath = samples, blur, path
        scene.frame_set(frame)
        bpy.ops.render.render(write_still=True)

    def still(stop, state, samples):
        path = f'{out}/{stop}-{state}.png'
        cam.animation_data_clear(); place(cam, pose(stop), 1); show(state); render(path, samples)
        return path

    if mode == 'stills':
        only = sys.argv[3:]
        for stop, state in (('site', 'plain'), ('side', 'plain'), ('corner', 'lit'), ('front', 'lit'), ('top', 'plain'), ('top', 'plan'), ('home', 'plan')):
            if not only or stop in only: still(stop, state, 10)
        return

    load = lambda p: np.asarray(Image.open(p).convert('RGB'), float)
    os.makedirs(f'{out}/film', exist_ok=True)
    count = 0
    def write(img):
        nonlocal count
        count += 1
        Image.fromarray(grade(img).astype('uint8')).save(f'{out}/film/{count:04d}.png')
    for step in FILM:
        frames = round(step[-1] * FPS)
        if step[0] == 'hold':
            img = load(still(step[1], step[2], 40))
            for _ in range(frames): write(img)
        elif step[0] == 'fade':
            a, b = load(still(step[1], step[2], 40)), load(still(step[1], step[3], 40))
            for k in range(frames): write(a + (b - a) * (k + 1) / (frames + 1))
        else:
            _, a, b, state, _ = step
            cam.animation_data_clear(); show(state)
            for k in range(-1, frames + 2): place(cam, between(a, b, min(1, max(0, k / frames))), k + 10)
            for k in range(1, frames):
                path = f'{out}/{a}-{b}-{k:03d}.png'
                render(path, 9, True, k + 10); write(load(path))


main()
