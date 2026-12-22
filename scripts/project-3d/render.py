"""Renders the illustrative 3D project loops used by ProjectCover (Blender as a Python module, Cycles on the CPU).

  uv venv -p 3.13 bl && uv pip install -p bl bpy
  bl/bin/python scripts/project-3d/render.py tower OUT_DIR [first last [step]]   # tower | highrise | villas | township
  ffmpeg -framerate 24 -i OUT_DIR/tower/%04d.png ...                            # see README.md here

The buildings are invented: they show a type of project, never the real design.
"""
import math
import random
import sys

import bpy
from mathutils import Vector

FPS, SECONDS = 24, 8
FRAMES = FPS * SECONDS
GOLD = (1.0, 0.50, 0.12)


# ---------- materials ----------
def material(name, color, rough=0.7, metal=0.0, noise=None, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, links = m.node_tree.nodes, m.node_tree.links
    b = next(x for x in n if x.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    if noise:
        other, scale = noise
        coord, tex, ramp = n.new('ShaderNodeNewGeometry'), n.new('ShaderNodeTexNoise'), n.new('ShaderNodeValToRGB')
        tex.inputs['Scale'].default_value = scale
        tex.inputs['Detail'].default_value = 6
        ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.35, 0.65
        ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = (*color, 1), (*other, 1)
        links.new(coord.outputs['Position'], tex.inputs['Vector'])
        links.new(tex.outputs[0], ramp.inputs[0])
        links.new(ramp.outputs[0], b.inputs['Base Color'])
    return m


def smooth(x):
    x = min(1, max(0, x))
    return x * x * (3 - 2 * x)


def highlight_material():
    """Homes that light up while the camera is close, then fade before the loop restarts."""
    m = material('highlight', (0.30, 0.17, 0.06), 0.25)
    b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
    b.inputs['Emission Color'].default_value = (*GOLD, 1)
    s = b.inputs['Emission Strength']
    m.cycles.emission_sampling = 'NONE'   # a glow only: much faster than treating every home as a lamp
    for f in range(1, FRAMES + 2, 4):
        t = (f - 1) / FPS
        s.default_value = 0.1 + 0.75 * smooth((t - 1.6) / 1.3) * (1 - smooth((t - 5.3) / 1.3))
        s.keyframe_insert('default_value', frame=f)
    return m


# ---------- geometry: boxes gathered per material, one mesh each ----------
class Boxes:
    def __init__(self):
        self.data = {}

    def add(self, mat, cx, cy, z0, w, d, h, rot=0.0, origin=(0, 0, 0)):
        verts, faces = self.data.setdefault(mat, ([], []))
        i, c, s = len(verts), math.cos(rot), math.sin(rot)
        for z in (z0, z0 + h):
            for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                x, y = cx + sx * w / 2, cy + sy * d / 2
                verts.append((origin[0] + x * c - y * s, origin[1] + x * s + y * c, origin[2] + z))
        faces += [(i + a, i + b, i + e, i + g) for a, b, e, g in
                  ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))]

    def build(self, mats):
        for name, (verts, faces) in self.data.items():
            mesh = bpy.data.meshes.new(name)
            mesh.from_pydata(verts, [], faces)
            mesh.materials.append(mats[name])
            bpy.context.collection.objects.link(bpy.data.objects.new(name, mesh))


