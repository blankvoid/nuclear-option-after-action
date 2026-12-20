"""Makes the terrain After Action draws under a replay, from your own copy of
Nuclear Option. Run it once, and again after a game update changes the maps:

    tools/.venv/Scripts/python tools/extract_terrain.py
    tools/.venv/Scripts/python tools/extract_terrain.py --game "D:/SteamLibrary/steamapps/common/Nuclear Option"
    tools/.venv/Scripts/python tools/extract_terrain.py --only heartland

It writes terrain/<map>/ and terrain/index.json. The pictures belong to the
game's makers: they stay on this computer, and git ignores the folder.

Each map gets two looks, cut into tiles of at most 4096 px:
  holo    the game's own map-screen picture, tinted cyan, over a dark sea,
          with the coast glowing
  colour  the ground's colours, with the detail of the terrain texture and
          the water drawn over the sea

Needs UnityPy (pip install UnityPy, into tools/.venv). Pillow comes with it.
"""
import argparse
import json
import os
import struct
import sys
import time

try:
    import UnityPy
    from PIL import Image, ImageChops, ImageEnhance, ImageFilter, ImageOps
except ImportError:
    sys.exit('Needs UnityPy: python -m venv tools/.venv, then tools/.venv/Scripts/python -m pip install UnityPy')

Image.MAX_IMAGE_PIXELS = None
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'terrain')
DEFAULT_GAME = r'C:\Program Files (x86)\Steam\steamapps\common\Nuclear Option'
TILE = 4096

# What each map is made of. `match` is what the recording's Theater contains.
# `size` is the fallback if the map's settings can't be read (metres, x by z).
MAPS = {
    'heartland': dict(name='HEARTLAND', match=['terrain1'], level='level6', size=(81920, 81920),
                      picture='terrain2_map', water='terrain1_waterDepth', overview='terrain1_color',
                      base='terrain1_basecolor_x{x}y{y}', grid=2),
    'inverno': dict(name='INVERNO HIGHLANDS', match=['terrain_inland', 'inland'], level='level8', size=(163840, 163840),
                    picture='terrain_inland_map', water='terrain_inland1_waterDepth', overview='terrain_inland_groundColor',
                    base='terrain_inland1_basecolor_x{x}y{y}', grid=4, base_alone=True),
    'naval': dict(name='NAVAL', match=['naval'], level='level7', size=(163840, 81920),
                  picture='terrain_naval_map', water='terrain_naval_ocean_depth', overview='terrain_naval_color',
                  base=None, grid=0),
}

SEA_DEEP, SEA_SHALLOW = (2, 7, 14), (6, 32, 52)
LAND_DARK, LAND_LIGHT = (5, 18, 26), (143, 227, 255)
COAST = (143, 227, 255)


def log(*a):
    print(*a, flush=True)


class Textures:
    """Finds textures by name across the game's asset files, opening each file once."""

    def __init__(self, data):
        self.data = data
        self.index = None
        self.envs = {}

    def _scan(self):
        self.index = {}
        files = sorted(f for f in os.listdir(self.data) if f.startswith('sharedassets') and f.endswith('.assets'))
        for f in files + ['resources.assets']:
            env = self._env(f)
            for obj in env.objects:
                if obj.type.name == 'Texture2D':
                    n = obj.peek_name()
                    if n and n.startswith('terrain'):
                        self.index.setdefault(n, (f, obj.path_id))

    def _env(self, f):
        if f not in self.envs:
            self.envs[f] = UnityPy.load(os.path.join(self.data, f))
        return self.envs[f]

    def get(self, name):
        if self.index is None:
            log('  looking through the game files (a minute or so)...')
            self._scan()
        if name not in self.index:
            return None
        f, pid = self.index[name]
        env = self._env(f)
        for obj in env.objects:
            if obj.path_id == pid:
                return obj.read().image
        return None


def map_size(data, level, fallback):
    """The terrain's size in metres, from the map's MapSettings (two floats after its name)."""
    try:
        env = UnityPy.load(os.path.join(data, level))
        for obj in env.objects:
            if obj.type.name != 'MonoBehaviour':
                continue
            try:
                script = obj.read(check_read=False).m_Script.read()
            except Exception:
                continue
            if getattr(script, 'm_ClassName', '') != 'MapSettings':
                continue
            raw = obj.get_raw_data()
            off = 28
            n = struct.unpack_from('<i', raw, off)[0]
            off = (off + 4 + n + 3) & ~3
            x, z = struct.unpack_from('<4x4x4xff', raw, off)
            if 1000 < x < 1e6 and 1000 < z < 1e6:
                return (x, z)
    except Exception as e:
        log('  could not read the map settings (%s), using the known size' % e)
    return fallback


