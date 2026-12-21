"""Write samples/demo-glass-anvil.zip.acmi: a made-up four-minute fight on Heartland, in the form
Nuclear Option's own recordings take, to show After Action off without anyone's
real recording. Everything in it is invented: callsigns, positions and shots.

    python tools/make_demo.py

The fight: VIPER 1 (the player) and VIPER 2 in FS-12 Revokers meet two orange
KR-67 Ifrits head on. VIPER 1 shoots one down with a radar missile; VIPER 2 is
shot at, breaks and flares, the missile goes wide, and VIPER 2 guns the second
Ifrit down. Below them two A-19 Brawlers go for a ground position: a Hexhound SAM
shoots one down (its pilot ejects), the other kills the SAM and an APC with
AGM-48s. An EW-25 Medusa orbits to the south the whole time.
"""
import io
import math
import os
import zipfile

DEG = 111319.5                     # the game's metres per degree
CX, CZ = 7700.0, 8000.0            # the ground position, in the game's metres (central Heartland: the fight fits on the map)
GROUND = 15.0                      # the ground there, near enough (low land)
STEP = 0.5
END = 240.0

frames = {}                        # time -> lines


def put(t, line):
    frames.setdefault(round(t / STEP) * STEP, []).append(line)


def ll(x, z):
    """km from the middle -> lon, lat, and the game's metres"""
    mx, mz = CX + x * 1000, CZ + z * 1000
    return mx / DEG, mz / DEG, mx, mz


def T(x, z, alt, roll=0.0, pitch=0.0, hdg=0.0):
    lon, lat, mx, mz = ll(x, z)
    return 'T=%.6f|%.6f|%.1f|%.1f|%.1f|%.1f|%.1f|%.1f|%.1f' % (lon, lat, alt, roll, pitch, hdg, mx, mz, hdg)


def spline(keys, t):
    """Catmull-Rom through (t, x, z, alt) keys; held at the ends"""
    if t <= keys[0][0]:
        return keys[0][1:]
    if t >= keys[-1][0]:
        return keys[-1][1:]
    i = max(j for j in range(len(keys) - 1) if keys[j][0] <= t)
    p0, p1, p2, p3 = keys[max(0, i - 1)], keys[i], keys[i + 1], keys[min(len(keys) - 1, i + 2)]
    u = (t - p1[0]) / (p2[0] - p1[0])
    out = []
    for k in (1, 2, 3):
        a, b, c, d = p0[k], p1[k], p2[k], p3[k]
        out.append(0.5 * ((2 * b) + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u ** 3))
    return out


class Flier:
    def __init__(self, oid, keys, props, t0=0.0, t1=END):
        self.id, self.keys, self.props, self.t0, self.t1 = oid, keys, props, t0, t1

    def at(self, t):
        return spline(self.keys, t)

    def vel(self, t):
        a, b = self.at(t - 0.25), self.at(t + 0.25)
        return [(b[i] - a[i]) / 0.5 for i in range(3)]   # km/s, km/s, m/s

    def write(self):
        first = True
        t, last_hdg = self.t0, None
        while t <= self.t1 + 1e-6:
            x, z, alt = self.at(t)
            vx, vz, va = self.vel(t)
            sp = math.hypot(vx, vz) * 1000
            hdg = math.degrees(math.atan2(vx, vz)) % 360
            h2 = math.degrees(math.atan2(*self.vel(t + 0.5)[:2])) % 360
            turn = ((h2 - hdg + 540) % 360 - 180) / 0.5                       # deg/s
            roll = max(-75, min(75, math.degrees(math.atan(sp * math.radians(turn) / 9.81))))
            pitch = math.degrees(math.atan2(va, max(sp, 1)))
            line = '%s,%s' % (self.id, T(x, z, alt, roll, pitch, hdg))
            if first:
                line += ',' + self.props
                first = False
            put(t, line)
            put(t, '%s,TAS=%.1f' % (self.id, sp))
            put(t, '%s,AGL=%.1f' % (self.id, alt - GROUND))
            t += STEP
        if self.t1 < END:
            put(self.t1 + STEP, '-' + self.id)


def k(t, x, z, alt):
    return (t, x, z, alt)


# ---------- the aircraft ----------
viper1 = Flier('101', [k(0, -2, -46, 5500), k(40, -1.5, -37, 5500), k(70, -0.5, -30, 5700), k(100, 1.5, -22, 5600),
                       k(130, 5, -15, 5000), k(160, 9, -12, 4600), k(190, 11, -20, 4800), k(215, 8, -29, 5200), k(240, 3, -38, 5500)],
               'Type=Air+FixedWing,Name=Fighter1,Color=Violet,Pilot=VIPER 1,CallSign=VIPER 1')