def tree_mesh(mats, rng, palm=False):
    """One tree about 1 unit tall, instanced many times."""
    verts, faces, idx = [], [], []

    def tube(r0, r1, h, bend=0.0):
        base = len(verts)
        for r, z, x in ((r0, 0, 0), (r1, h, bend)):
            verts.extend((x + r * math.cos(a * math.pi / 3), r * math.sin(a * math.pi / 3), z) for a in range(6))
        for a in range(6):
            faces.append((base + a, base + (a + 1) % 6, base + 6 + (a + 1) % 6, base + 6 + a)); idx.append(0)

    if palm:
        tube(0.03, 0.02, 0.85, 0.05)
        for k in range(13):
            a, lift = k * 2.4, 0.10 + 0.10 * rng.random()
            prev = None
            for s in range(5):
                r = s * 0.11
                z = 0.85 + lift * math.sin(s * 0.9) - 0.018 * s * s
                w = 0.05 * (1 - abs(s - 1.8) / 3.4)
                p = (0.05 + r * math.cos(a), r * math.sin(a))
                nx, ny = -math.sin(a) * w, math.cos(a) * w
                verts.extend(((p[0] + nx, p[1] + ny, z - 0.02), (p[0], p[1], z + 0.012), (p[0] - nx, p[1] - ny, z - 0.02)))
                cur = len(verts) - 3
                if prev is not None:
                    faces.extend(((prev, prev + 1, cur + 1, cur), (prev + 1, prev + 2, cur + 2, cur + 1))); idx.extend((1, 1))
                prev = cur
    else:
        tube(0.035, 0.02, 0.5)
        # Leaves as many small tilted quads on a few overlapping crowns: reads as foliage from above and at a distance.
        crowns = [(rng.uniform(-.16, .16), rng.uniform(-.16, .16), rng.uniform(.5, .78), rng.uniform(.17, .27)) for _ in range(6)]
        for cx, cy, cz, r in crowns:
            for _ in range(420):
                v = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized()
                p = Vector((cx, cy, cz)) + v * r * rng.uniform(0.8, 1.05)
                n = (v + Vector((rng.gauss(0, .5), rng.gauss(0, .5), rng.gauss(0, .5)))).normalized()
                t = n.orthogonal().normalized() * 0.02
                u = n.cross(t)
                b = len(verts)
                verts.extend((p + t, p + u, p - t, p - u)); faces.append((b, b + 1, b + 2, b + 3)); idx.append(1)
    mesh = bpy.data.meshes.new('palm' if palm else 'tree')
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    mesh.materials.append(mats['bark']); mesh.materials.append(mats['palm' if palm else 'leaf'])
    mesh.polygons.foreach_set('material_index', idx)
    return mesh


