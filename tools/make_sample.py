"""Writes samples/sample-furball.zip.acmi: a made-up six-minute fight, to test the
replay screen before there's a real recording from the game.

    python tools/make_sample.py

It uses the parts of the ACMI format a real exporter does: 9-field and 3-field
positions, empty "unchanged" fields, an escaped comma in a name, weapons with a
Parent, Destroyed events, objects leaving, and a zip around it all.
"""
import math
import os
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'samples', 'sample-furball.zip.acmi')
M_LON, M_LAT = 111320.0, 110574.0
END = 360.0


def deg(x, y):
    return x / M_LON, y / M_LAT


class Thing:
    def __init__(self, oid, props, path, t0=0.0, t1=END, every=0.5, fields=9):
        self.id, self.props, self.path, self.t0, self.t1, self.every, self.fields = oid, props, path, t0, t1, every, fields
        self.last = None


def straight(x0, y0, hdg, spd, alt):
    def f(t, _=None):
        r = math.radians(hdg)
        return x0 + math.sin(r) * spd * t, y0 + math.cos(r) * spd * t, alt, hdg
    return f


def orbit(cx, cy, rad, spd, alt, phase=0.0, cw=True):
    def f(t, _=None):
        a = phase + (spd / rad) * t * (1 if cw else -1)
        x, y = cx + rad * math.sin(a), cy + rad * math.cos(a)
        hdg = (math.degrees(a) + (90 if cw else -90)) % 360
        return x, y, alt, hdg
    return f


def leg(first, until, then):
    """Fly `first` until a time, then `then` starting from where first left off."""
    def f(t, _=None):
        if t <= until:
            return first(t)
        x, y, alt, hdg = first(until)
        nx, ny, nalt, nh = then(t - until)
        x0, y0, _, _ = then(0)
        return x + nx - x0, y + ny - y0, nalt, nh
    return f


def missile(shooter, target, t_fire, t_end, miss=0.0, loft=1500.0):
    """Leaves the shooter at t_fire and meets the target at t_end (or misses it by
    `miss` metres), lofting on the way. Not physics: just a believable line."""
    x0, y0, a0, _ = shooter.path(t_fire)

    def f(t, _=None):
        s = max(0.0, min(1.0, (t - t_fire) / (t_end - t_fire))) ** 1.2
        tx, ty, ta, _ = target.path(t)
        tx += miss; ty += miss
        x, y = x0 + (tx - x0) * s, y0 + (ty - y0) * s
        a = a0 + (ta - a0) * s + loft * math.sin(math.pi * s)
        s2 = min(1.0, s + 0.01)
        nx, ny = x0 + (tx - x0) * s2, y0 + (ty - y0) * s2
        return x, y, a, math.degrees(math.atan2(nx - x, ny - y)) % 360
    return f