viper2 = Flier('102', [k(0, 0.5, -47, 5400), k(40, 1, -38, 5400), k(68, 2, -32, 5400), k(76, 3.5, -30.5, 5200), k(88, 7.5, -31, 4700),
                       k(100, 10, -26, 4500), k(112, 10.5, -19, 4700), k(125, 9, -12, 4600), k(150, 5, -8, 4300), k(180, 9, -18, 4800),
                       k(210, 9, -28, 5200), k(240, 5, -39, 5400)],
               'Type=Air+FixedWing,Name=Fighter1,Color=Violet,CallSign=VIPER 2')
orange1 = Flier('201', [k(0, -1, 22, 6000), k(40, -1.2, 9, 6000), k(70, -1, -1, 5900), k(80, -2.5, -4, 5600), k(88, -4.5, -5, 5200)],
                'Type=Air+FixedWing,Name=Multirole1,Color=Orange,CallSign=BANDIT 1', t1=88)
orange2 = Flier('202', [k(0, 2.5, 23, 6200), k(40, 2.5, 10, 6200), k(68, 3, 0, 6000), k(85, 5.5, -6, 5600), k(100, 9, -10, 5000),
                        k(110, 10.5, -14, 4800), k(120, 11, -16.5, 4700)],
                'Type=Air+FixedWing,Name=Multirole1,Color=Orange,CallSign=BANDIT 2', t1=120)
brawler1 = Flier('103', [k(0, -9, -42, 1900), k(60, -6, -28, 1700), k(110, -3, -16, 1500), k(150, -1.5, -9, 1400), k(175, 0, -5.5, 1300),
                         k(195, 3, -8, 1400), k(240, 6, -24, 1800)],
                 'Type=Air+FixedWing,Name=CAS1,Color=Violet,CallSign=HAMMER 1')
brawler2 = Flier('104', [k(0, -7.5, -43, 1900), k(60, -4.5, -29, 1700), k(110, -1.5, -17, 1500), k(132, -0.5, -11, 1450), k(140, 0, -9, 1300)],
                 'Type=Air+FixedWing,Name=CAS1,Color=Violet,CallSign=HAMMER 2', t1=140)
# the Medusa: a racetrack to the south, all the way round about every three minutes
medusa_keys = [k(t, -16 + 7 * math.sin(t / 30), -36 + 7 * math.cos(t / 30), 7200) for t in range(0, 241, 10)]
medusa = Flier('105', medusa_keys, 'Type=Air+FixedWing,Name=EW1,Color=Violet,CallSign=OVERLORD')
fliers = [viper1, viper2, orange1, orange2, brawler1, brawler2, medusa]

# ---------- the ground position ----------
ground = [('301', 0.6, 1.4, 'UGV1_SAM', 165, 'Hexhound SAM'), ('302', 0.0, 0.0, 'AFV8_APC', 185, ''), ('303', 0.3, 0.25, 'AFV8_APC', END, ''),
          ('304', -0.25, 0.3, 'AFV8_IFV', END, ''), ('305', 1.1, 2.0, 'RadarContainer1', END, '')]
for gid, x, z, name, gone, _ in ground:
    put(0, '%s,%s,Type=Ground+Vehicle,Name=%s,Color=Orange' % (gid, T(x, z, GROUND, 0, 0, 200), name))
    if gone < END:
        put(gone + STEP, '-' + gid)


def target_pos(oid, t):
    for f in fliers:
        if f.id == oid:
            return f.at(t)
    for gid, x, z, *_ in ground:
        if gid == oid:
            return (x, z, GROUND + 2)


# ---------- weapons ----------
def missile(mid, name, side, src, tgt, t0, t1, speed, miss_after=None):
    """Pure pursuit from the shooter to the target; at t1 it hits (or, past
    miss_after, it has lost the lock and flies on straight until t1)"""
    p = list(src.at(t0)) if hasattr(src, 'at') else list(src)
    t, first, hdg = t0, True, 0.0
    vdir = None
    while t <= t1 + 1e-6:
        if miss_after is None or t <= miss_after:
            q = target_pos(tgt, t)
            dx, dz, da = q[0] - p[0], q[1] - p[1], (q[2] - p[2]) / 1000
            d = math.sqrt(dx * dx + dz * dz + da * da) or 1
            vdir = (dx / d, dz / d, da / d)
        hdg = math.degrees(math.atan2(vdir[0], vdir[1])) % 360
        pitch = math.degrees(math.asin(max(-1, min(1, vdir[2]))))
        line = '%s,%s' % (mid, T(p[0], p[1], p[2], 0, pitch, hdg))
        if first:
            line += ',Type=Weapon+Missile,Name=%s,Color=%s' % (name, side)
            first = False
        put(t, line)
        if miss_after is None or t <= miss_after:
            put(t, '%s,LockedTarget=%s' % (mid, tgt))
        if miss_after is None and t + STEP <= t1 + 1e-6:
            # a hit: close the gap so it arrives as the target goes (speed is only a floor)
            q = target_pos(tgt, t + STEP)
            left = max(1.0, (t1 - t) / STEP)
            p = [p[0] + (q[0] - p[0]) / left, p[1] + (q[1] - p[1]) / left, p[2] + (q[2] - p[2]) / left]
        else:
            step = speed * STEP / 1000
            p = [p[0] + vdir[0] * step, p[1] + vdir[1] * step, p[2] + vdir[2] * step * 1000]
        t += STEP
    put(t1 + STEP, '-' + mid)