class World:
    def __init__(self, seed):
        self.rng = random.Random(seed)
        self.b = Boxes()
        self.keep_out = []   # (cx, cy, radius) without trees
        self.mats = {
            'white': material('white', (0.72, 0.68, 0.61), 0.75),
            'warm': material('warm', (0.42, 0.29, 0.19), 0.7),
            'dark': material('dark', (0.055, 0.06, 0.07), 0.5),
            'glass': material('glass', (0.035, 0.055, 0.075), 0.06, coat=0.6),
            'rail': material('rail', (0.22, 0.30, 0.34), 0.08, coat=0.4),
            'lit': highlight_material(),
            'grass': material('grass', (0.05, 0.095, 0.022), 0.95, noise=((0.15, 0.15, 0.05), 0.06)),
            'lawn': material('lawn', (0.075, 0.16, 0.03), 0.95, noise=((0.10, 0.20, 0.045), 0.5)),
            'deck': material('deck', (0.36, 0.25, 0.16), 0.8),
            'path': material('path', (0.46, 0.41, 0.34), 0.9),
            'road': material('road', (0.055, 0.057, 0.06), 0.9),
            'water': material('water', (0.02, 0.22, 0.28), 0.04, coat=1.0),
            'city': material('city', (0.40, 0.40, 0.40), 0.8),
            'accent': material('accent', (0.72, 0.27, 0.045), 0.7),
            'bark': material('bark', (0.12, 0.08, 0.05), 0.9),
            'leaf': material('leaf', (0.035, 0.085, 0.018), 0.8, noise=((0.12, 0.17, 0.035), 0.12)),
            'palm': material('palm', (0.06, 0.13, 0.03), 0.6),
            'umbrella': material('umbrella', (0.80, 0.76, 0.68), 0.8),
        }
        self.trees = [tree_mesh(self.mats, self.rng) for _ in range(3)]
        self.palm = tree_mesh(self.mats, self.rng, palm=True)

    def tree(self, x, y, z=0.0, size=8.0, palm=False):
        o = bpy.data.objects.new('t', self.palm if palm else self.rng.choice(self.trees))
        o.location = (x, y, z)
        s = size * self.rng.uniform(0.75, 1.25)
        o.scale = (s, s, s * self.rng.uniform(0.9, 1.1))
        o.rotation_euler[2] = self.rng.uniform(0, 6.28)
        bpy.context.collection.objects.link(o)

    def forest(self, count, reach, height=lambda x, y: 0.0, size=9.0, palms=0.12):
        for _ in range(count):
            r, a = reach * math.sqrt(self.rng.random()), self.rng.uniform(0, 6.28)
            x, y = r * math.cos(a), r * math.sin(a)
            if any((x - cx) ** 2 + (y - cy) ** 2 < q * q for cx, cy, q in self.keep_out):
                continue
            self.tree(x, y, height(x, y) - 0.1, size, self.rng.random() < palms)

    def strip(self, mat, points, width, z, height=None):
        """A road or path along a smooth line."""
        verts, faces = [], []
        line = [catmull(points, i / 12, closed=False) for i in range((len(points) - 1) * 12 + 1)]
        for i, p in enumerate(line):
            q, o = line[min(i + 1, len(line) - 1)], line[max(i - 1, 0)]
            d = Vector((q[0] - o[0], q[1] - o[1], 0)).normalized()
            for s in (-1, 1):
                x, y = p[0] - d.y * s * width / 2, p[1] + d.x * s * width / 2
                verts.append((x, y, z + (height(x, y) if height else 0)))
            if i:
                k = 2 * i
                faces.append((k - 2, k - 1, k + 1, k))
            self.keep_out.append((p[0], p[1], width / 2 + 2.5))
        mesh = bpy.data.meshes.new('strip')
        mesh.from_pydata(verts, [], faces)
        mesh.materials.append(self.mats[mat])
        bpy.context.collection.objects.link(bpy.data.objects.new('strip', mesh))

    def city(self, count, inner, outer, low, high):
        for _ in range(count):
            a, r = self.rng.uniform(0, 6.28), self.rng.uniform(inner, outer)
            x, y, rot = r * math.cos(a), r * math.sin(a), self.rng.uniform(0, 1.57)
            w, d, h = self.rng.uniform(16, 30), self.rng.uniform(14, 24), self.rng.uniform(low, high)
            o = (x, y, 0)
            for f in range(int(h / 3.4)):
                self.b.add('glass', 0, 0, f * 3.4 + 1.0, w - 0.8, d - 0.8, 2.4, rot, o)
                self.b.add('city', 0, 0, f * 3.4, w, d, 1.0, rot, o)
            self.b.add('city', 0, 0, int(h / 3.4) * 3.4, w * 0.5, d * 0.5, 4, rot, o)
            self.keep_out.append((x, y, max(w, d) * 0.75))

    def block(self, x, y, w, d, floors, rot=0.0, base=0.0, bay=5.2, trim='warm', lit=0.3, fh=3.3, roof=True, crown=False):
        """An apartment block: recessed glass, slabs that project as balconies, fins between homes, a planted roof."""
        o, add = (x, y, base), lambda m, *a: self.b.add(m, *a, rot, (x, y, base))
        rng, n, m = self.rng, max(2, round(w / bay)), max(2, round(d / bay))
        bw, bd = w / n, d / m
        for f in range(floors):
            z = f * fh
            add('white', 0, 0, z, w + 2.6, d + 2.6, 0.32)
            add('dark', 0, 0, z + 0.32, w - 0.7, d - 0.7, fh - 0.32)
            for i in range(n):
                cx = -w / 2 + bw * (i + 0.5)
                for s in (-1, 1):
                    on = f > 0 and rng.random() < lit
                    add('lit' if on else 'glass', cx, s * (d / 2 - 0.3), z + 0.35, bw - 1.1, 0.12, fh - 0.75)
                    add('dark', cx + bw * 0.12, s * (d / 2 - 0.22), z + 0.35, 0.09, 0.1, fh - 0.75)
                    add('rail', cx, s * (d / 2 + 1.2), z + 0.32, bw - 0.7, 0.06, 1.0)
                    if rng.random() < 0.3:
                        add('leaf', cx + rng.uniform(-1.4, 1.4), s * (d / 2 + 0.85), z + 0.32, 1.1, 0.4, 0.9)
            for j in range(m):
                cy = -d / 2 + bd * (j + 0.5)
                for s in (-1, 1):
                    solid = j % 2 == 1
                    add(trim if solid else ('lit' if f and rng.random() < lit * .7 else 'glass'), s * (w / 2 - 0.3), cy, z + 0.32, 0.14, bd - (0.1 if solid else 1.0), fh - 0.4)
                    if not solid:
                        add('rail', s * (w / 2 + 1.2), cy, z + 0.32, 0.06, bd - 0.7, 1.0)
        top = floors * fh
        for i in range(n + 1):   # fins run the full height
            cx = -w / 2 + bw * i
            for s in (-1, 1):
                add('white' if i % 2 == 0 else trim, cx, s * (d / 2 + 0.45), 0, 0.42, 1.75, top)
        add('white', 0, 0, top, w + 2.6, d + 2.6, 0.4)
        for s in (-1, 1):
            add('white', 0, s * (d / 2 + 1.15), top, w + 2.6, 0.3, 1.3)
            add('white', s * (w / 2 + 1.15), 0, top, 0.3, d + 2.6, 1.3)
        self.keep_out.append((x, y, max(w, d) * 0.62 + 2))
        if not roof:
            return top + base
        z = top + 0.4
        add('deck', -w * 0.18, 0, z, w * 0.52, d * 0.86, 0.1)
        add('lawn', w * 0.3, -d * 0.12, z, w * 0.3, d * 0.6, 0.14)
        add('white', w * 0.3, d * 0.33, z, w * 0.24, d * 0.22, 3.4)
        add(trim, w * 0.3, d * 0.33, z + 3.4, w * 0.27, d * 0.27, 0.3)
        for k in range(7):   # pergola
            add(trim, -w * 0.36 + k * w * 0.05, d * 0.2, z + 2.6, 0.18, d * 0.32, 0.18)
        for px, py in ((-w * 0.37, d * 0.05), (-w * 0.05, d * 0.05), (-w * 0.37, d * 0.35), (-w * 0.05, d * 0.35)):
            add(trim, px, py, z, 0.2, 0.2, 2.6)
        for k in range(3):
            ux, uy = -w * 0.34 + k * w * 0.13, -d * 0.25
            add('umbrella', ux, uy, z + 2.2, 2.4, 2.4, 0.12)
            add('dark', ux, uy, z, 0.1, 0.1, 2.2)
            add('umbrella', ux + 1.6, uy, z + 0.1, 0.8, 1.9, 0.35)
        c, s = math.cos(rot), math.sin(rot)
        for _ in range(5):
            px, py = w * rng.uniform(0.17, 0.43), d * rng.uniform(-0.4, 0.12)
            self.tree(x + px * c - py * s, y + px * s + py * c, base + z, 4.2, palm=True)
        if crown:   # a lit frame on top of the tower
            for px in (-1, 1):
                for py in (-1, 1):
                    add('white', px * w * 0.48, py * d * 0.48, z, 0.9, 0.9, 9)
            for s in (-1, 1):
                add('white', 0, s * d * 0.48, z + 8.2, w * 0.96 + 0.9, 0.9, 0.9)
                add('white', s * w * 0.48, 0, z + 8.2, 0.9, d * 0.96, 0.9)
                add('lit', 0, s * d * 0.48, z + 8.0, w * 0.9, 0.3, 0.2)
        return top + base

    def pool(self, x, y, w, d, z=0.0, rot=0.0):
        o = (x, y, z)
        self.b.add('deck', 0, 0, 0.02, w + 7, d + 7, 0.22, rot, o)
        self.b.add('white', 0, 0, 0.2, w + 0.8, d + 0.8, 0.12, rot, o)
        self.b.add('water', 0, 0, 0.2, w, d, 0.16, rot, o)
        for k in range(int(w / 3)):
            self.b.add('umbrella', -w / 2 + 1.5 + k * 3, d / 2 + 2, 0.24, 0.8, 2.0, 0.4, rot, o)
        self.keep_out.append((x, y, max(w, d) * 0.6 + 4))

    def ground(self, reach=900, height=None, mat='grass'):
        n = 150 if height else 2
        # Finer in the middle, where the camera is.
        axis = [reach * math.copysign(abs(t) ** 1.8, t) for t in (2 * i / (n - 1) - 1 for i in range(n))]
        verts = [(x, y, height(x, y) if height else 0) for y in axis for x in axis]
        faces = [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(n - 1) for i in range(n - 1)]
        mesh = bpy.data.meshes.new('ground')
        mesh.from_pydata(verts, [], faces)
        mesh.materials.append(self.mats[mat])
        mesh.polygons.foreach_set('use_smooth', [True] * len(faces))
        bpy.context.collection.objects.link(bpy.data.objects.new('ground', mesh))


