# Son « bi-bip » joué quand le logo apparaît. Plus de musique de fond : seulement ce petit son (et plus tard la voix).
# Usage : python3 sfx.py [sortie.wav]   — les instants sont calculés depuis timeline.json.
import sys, json, wave, numpy as np
SR = 44100
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/claude-0/video/audio/sfx.wav'
tl = json.load(open(__file__.rsplit('/', 1)[0] + '/timeline.json', encoding='utf-8'))
start, acc = {}, 0.0
for s in tl['scenes']:
    start[s['id']] = acc; acc += s['dur']
total = acc
# (scène, décalage en secondes, volume) : grand logo du début, logo de la présentation, logo final
events = [('hook', 11.7, 1.0), ('brand', 0.3, 0.8), ('cta', 0.2, 1.0)]
N = int(total * SR); mix = np.zeros(N)
def tone(f, d, amp):
    x = np.arange(int(d * SR)) / SR
    env = np.minimum(1, x / 0.006) * np.exp(-x / (d * 0.32))
    return env * amp * (np.sin(2 * np.pi * f * x) + .28 * np.sin(2 * np.pi * 2 * f * x) + .1 * np.sin(2 * np.pi * 3 * f * x))
def bibip():
    n = int(1.4 * SR); y = np.zeros(n)
    a = tone(1046.5, .16, .55); y[:len(a)] += a                 # « bi »
    b = tone(1568.0, .34, .62); i = int(.17 * SR); y[i:i + len(b)] += b   # « bip » plus haut
    for k, g in ((1, .32), (2, .18), (3, .09)):                     # petit écho
        j = int(k * .21 * SR); y[j:] += y[:n - j] * g
    return y
snd = bibip()
for sc, off, vol in events:
    i = int((start[sc] + off) * SR); seg = snd[:max(0, min(len(snd), N - i))]
    mix[i:i + len(seg)] += seg * vol
mix = mix / (np.max(np.abs(mix)) + 1e-9) * .6
st = (np.stack([mix, np.roll(mix, int(.0006 * SR))], axis=1) * 32767).astype('<i2')
with wave.open(out, 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(st.tobytes())
print('ok', out, round(total, 1), 's')