def stitch(tex, pattern, grid, size):
    """Puts the x/y tiles together: x0 is the left column, y0 the top row."""
    tile = (size[0] // grid, size[1] // grid)
    out = Image.new('RGB', size)
    for x in range(grid):
        for y in range(grid):
            im = tex.get(pattern.format(x=x, y=y))
            if im is None:
                return None
            out.paste(im.convert('RGB').resize(tile, Image.LANCZOS), (x * tile[0], y * tile[1]))
    return out


def otsu(img):
    """The grey level that best splits a picture in two (Otsu's method)."""
    h = img.histogram()[:256]
    total = sum(h); sum_all = sum(i * c for i, c in enumerate(h))
    best, cut, w0, s0 = -1, 128, 0, 0
    for i in range(256):
        w0 += h[i]
        if not w0 or w0 == total:
            continue
        s0 += i * h[i]
        m0, m1 = s0 / w0, (sum_all - s0) / (total - w0)
        between = w0 * (total - w0) * (m0 - m1) ** 2
        if between > best:
            best, cut = between, i
    return cut


def land_mask(water, size):
    """(depth, mask): depth stretched to 0 (deepest) .. 255 (the shore), and a mask white on land.

    Every map's water picture is brighter on land than under water, but each uses its
    own range: Heartland white and black, Inverno a narrow band of greys. So the cut
    between them is worked out from the picture itself."""
    w = water.convert('L').resize(size, Image.BILINEAR)
    cut = otsu(w)
    lo = w.getextrema()[0]
    depth = w.point(lambda v: 255 if v > cut else int(255 * (v - lo) / max(1, cut - lo)))
    mask = w.point(lambda v: 255 if v > cut else 0).filter(ImageFilter.GaussianBlur(1.5))
    return depth, mask


def holo(tex, m, size):
    pic = tex.get(m['picture'])
    if pic is None:
        return None
    pic = ImageOps.autocontrast(pic.convert('L').resize(size, Image.LANCZOS), cutoff=0.5)
    land = ImageOps.colorize(pic, black=LAND_DARK, white=LAND_LIGHT, mid=(20, 70, 92))
    water = tex.get(m['water'])
    if water is None:
        return land
    depth, mask = land_mask(water, size)
    sea = ImageOps.colorize(depth, black=SEA_DEEP, white=SEA_SHALLOW)
    out = Image.composite(land, sea, mask)
    # the coast: a bright line where land meets water, with a soft glow
    edge = mask.filter(ImageFilter.FIND_EDGES).point(lambda v: 255 if v > 40 else 0)
    glow = edge.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(4))
    out = ImageChops.screen(out, ImageOps.colorize(glow, black=(0, 0, 0), white=(40, 90, 110)))
    out = ImageChops.screen(out, ImageOps.colorize(edge, black=(0, 0, 0), white=COAST))
    return out


def colour(tex, m, size):
    if m.get('base_alone'):
        # The overview is rough (Inverno's has flat placeholder blocks): the terrain texture alone looks better
        out = stitch(tex, m['base'], m['grid'], size)
        if out is None:
            return None
        out = ImageEnhance.Contrast(out).enhance(1.2)
    else:
        over = tex.get(m['overview'])
        if over is None:
            return None
        out = over.convert('RGB').resize(size, Image.BICUBIC)
    if m.get('base') and not m.get('base_alone'):
        base = stitch(tex, m['base'], m['grid'], size)
        if base is not None:
            # the texture's light and shade, laid over the overview's colours
            detail = ImageOps.autocontrast(base.convert('L'), cutoff=1)
            out = ImageChops.overlay(out, detail.convert('RGB'))
            del base, detail
    water = tex.get(m['water'])
    if water is not None:
        depth, mask = land_mask(water, size)
        sea = ImageOps.colorize(depth, black=(12, 40, 64), white=(54, 104, 120))
        out = Image.composite(out, sea, mask)
    return out


