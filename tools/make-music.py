"""Pahadi Safar ("hill journey"): the game's original soundtrack, composed and synthesised here from scratch.
No samples, recordings or existing melodies are used.   python3 tools/make-music.py out.wav
Everything is laid on a circle of time, reverb included, so the last bar flows into the first."""
import sys, numpy as np
from scipy.signal import butter, sosfilt
from scipy.io import wavfile

SR = 44100; BEAT = 0.96; BARS = 26; L = int(round(BARS * 8 * BEAT * SR)); rng = np.random.default_rng(1947)
SA = 293.66                                    # Sa = D4
R = dict(S=1, R=9/8, G=5/4, m=4/3, P=3/2, D=5/3, N=15/8)   # pure, untempered intervals
def hz(n):                                     # "P," is an octave down, "S'" an octave up
    return SA * R[n[0]] * 2.0 ** (n.count("'") - n.count(","))
bus = {k: np.zeros((2, L)) for k in ("tan", "ban", "san", "pad", "bell")}
def lay(b, x, t, pan=0.0, g=1.0):
    i = (int(t * SR) + np.arange(len(x))) % L; a = (pan + 1) * np.pi / 4
    np.add.at(bus[b][0], i, x * g * np.cos(a)); np.add.at(bus[b][1], i, x * g * np.sin(a))
def lp(x, f, o=2): return sosfilt(butter(o, f, "low", fs=SR, output="sos"), x)
def bp(x, a, b): return sosfilt(butter(2, [a, b], "band", fs=SR, output="sos"), x)

# ---------- tanpura: the shimmer is energy sliding slowly down through the harmonics ----------
def tanpura(f, dur=9.0):
    t = np.arange(int(dur * SR)) / SR; y = np.zeros_like(t)
    for n in range(1, int(min(34, 7500 / f)) + 1):
        c = 2.6 + 15 * np.exp(-t / 1.5)        # which harmonics are lit right now
        glow = np.exp(-((np.log(n) - np.log(c)) ** 2) / 0.32)
        y += (0.5 / n + 0.62 * glow / n ** 0.55) * np.exp(-t * (0.33 + 0.05 * n)) * np.sin(2 * np.pi * f * n * (1 + 0.00002 * n * n) * t + rng.uniform(0, 6.28))
    return y * np.minimum(1, t / 0.03) * np.minimum(1, (dur - t) / 0.6)
strings = {n: tanpura(hz(n)) for n in ("P,,", "S,", "S,,")}
strings["S,b"] = tanpura(hz("S,") * 1.0011)
t = 0.0; cyc = 8 * BEAT / 2
while t < L / SR - 0.01:
    for k, (n, p, g) in enumerate((("P,,", -0.35, 0.8), ("S,", 0.2, 0.75), ("S,b", -0.15, 0.72), ("S,,", 0.35, 1.0))):
        lay("tan", strings[n], t + k * cyc / 4 + rng.normal(0, 0.012), p, g * rng.uniform(0.88, 1.05))
    t += cyc

# ---------- strings: slow warm chords, never struck, only breathing ----------
def pad(f, dur):
    t = np.arange(int(dur * SR)) / SR; out = np.zeros((2, len(t)))
    for ch in (0, 1):
        for d in (-0.0032, 0.0004, 0.0035):
            ph = 2 * np.pi * f * (1 + d * (1 if ch else -1)) * t + 0.35 * np.sin(2 * np.pi * rng.uniform(0.09, 0.2) * t + rng.uniform(0, 6)) + rng.uniform(0, 6)
            for n in range(1, 8): out[ch] += np.sin(n * ph) * np.exp(-0.62 * (n - 1)) * (1 if f * n < 3800 else 0) / 3
    e = np.minimum(1, t / 3.2) ** 1.4 * np.minimum(1, (dur - t) / 3.6) ** 1.4
    return out * e