# ---------- the four project types: each returns its camera stops (position, look-at) ----------
def tower(w):
    w.ground()
    top = w.block(0, 0, 30, 24, 26, rot=0.25, lit=0.22, crown=True)
    w.b.add('white', 0, 0, 0, 62, 50, 6, 0.25); w.b.add('lawn', 0, 0, 6, 59, 47, 0.2, 0.25)
    w.pool(-20, -21, 22, 8, 6.1, 0.25)
    for a in range(22):
        w.tree(29 * math.cos(a * .2856) * 1.0, 23 * math.sin(a * .2856), 6.1, 6, palm=a % 2 == 0)
    w.keep_out.append((0, 0, 42))
    w.strip('road', [(-420, -90), (-120, -62), (0, -58), (130, -70), (420, -130)], 15, 0.06)
    w.strip('path', [(-60, 60), (-48, 10), (-52, -40), (-20, -48), (40, -46), (56, 0), (40, 52), (-20, 56), (-60, 60)], 3.5, 0.08)
    w.city(34, 120, 420, 25, 75)
    w.forest(5000, 520)
    return [((150, -175, 120), (0, 0, 42)), ((92, -88, 74), (0, 0, 56)), ((30, -66, 66), (0, 0, 62)),
            ((-46, -64, 104), (0, 0, 76)), ((-120, -110, 150), (0, 0, 52)), ((-20, -215, 160), (0, 0, 40))], top