def main():
    blue = {'Coalition': 'Allies', 'Color': 'Blue'}
    red = {'Coalition': 'Enemies', 'Color': 'Red'}
    things = []

    v11 = Thing('101', dict(blue, Type='Air+FixedWing', Name='Viper 1-1', Pilot='Jack', Group='Viper 1'),
                leg(straight(-3000, -40000, 5, 240, 6000), 150, orbit(0, 0, 6000, 240, 5000, 0)), t1=172)
    v12 = Thing('102', dict(blue, Type='Air+FixedWing', Name='Viper 1-2', Pilot='Wing', Group='Viper 1'),
                leg(straight(-1000, -41000, 5, 240, 6200), 140, orbit(8000, -2000, 9000, 230, 4500, 3.5, cw=False)))
    b21 = Thing('201', dict(red, Type='Air+FixedWing', Name='Bandit 2-1', Group='Bandit 2'),
                straight(2000, 40000, 185, 230, 7000), t1=112)
    b22 = Thing('202', dict(red, Type='Air+FixedWing', Name='Bandit 2-2', Group='Bandit 2'),
                leg(straight(4500, 41000, 185, 230, 6500), 160, orbit(0, 6000, 7000, 220, 6500, 1.0)))
    heli = Thing('103', dict(blue, Type='Air+Rotorcraft', Name='Dustoff', Group='Dustoff'),
                 orbit(-12000, -28000, 2500, 60, 300, 0))
    ship = Thing('104', dict(blue, Type='Sea+Watercraft', Name='Picket'),
                 straight(-15000, -35000, 80, 10, 0), every=1.0, fields=6)
    sam = Thing('203', dict(red, Type='Ground+AntiAircraft', Name='SAM site'),
                lambda t, _=None: (9000, 14000, 0, 200), every=10.0, fields=3)
    trucks = [Thing('2%02x' % (16 + i), dict(red, Type='Ground+Vehicle', Name=('Truck %d, lead' % (i + 1)) if i == 0 else 'Truck %d' % (i + 1)),
                    straight(-6000 - i * 120, 9000, 90, 12, 0), every=1.0, fields=3,
                    t1=232 if i == 0 else END) for i in range(3)]
    building = Thing('204', dict(red, Type='Ground+Static+Building', Name='Depot'),
                     lambda t, _=None: (-4000, 10500, 0, 0), every=60.0, fields=3)
    things += [v11, v12, b21, b22, heli, ship, sam, building] + trucks

    shots = [
        Thing('301', dict(Type='Weapon+Missile', Name='AAM-4', Parent='101'), missile(v11, b21, 92, 112), t0=92, t1=112),
        Thing('302', dict(Type='Weapon+Missile', Name='R-77', Parent='202'), missile(b22, v12, 118, 139.5, miss=900), t0=118, t1=139.5),
        Thing('303', dict(Type='Weapon+Missile', Name='SAM', Parent='203'), missile(sam, v11, 150, 172, loft=3000), t0=150, t1=172),
        Thing('304', dict(Type='Weapon+Bomb', Name='GBU', Parent='102'), missile(v12, trucks[0], 205, 232, loft=0), t0=205, t1=232),
    ]
    flares = [Thing('3%02x' % (32 + i), dict(blue, Type='Misc+Decoy+Flare', Name='Flare', Parent='102'),
                    (lambda k: lambda t, _=None: (lambda x, y, a, h: (x - k * 40, y - k * 40, a - (t - 130) * 20, h))(*v12.path(130)))(i),
                    t0=130 + i * 0.5, t1=134 + i * 0.5) for i in range(4)]
    things += shots + flares

    kills = {112: '201', 139.5: None, 172: '101', 232: '210'}

    out = ['FileType=text/acmi/tacview', 'FileVersion=2.2',
           '0,ReferenceTime=2026-12-20T14:00:00Z', '0,ReferenceLongitude=0', '0,ReferenceLatitude=0',
           '0,Title=SAMPLE // FURBALL OVER THE DEPOT', '0,Author=make_sample.py', '0,DataSource=After Action sample']
    t = 0.0
    while t <= END + 1e-9:
        out.append('#%g' % t)
        for th in things:
            if t < th.t0 - 1e-9 or t > th.t1 + 1e-9:
                continue
            if th.last is not None and (t - th.last) < th.every - 1e-9:
                continue
            x, y, alt, hdg = th.path(t)
            lon, lat = deg(x, y)
            first = th.last is None
            th.last = t
            if th.fields == 9:
                pos = '%.7f|%.7f|%.1f|0|0|%.1f|%.1f|%.1f|%.1f' % (lon, lat, alt, hdg, x, y, hdg)
            elif th.fields == 6:
                pos = '%.7f|%.7f||0|0|%.1f' % (lon, lat, hdg) if not first else '%.7f|%.7f|0|0|0|%.1f' % (lon, lat, hdg)
            else:
                pos = '%.7f|%.7f|%.1f' % (lon, lat, alt)
            line = th.id + ',T=' + pos
            if first:
                line += ''.join(',%s=%s' % (k, v.replace(',', '\\,')) for k, v in th.props.items())
            out.append(line)
        for kt, victim in kills.items():
            if abs(kt - t) < 0.25 and victim:
                out.append('0,Event=Destroyed|%s|' % victim)
        for th in things:
            if th.t1 < END and abs(th.t1 - t) < 0.25:
                out.append('-' + th.id)
        t = round(t + 0.5, 3)

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('sample-furball.txt.acmi', '\n'.join(out) + '\n')
    print('Wrote %s (%d lines)' % (os.path.abspath(OUT), len(out)))


if __name__ == '__main__':
    main()