CH = dict(I=("S,,", "P,,", "S,", "G,"), IV=("m,,", "S,", "m,", "D,"), vi=("D,,", "S,", "G,", "D,"), V=("P,,", "P,", "R,", "P,"), i9=("S,,", "P,", "R", "G,"))
PROG = "I i9 I IV  I vi IV I  I V vi IV  I i9 IV I  vi IV I V  vi IV V I  IV I i9 I  I I".split()
PROG = (PROG * 2)[:BARS]
for b, c in enumerate(PROG):
    for i, n in enumerate(CH[c]):
        x = pad(hz(n), 8 * BEAT + 3.4); g = (1.0, 0.75, 0.6, 0.5)[i]; k = (int((b * 8 * BEAT - 1.7) * SR) + np.arange(x.shape[1])) % L
        for ch in (0, 1): np.add.at(bus["pad"][ch], k, x[ch] * g)

# ---------- santoor: hammered strings, each course slightly out with itself ----------
def santoor(f, v=1.0):
    dur = 5.5; t = np.arange(int(dur * SR)) / SR; y = np.zeros_like(t)
    for d in (-0.0011, 0.0, 0.0013):
        for n in range(1, 13):
            q = f * n * np.sqrt(1 + 0.00022 * n * n) * (1 + d)
            if q < 9000: y += np.sin(2 * np.pi * q * t + rng.uniform(0, 6)) * n ** -(1.25 + 0.5 * (1 - v)) * np.exp(-t * (0.75 + 0.42 * n + f / 900)) * (0.55 + 0.45 * abs(np.sin(n * 0.9)))
    tap = bp(rng.normal(size=2000), 900, 4200) * np.exp(-np.arange(2000) / 260); y[:2000] += tap * 0.5
    return y * np.minimum(1, t / 0.0025) * v
def san(bar, beat, notes, step=0.5, v=0.6, pan=0.3):
    for i, n in enumerate(notes.split()):
        if n != "-": lay("san", santoor(hz(n), v * rng.uniform(0.82, 1.0)), (bar * 8 + beat + i * step) * BEAT + rng.normal(0, 0.009) , pan + rng.uniform(-0.12, 0.12))
def roll(bar, beat, n, beats, v=0.35):         # the santoor's murmuring tremolo
    k = int(beats * BEAT / 0.105)
    for i in range(k): lay("san", santoor(hz(n), v * (0.35 + 0.65 * np.sin(np.pi * (i + 0.5) / k)) * rng.uniform(0.85, 1)), (bar * 8 + beat) * BEAT + i * 0.105 + rng.normal(0, 0.006), 0.35 + 0.1 * (-1) ** i)
UP = dict(I="S, P, S G P S'", IV="m, D, S m D S'", vi="D, S G D S' G'", V="P, R P D P R'", i9="S, P, R G P R'")
for b in (1, 2, 3, 6, 9, 13, 17, 21, 24, 25): san(b, 0 if b % 2 else 4, UP[PROG[b]], 0.5, 0.42)
san(2, 5, "D P G", 1, 0.4); san(3, 4, "R G R S", 1, 0.42)
san(12, 0, "S G P D S' D P G", 0.5, 0.62); san(12, 4, "R G P G R S", 0.5, 0.55); roll(12, 7, "P", 1.6)
san(13, 4, "P D S' R' S' D", 0.5, 0.6); san(14, 0, "D S' R' G' R' S'", 0.5, 0.62); san(14, 3.5, "D P m G", 0.75, 0.55); roll(14, 6.6, "S'", 2.2)
san(15, 1, "G P D P G R", 0.5, 0.56); san(15, 4.5, "S D, P, D, S", 0.6, 0.5)
for b, n in ((5, "P"), (8, "S'"), (11, "D"), (19, "G"), (22, "P")): roll(b, 5.4, n, 2.4, 0.26)

