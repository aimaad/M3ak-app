# Son « bi-bip » de la marque joué quand le logo apparaît. Plus de musique de fond : seulement ce petit son (et plus tard la voix).
# Usage : python3 sfx.py [sortie.wav]   — les instants sont calculés depuis timeline.json.
import sys, json, wave, numpy as np
SR = 44100
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/claude-0/video/audio/sfx.wav'
tl = json.load(open(__file__.rsplit('/', 1)[0] + '/timeline.json', encoding='utf-8'))
start, acc = {}, 0.0
for s in tl['scenes']:
    start[s['id']] = acc; acc += s['dur']
total = acc
# Son d'identité de la marque : deux bips purs de 1318,5 Hz (mi aigu), 0,35 s chacun.
# Chaque bip tombe au moment où une des deux ondes oranges du logo commence à se dessiner
# (1re onde à 55 % de l'animation du logo, 2e onde à 70 %, voir drawLogo dans scenes_a.js).
# (scène, début de l'animation du logo en s, durée de l'animation) : accroche et logo final.
events = [('hook', 11.7, 1.4), ('cta', 0.2, 1.3)]
N = int(total * SR); mix = np.zeros(N)
def env(x, a, d): return np.minimum(1, x / a) * np.exp(-x / d)
for sc, t0, d in events:
    for frac in (0.55, 0.70):
        i0 = int((start[sc] + t0 + frac * d) * SR); i1 = min(N, i0 + int(.35 * SR))
        x = np.arange(i1 - i0) / SR; mix[i0:i1] += env(x, .004, .12) * np.sin(2 * np.pi * 1318.5 * x)
mix = mix / (np.max(np.abs(mix)) + 1e-9) * .5
st = (np.stack([mix, np.roll(mix, int(.0006 * SR))], axis=1) * 32767).astype('<i2')
with wave.open(out, 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(st.tobytes())
print('ok', out, round(total, 1), 's')