def highrise(w):
    w.ground()
    for x, y, f, r in ((-46, 14, 15, 0.12), (0, -4, 19, 0.0), (47, 14, 16, -0.12)):
        w.block(x, y, 32, 18, f, rot=r, lit=0.26)
    w.pool(0, -42, 30, 10)
    w.b.add('lawn', 0, -44, 0, 130, 42, 0.05)
    w.keep_out.append((-35, -40, 24)); w.keep_out.append((35, -40, 24))
    for k in range(18):
        w.tree(-60 + k * 7, -64 + 3 * math.sin(k), 0, 8, palm=True)
    w.strip('path', [(-80, -20), (-50, -30), (-24, -30), (0, -29), (24, -30), (50, -30), (80, -20)], 3.5, 0.1)
    w.strip('road', [(-420, -120), (-140, -86), (0, -78), (140, -86), (420, -60)], 14, 0.06)
    w.city(30, 150, 420, 18, 60)
    w.forest(5000, 520)
    return [((165, -165, 105), (0, 0, 24)), ((80, -98, 52), (4, 0, 32)), ((14, -80, 38), (0, 0, 37)),
            ((-54, -74, 78), (-10, 0, 50)), ((-130, -120, 120), (0, 0, 26)), ((0, -220, 135), (0, 0, 18))], 0