# ---------- bansuri: one breath per phrase, notes joined by slides ----------
def bansuri(bar, beat, line, g=1.0):
    ev = []; tt = 0.0
    for tok in line.split():                   # "G2" = two beats, "~" slides in slowly, "^" adds a flick from the note above
        slow = "~" in tok; flick = "^" in tok; tok = tok.strip("~^"); k = len(tok)
        while tok[k - 1] in "0123456789.": k -= 1
        d = float(tok[k:]) * BEAT; ev.append((tt, d, hz(tok[:k]), slow, flick)); tt += d
    n = int((tt + 0.9) * SR); t = np.arange(n) / SR; lf = np.zeros(n); lf[:] = np.log(ev[0][2] * 0.945)
    prev = np.log(ev[0][2] * 0.945); dyn = np.zeros(n)
    for i, (s, d, f, slow, flick) in enumerate(ev):
        a = max(0, int((s - (0.05 if i else 0)) * SR)); w = 0.34 if slow else (0.13 if i else 0.1); u = np.clip((t[a:] - t[a]) / w, 0, 1); u = u * u * (3 - 2 * u)
        lf[a:] = prev + (np.log(f) - prev) * u; prev = np.log(f)
        if flick: lf += 0.105 * np.exp(-((t - s - 0.17) / 0.045) ** 2)
        m = (t >= s) & (t < s + d); x = (t[m] - s) / d; dyn[m] = 0.8 + 0.2 * np.sin(np.pi * x) + 0.05 * (np.log(f / SA))
        v = np.clip((t - s - 0.45) / 0.9, 0, 1) * ((t >= s) & (t < s + d)); lf += 0.0052 * v * np.sin(2 * np.pi * (4.7 + 0.25 * np.sin(t)) * t)
    dyn = lp(np.maximum(dyn, 0), 5, 1); env = np.clip(t / 0.14, 0, 1) ** 1.5 * np.clip((tt + 0.32 - t) / 0.55, 0, 1) ** 1.4 * np.maximum(dyn, 0.05)
    lf += 0.0011 * lp(rng.normal(size=n), 6, 1) * 30
    f = np.exp(lf); ph = 2 * np.pi * np.cumsum(f) / SR; hi = np.clip(env, 0, 1.2)
    y = np.sin(ph) + 0.30 * hi * np.sin(2 * ph + 0.4) + 0.17 * hi ** 1.5 * np.sin(3 * ph + 1.1) + 0.055 * hi ** 2 * np.sin(4 * ph) + 0.025 * hi ** 2 * np.sin(5 * ph)
    noise = rng.normal(size=n); air = lp(noise, 260) * np.sin(ph + 0.7) * 1.7 + bp(noise, 1800, 6200) * 0.05
    y = (y * (1 + 0.05 * np.sin(2 * np.pi * 4.9 * t)) + air * (0.55 + 0.7 * np.exp(-t / 0.12))) * env
    lay("ban", lp(y, 5200), (bar * 8 + beat) * BEAT, -0.12, g)
bansuri(4, 0, "P,1 D,1 S1.5 R0.5 ~G3.2"); bansuri(5, 0, "G0.7 P0.8 ~D2 P1 ^G2.6")
bansuri(6, 0.5, "R1 G0.5 R0.5 S1 ~D,3.4"); bansuri(7, 0, "P,1 D,1 ~S4.6")
bansuri(8, 0, "G1 P1 D1 ~S'3.4"); bansuri(9, 0, "R'0.7 S'0.8 D1 ~P4")
bansuri(10, 0, "D0.7 S'0.6 D0.7 P1 G1 ~R2.4"); bansuri(11, 0, "G0.8 R0.7 S1 D,1 ~S3.6")
bansuri(16, 0, "D1 S'1 R'1 ~G'3.6", 0.92); bansuri(17, 0, "G'0.7 R'0.7 S'1 R'0.6 ~S'1 D3", 0.92)
bansuri(18, 0, "P1 D0.6 S'1 D0.6 ^P1 G2.6"); bansuri(19, 0, "R1 G1 P1 ~R3.8")
bansuri(20, 0, "D,1 S1 G1 ~D3.4"); bansuri(21, 0, "P0.7 m0.5 G1 R1 ~G3.4")
bansuri(22, 0, "m1 D1 S'1.4 D0.6 ~P3"); bansuri(23, 0, "G1 R0.8 S1 D,1 P,0.7 ~S3.4", 0.9)