missile('401', 'AAM1', 'Violet', viper1, '201', 70, 88, 1150)                      # VIPER 1 kills BANDIT 1
missile('402', 'AAM1', 'Orange', orange2, '102', 68, 98, 1000, miss_after=80)      # at VIPER 2: decoyed, goes wide
missile('403', 'SAM_IR1', 'Orange', (0.6, 1.4, GROUND + 5), '104', 130, 140, 900)  # the Hexhound gets HAMMER 2
missile('404', 'AGM1', 'Violet', brawler1, '301', 150, 165, 520)                   # HAMMER 1 kills the SAM
missile('405', 'AGM1', 'Violet', brawler1, '302', 176, 185, 480)                   # and an APC

# locks the shooters held
for t in range(62, 89):
    put(t, '101,LockedTarget=201')
for t in range(64, 81):
    put(t, '202,LockedTarget=102')
for t in range(104, 121):
    put(t, '102,LockedTarget=202')
put(89, '101,LockedTarget=')
put(81, '202,LockedTarget=')
put(121, '102,LockedTarget=')

# flares: BANDIT 1 against VIPER 1's missile, VIPER 2 against BANDIT 2's
fid = [0x80000100]


def flares(f, t0, t1):
    t = t0
    while t <= t1:
        x, z, alt = f.at(t)
        vx, vz, _ = f.vel(t)
        for side in (-1, 1):
            oid = '%X' % fid[0]
            fid[0] += 1
            for i in range(9):          # four seconds, falling and slowing
                s = i * STEP
                dx = vx * s * math.exp(-s / 1.5) + side * 0.03 * s
                dz = vz * s * math.exp(-s / 1.5)
                line = '%s,%s' % (oid, T(x + dx, z + dz, alt - 4.9 * s * s, 0, 0, 0))
                if i == 0:
                    line += ',Type=Misc+Decoy+Flare,Name=IRFlare,Color=Yellow'
                put(t + s, line)
            put(t + 9 * STEP, '-' + oid)
        t += 1.0


flares(orange1, 78, 87)
flares(viper2, 72, 84)

# VIPER 2's guns on BANDIT 2
sid = [0x80001000]
t = 112.0
while t <= 118.0:
    x, z, alt = viper2.at(t)
    q = orange2.at(t + 0.8)
    for n in range(3):
        oid = '%X' % sid[0]
        sid[0] += 1
        for i in range(3):
            u = (i + n / 3) / 3
            put(t + i * STEP, '%s,%s%s' % (oid, T(x + (q[0] - x) * u, z + (q[1] - z) * u, alt + (q[2] - alt) * u),
                                          ',Type=Misc+Projectile+Shell,Color=#FFFF80' if i == 0 else ''))
        put(t + 3 * STEP, '-' + oid)
    t += STEP

# the pilots who got out: BANDIT 2's and HAMMER 2's
for pid, f, t0 in (('501', orange2, 120.5), ('502', brawler2, 140.5)):
    x, z, alt = f.at(t0 - 0.5)
    side = 'Orange' if f is orange2 else 'Violet'
    t = t0
    first = True
    while t <= END:
        a = max(GROUND, alt - 40 - (t - t0) * 6)
        line = '%s,%s' % (pid, T(x, z, a, 0, 0, 0))
        if first:
            line += ',Type=Ground+Light+Human+Air+Parachutist,Name=pilotDismounted,Color=' + side
            first = False
        put(t, line)
        t += 1.0

for f in fliers:
    f.write()

head = ['FileType=text/acmi/tacview', 'FileVersion=2.2', '0,ReferenceTime=2026-01-01T09:00:00Z', '0,RecordingTime=2026-01-01T09:00:00Z',
        '0,DataSource=After Action demo (made up)', '0,Author=VIPER 1', '0,Title=DEMO // GLASS ANVIL', '0,Theater=NuclearOption.Terrain1',
        '0,Comments=A made-up fight to show After Action off. Nothing in it happened.']
out = head[:]
for t in sorted(frames):
    out.append('#%.2f' % t)
    out.extend(frames[t])
text = '\n'.join(out) + '\n'
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'samples')
os.makedirs(here, exist_ok=True)
buf = io.BytesIO()
with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('demo.txt.acmi', text)
open(os.path.join(here, 'demo-glass-anvil.zip.acmi'), 'wb').write(buf.getvalue())
print('samples/demo-glass-anvil.zip.acmi: %d lines, %d KB zipped' % (len(out), len(buf.getvalue()) // 1024))
