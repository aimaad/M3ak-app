# Fond musical généré (synthèse additive, sans échantillon externe) : nappe douce + basse + arpège + pulsation légère.
import sys, wave, numpy as np
dur = float(sys.argv[1]) if len(sys.argv) > 1 else 218.0
out = sys.argv[2] if len(sys.argv) > 2 else '/tmp/claude-0/video/audio/music.wav'
SR = 44100; N = int(dur * SR); t = np.arange(N) / SR
rng = np.random.default_rng(7)
bpm = 96; beat = 60 / bpm; bar = 4 * beat
hz = lambda m: 440.0 * 2 ** ((m - 69) / 12)
# progression : Am – F – C – G (2 mesures chacun), puis boucle
prog = [(57, [57, 60, 64]), (53, [53, 57, 60]), (48, [48, 52, 55]), (55, [55, 59, 62])]
def env(x, a, d): return np.minimum(1, x / a) * np.exp(-x / d)
mix = np.zeros(N)
# énergie globale par section (0 = calme … 1 = plein)
def energy(x):
    e = np.interp(x, [0, 12, 30, 60, 82, 98, 150, 172, 200, 214, 218], [.25, .55, .7, .8, .9, 1, 1, .9, .85, .5, .15])
    return e
E = energy(t * 218 / dur)
# nappe (pad) : accords tenus, 3 voix, harmoniques douces
pad = np.zeros(N)
nbar = int(dur / (2 * bar)) + 2
for k in range(nbar):
    root, notes = prog[k % 4]; s = k * 2 * bar; e = s + 2 * bar + .6
    i0, i1 = int(s * SR), min(N, int(e * SR));
    if i0 >= N: break
    x = (np.arange(i0, i1) / SR) - s
    g = np.minimum(1, x / 1.2) * np.minimum(1, (2 * bar + .6 - x) / .8)
    for nt in notes:
        for h, a in ((1, 1), (2, .35), (3, .12)):
            pad[i0:i1] += g * a * np.sin(2 * np.pi * hz(nt + 12) * h * (x + .0003 * h)) * .09
mix += pad * (.7 + .3 * E)
# basse : une note par temps (fondamentale), à partir de 8 s
bas = np.zeros(N)
nb = int(dur / beat)
for b in range(nb):
    s = b * beat
    if s < 8: continue
    root = prog[int(s // (2 * bar)) % 4][0] - 12
    i0 = int(s * SR); i1 = min(N, i0 + int(beat * SR)); x = np.arange(i1 - i0) / SR
    bas[i0:i1] += env(x, .01, .28) * np.sin(2 * np.pi * hz(root) * x) * .22
mix += bas * E
# arpège : croches, à partir de 12 s
arp = np.zeros(N)
for b in range(int(dur / (beat / 2))):
    s = b * beat / 2
    if s < 12: continue
    notes = prog[int(s // (2 * bar)) % 4][1]; nt = notes[b % 3] + 12 + (12 if (b // 3) % 2 else 0)
    i0 = int(s * SR); i1 = min(N, i0 + int(.5 * SR)); x = np.arange(i1 - i0) / SR
    arp[i0:i1] += env(x, .004, .16) * (np.sin(2 * np.pi * hz(nt) * x) + .3 * np.sin(2 * np.pi * hz(nt) * 2 * x)) * .06
mix += arp * (.4 + .6 * E)
# grosse caisse douce (temps 1 et 3) et charleston léger (contretemps), à partir de 26 s
for b in range(int(dur / beat)):
    s = b * beat
    if s < 26 or s > dur - 8: continue
    i0 = int(s * SR)
    if b % 2 == 0:
        i1 = min(N, i0 + int(.3 * SR)); x = np.arange(i1 - i0) / SR; f = 50 + 90 * np.exp(-x * 28)
        mix[i0:i1] += np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-x * 11) * .30 * E[i0]
    j0 = int((s + beat / 2) * SR); j1 = min(N, j0 + int(.06 * SR))
    if j1 > j0 and s > 40:
        x = np.arange(j1 - j0) / SR; mix[j0:j1] += rng.standard_normal(j1 - j0) * np.exp(-x * 90) * .035 * E[j0]
# « bibip » : deux petits bips à l'apparition du logo (début de la scène marque et fin)
for s in (11.9, 12.18, dur - 15.0 + .2, dur - 15.0 + .48):
    i0 = int(s * SR); i1 = min(N, i0 + int(.35 * SR))
    if i0 >= N: continue
    x = np.arange(i1 - i0) / SR; mix[i0:i1] += env(x, .004, .12) * np.sin(2 * np.pi * 1318.5 * x) * .13
# fondu d'entrée / sortie, normalisation
mix *= np.minimum(1, t / 1.5) * np.minimum(1, (dur - t) / 3.5)
mix = mix / (np.max(np.abs(mix)) + 1e-9) * .55
# stéréo : légère différence de phase
L = mix; R = np.roll(mix, int(.0006 * SR))
st = (np.stack([L, R], axis=1) * 32767).astype('<i2')
with wave.open(out, 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(st.tobytes())
print('ok', out, round(dur, 1), 's')