# ---------- a temple bell far across the valley ----------
def bell(f):
    t = np.arange(int(11 * SR)) / SR
    return sum(a * np.exp(-t / d) * np.sin(2 * np.pi * f * r * t + i) for i, (r, a, d) in enumerate(((0.5, 0.5, 5), (1, 1, 3.8), (1.003, 0.7, 3.6), (1.19, 0.4, 2.6), (1.5, 0.3, 2), (2.0, 0.4, 1.7), (2.66, 0.2, 1), (4.1, 0.1, 0.5)))) * np.minimum(1, t / 0.004)
for b, p in ((0, 0.6), (3.5, -0.6), (12, 0.65), (15.75, -0.5), (24.5, 0.55)): lay("bell", bell(hz("S'")), b * 8 * BEAT, p)

# ---------- space and balance ----------
def hall(sec, dark, seed):
    r = np.random.default_rng(seed); n = int(sec * 1.4 * SR); t = np.arange(n) / SR; h = np.zeros(L)
    x = r.normal(size=n); y = 0.6 * lp(x, dark) * np.exp(-6.9 * t / sec) + 0.4 * lp(x, dark * 2.4) * np.exp(-6.9 * t / (sec * 0.45)); h[int(0.028 * SR):int(0.028 * SR) + n] = y * np.minimum(1, t / 0.05); return h / np.sqrt(np.sum(h ** 2))
def wet(x, h): return np.fft.irfft(np.fft.rfft(x) * np.fft.rfft(h), L)   # circular, so tails wrap round
def rms(x): return np.sqrt(np.mean(x ** 2) + 1e-12)
MIX = dict(tan=(0.030, 0.35), pad=(0.036, 0.5), san=(0.030, 0.85), ban=(0.047, 0.85), bell=(0.011, 1.6))
H = [hall(4.6, 2600, 5), hall(4.6, 2600, 6)]; out = np.zeros((2, L))
for k, (level, send) in MIX.items():
    x = bus[k] / rms(bus[k]) * level
    for ch in (0, 1): out[ch] += x[ch] + send * 0.75 * wet(x[ch] * 0.8 + x[1 - ch] * 0.2, H[ch])
F = np.fft.rfftfreq(L, 1 / SR); shape = (1 / np.sqrt(1 + (38 / np.maximum(F, 1e-3)) ** 4)) / np.sqrt(1 + (F / 11000) ** 4)
for ch in (0, 1): out[ch] = np.fft.irfft(np.fft.rfft(out[ch]) * shape, L)
out *= 0.105 / rms(out); out = np.tanh(out * 1.1) / 1.1
print("loop %.3f s, peak %.2f, rms %.3f, seam step %.5f vs typical step %.5f" % (L / SR, abs(out).max(), rms(out), abs(out[:, 0] - out[:, -1]).max(), np.abs(np.diff(out)).mean()))
P = 2 * SR; full = np.concatenate([out[:, -P:], out, out[:, :P]], 1)    # two seconds of run-in and run-out: any cut exactly L long is seamless
if len(sys.argv) > 2: np.savez(sys.argv[2], **{k: v[:, ::1].mean(0).astype(np.float32) for k, v in bus.items()}, levels=np.array([MIX[k][0] / rms(bus[k]) for k in bus]))
wavfile.write(sys.argv[1], SR, (full.T * 32767).astype(np.int16)); print("samples in loop", L)