def township(w):
    w.ground()
    for x, y, f, r, d in ((-42, 30, 8, 0.0, 16), (4, 38, 9, 0.0, 16), (50, 30, 8, 0.0, 16),
                          (-58, -22, 7, 1.5708, 15), (66, -22, 7, 1.5708, 15)):
        w.block(x, y, 38, d, f, rot=r, trim='accent', lit=0.24)
    w.b.add('lawn', 4, -16, 0, 96, 62, 0.05)
    w.pool(4, -6, 26, 10)
    for k in range(4):   # sports court and play areas
        w.b.add(('accent', 'path', 'accent', 'deck')[k], -26 + k * 20, -32, 0.05, 13, 9, 0.06)
    w.keep_out.append((4, -16, 52))
    for k in range(16):
        w.tree(-40 + k * 6, -44, 0, 6.5, palm=k % 2 == 0)
        w.tree(-36 + k * 5.4, 14, 0, 5.5)
    w.strip('road', [(-420, -40), (-150, -74), (0, -66), (150, -74), (420, -140)], 13, 0.06)
    w.city(26, 170, 430, 14, 45)
    w.forest(5000, 520)
    return [((140, -150, 92), (4, 0, 8)), ((74, -84, 36), (4, 14, 14)), ((12, -52, 24), (4, 34, 15)),
            ((-44, -62, 58), (0, 20, 12)), ((-120, -112, 104), (4, 0, 6)), ((4, -190, 120), (4, 0, 2))], 0


def villas(w):
    def hill(x, y):   # a gentle slope up to wooded ridges
        r = math.hypot(x, y)
        far = smooth((r - 120) / 420)
        return 0.10 * max(-60, min(y, 160)) + far * (46 + 34 * math.sin(x * .011 + 1) + 26 * math.sin(y * .014 + x * .006))
    w.ground(height=hill)
    plots = [(-62, -34), (-22, -40), (20, -40), (62, -34), (-70, 14), (-26, 8), (22, 8), (68, 14), (-46, 56), (0, 54), (46, 56)]
    for i, (x, y) in enumerate(plots):
        z, r = hill(x, y) + 0.6, w.rng.uniform(-0.12, 0.12)
        o = (x, y, z)
        def add(m, *a): w.b.add(m, *a, r, o)
        add('path', 0, -2, -4, 27, 25, 4.0)
        add('lawn', 0, -2, 0, 26, 24, 0.08)
        # Ground floor, projecting first floor, glass between, timber screens.
        add('white', 0, 3, 0, 17, 10, 0.35); add('dark', 0, 3, .3, 15.4, 8.4, 3.2)
        add('lit' if i % 3 != 1 else 'glass', -1.5, -1.25, .4, 10, .15, 2.9); add('warm', 5.6, -1.3, .35, 3.2, .3, 3.1)
        add('white', 0, 2.4, 3.5, 18, 11.4, .4)
        side = 1 if i % 2 else -1
        add('white', side * 3, 2.6, 3.9, 11, 9.6, 3.3); add('lit' if i % 3 == 1 else 'glass', side * 3, -2.24, 4.3, 8, .12, 2.5)
        add('glass', side * 8.54, 2.6, 4.4, .12, 6, 2.3)
        for k in range(9): add('warm', side * -.2 - side * k * .32, -2.45, 3.9, .12, .3, 3.3)
        add('rail', -side * 6, -3.1, 3.9, 6, .07, 1.0)
        add('white', side * 3, 2.4, 7.2, 12.6, 11.4, .35); add('dark', side * 3, 4, 7.55, 5, 3, .12)
        w.b.add('deck', -2, -8, .08, 14, 6, .12, r, o); w.b.add('water', -2, -8.4, .12, 10, 3.2, .14, r, o)
        for k in range(3): add('umbrella', -6 + k * 2.4, -5.9, .2, .8, 1.8, .4)
        w.keep_out.append((x, y, 16.5))
        for px, py, palm in ((11, -11, True), (-11.5, 8, False), (11.5, 7, False), (-11, -12, True)):
            w.tree(x + px, y + py, z, 6, palm)
    w.strip('road', [(-420, -120), (-140, -76), (-60, -62), (0, -64), (70, -60), (160, -80), (420, -60)], 8, 0.5, hill)
    w.strip('road', [(-96, -66), (-97, -14), (-48, -13), (0, -16), (46, -13), (96, -14)], 5.5, 0.5, hill)
    w.strip('road', [(-97, -14), (-98, 36), (-46, 34), (0, 31), (46, 34), (98, 36)], 5.5, 0.5, hill)
    w.forest(6500, 480, hill, 10, 0.05)
    return [((135, -150, 88), (0, 5, 0)), ((76, -92, 36), (30, -20, 2)), ((38, -88, 20), (21, -36, 1)),
            ((-34, -92, 32), (-16, -26, 3)), ((-122, -110, 84), (0, 8, 2)), ((0, -185, 108), (0, 0, 0))], 0