def save_tiles(img, folder, look, size_m):
    """Cuts a picture into tiles of at most 4096 px, with each tile's corners in degrees."""
    W, H = img.size
    nx, ny = -(-W // TILE), -(-H // TILE)
    deg = 111319.49   # metres to a degree: the game's own figure, the same both ways
    half_x, half_z = size_m[0] / 2 / deg, size_m[1] / 2 / deg
    tiles = []
    for i in range(nx):
        for j in range(ny):
            box = (i * W // nx, j * H // ny, (i + 1) * W // nx, (j + 1) * H // ny)
            name = '%s_%d_%d.jpg' % (look, i, j)
            img.crop(box).save(os.path.join(folder, name), quality=88)
            w0 = -half_x + 2 * half_x * box[0] / W
            e0 = -half_x + 2 * half_x * box[2] / W
            n0 = half_z - 2 * half_z * box[1] / H
            s0 = half_z - 2 * half_z * box[3] / H
            tiles.append({'url': name, 'coordinates': [[w0, n0], [e0, n0], [e0, s0], [w0, s0]]})
    return tiles


def unit_names(data):
    """The names the game shows for its units, weapons and buildings, from their
    definitions in resources.assets: {code name: {name, kind}}. A recording calls a
    fighter "Fighter1"; the game's menus call it the FS-12 Revoker."""
    import re
    ident = re.compile(r'^[A-Za-z0-9_\-.]+$')
    env = UnityPy.load(os.path.join(data, 'resources.assets'))
    out = {}
    for obj in env.objects:
        if obj.type.name != 'MonoBehaviour':
            continue
        try:
            cls = obj.read(check_read=False).m_Script.read().m_ClassName
        except Exception:
            continue
        if not cls.endswith('Definition'):
            continue
        # The definition starts with its asset name, then its code name, then the shown name
        strs = [s.decode('utf-8', 'replace') for s in re.findall(rb'[\x20-\x7e]{2,}', obj.get_raw_data())]
        if not strs:
            continue
        name, rest = strs[0], strs[1:]
        keys = [s for s in rest[:3] if ident.match(s)]
        key = keys[0] if keys else name
        after = rest[rest.index(key) + 1:] if key in rest else rest
        shown = next((s for s in after if s not in (key, name) and len(s) > 2 and not re.match(r'^[\W\d]{2,5}$', s)), '')
        if shown:
            entry = {'name': shown.strip(), 'kind': cls[:-len('Definition')].lower()}
            for k in (key, name):
                out.setdefault(k, entry)
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--game', default=DEFAULT_GAME, help='the Nuclear Option folder')
    ap.add_argument('--only', choices=sorted(MAPS), action='append')
    ap.add_argument('--max', type=int, default=8192, help='largest picture side, in pixels')
    args = ap.parse_args()
    data = os.path.join(args.game, 'NuclearOption_Data')
    if not os.path.isdir(data):
        sys.exit('No game at %s. Point --game at your Nuclear Option folder.' % args.game)
    os.makedirs(OUT, exist_ok=True)
    index_path = os.path.join(OUT, 'index.json')
    index = {}
    if os.path.isfile(index_path):
        with open(index_path, encoding='utf-8') as f:
            index = json.load(f).get('maps', {})
    tex = Textures(data)
    for key in args.only or sorted(MAPS):
        m = MAPS[key]
        t0 = time.time()
        log('%s:' % m['name'])
        size_m = map_size(data, m['level'], m['size'])
        log('  %g x %g m' % size_m)
        aspect = size_m[0] / size_m[1]
        px = (args.max, int(args.max / aspect)) if aspect >= 1 else (int(args.max * aspect), args.max)
        if key == 'heartland':
            px = (min(px[0], 4096), min(px[1], 4096))   # its sharpest picture is 4096
        folder = os.path.join(OUT, key)
        os.makedirs(folder, exist_ok=True)
        entry = {'name': m['name'], 'match': m['match'], 'size': list(size_m), 'looks': {}}
        for look, make in (('holo', holo), ('colour', colour)):
            img = make(tex, m, px)
            if img is None:
                log('  %s: missing from this version of the game' % look)
                continue
            entry['looks'][look] = save_tiles(img, folder, look, size_m)
            log('  %s: %dx%d' % (look, img.size[0], img.size[1]))
            del img
        if entry['looks']:
            index[key] = entry
        log('  done in %.0f s' % (time.time() - t0))
    with open(index_path, 'w', encoding='utf-8') as f:
        json.dump({'note': 'Made by tools/extract_terrain.py from your copy of Nuclear Option. Not for sharing.',
                   'made': time.strftime('%Y-%m-%d %H:%M'), 'maps': index}, f, indent=1)
    log('Wrote %s' % os.path.abspath(index_path))
    names = unit_names(data)
    with open(os.path.join(OUT, 'units.json'), 'w', encoding='utf-8') as f:
        json.dump({'note': 'Unit names, from your copy of Nuclear Option.', 'units': names}, f, indent=0, ensure_ascii=False)
    log('Wrote %d unit names' % len(names))


if __name__ == '__main__':
    main()