SCENES = {'tower': tower, 'highrise': highrise, 'township': township, 'villas': villas}


# ---------- camera, light, render ----------
def catmull(points, u, closed=True):
    n = len(points)
    i, t = int(math.floor(u)), u - math.floor(u)
    at = (lambda k: Vector(points[k % n])) if closed else (lambda k: Vector(points[max(0, min(n - 1, k))]))
    a, b, c, d = at(i - 1), at(i), at(i + 1), at(i + 2)
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)


def main():
    kind, out = sys.argv[1], sys.argv[2]
    first, last, step = (int(x) for x in (sys.argv[3:6] + ['1', str(FRAMES), '1'][len(sys.argv) - 3:]))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    w = World(seed=len(kind) * 7)
    stops, _ = SCENES[kind](w)
    w.b.build(w.mats)

    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy, sun.data.angle, sun.data.color = 5.6, 0.02, (1.0, 0.76, 0.50)
    sun.rotation_euler = (math.radians(62), 0, math.radians(48))
    scene.collection.objects.link(sun)
    world = scene.world = bpy.data.worlds.new('sky')
    world.use_nodes = True
    n, links = world.node_tree.nodes, world.node_tree.links
    coord, sep, ramp = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeValToRGB')
    bg = next(x for x in n if x.type == 'BACKGROUND')
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[0].position = (0.80, 0.62, 0.46, 1), 0.0
    ramp.color_ramp.elements[1].color, ramp.color_ramp.elements[1].position = (0.16, 0.30, 0.52, 1), 0.45
    links.new(coord.outputs['Generated'], sep.inputs[0]); links.new(sep.outputs['Z'], ramp.inputs[0]); links.new(ramp.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 0.75

    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.lens, cam.data.clip_end = 34, 3000
    scene.collection.objects.link(cam); scene.camera = cam
    for f in range(1, FRAMES + 1):
        u = (f - 1) / FRAMES * len(stops)
        pos, aim = catmull([s[0] for s in stops], u), catmull([s[1] for s in stops], u)
        cam.location, cam.rotation_mode = pos, 'QUATERNION'
        cam.rotation_quaternion = (aim - pos).to_track_quat('-Z', 'Y')
        cam.keyframe_insert('location', frame=f); cam.keyframe_insert('rotation_quaternion', frame=f)

    r, c = scene.render, scene.cycles
    r.engine, r.fps = 'CYCLES', FPS
    r.resolution_x, r.resolution_y, r.resolution_percentage = 960, 400, 100
    r.use_persistent_data = True
    c.device, c.samples, c.use_adaptive_sampling, c.adaptive_threshold = 'CPU', 8, True, 0.06
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.caustics_reflective = 3, 2, 2, False
    c.use_light_tree = False
    c.use_denoising, c.denoiser = True, 'OPENIMAGEDENOISE'
    c.denoising_prefilter, c.denoising_quality = 'FAST', 'BALANCED'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.view_settings.exposure = 0.35
    scene.frame_start, scene.frame_end = 1, FRAMES
    r.image_settings.file_format = 'PNG'
    # A still can be re-run and several processes can share a scene: existing frames are left alone.
    r.use_overwrite, r.use_placeholder = False, True
    r.filepath = f'{out}/{kind}/####'
    scene.frame_start, scene.frame_end, scene.frame_step = first, last, step
    bpy.ops.render.render(animation=True)


main()
