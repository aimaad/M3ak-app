#!/bin/bash
# Traite chaque enregistrement (nettoyage, compression, voix plus présente, volume égal) puis les place sur la bande son.
# Usage : voix.sh  → écrit /tmp/claude-0/video/audio/voix.wav (même durée que la vidéo, voix recalées sur leur scène)
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"; V="$DIR/../voix"; OUT=/tmp/claude-0/video/audio; mkdir -p "$OUT/clean"
OFFSET=0.4   # silence avant la voix dans chaque scène (s)
CHAIN="adeclip,highpass=f=85,lowpass=f=14000,afftdn=nr=14:nf=-38:tn=1,equalizer=f=220:t=q:w=1.2:g=-2.5,equalizer=f=3200:t=q:w=1:g=3,equalizer=f=9000:t=h:w=2000:g=1.5,deesser=i=0.35,acompressor=threshold=-22dB:ratio=3.2:attack=6:release=110:makeup=4,loudnorm=I=-16:TP=-1.5:LRA=7,aecho=0.9:0.9:38:0.10,alimiter=limit=0.89"
python3 - "$DIR" "$V" "$OUT" "$OFFSET" "$CHAIN" <<'PY'
import json, subprocess, sys
d, v, out, off, chain = sys.argv[1:6]
tl = json.load(open(d + '/timeline.json', encoding='utf-8'))['scenes']; mp = json.load(open(v + '/map.json'))
total = sum(s['dur'] for s in tl); start = {}; a = 0.0
for s in tl: start[s['id']] = a; a += s['dur']
inputs = []; filt = []; lab = []
for i, (sid, f) in enumerate(mp.items()):
    clean = f'{out}/clean/{sid}.wav'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f'{v}/{f}', '-af', chain, '-ar', '48000', '-ac', '1', clean], check=True)
    inputs += ['-i', clean]; ms = int((start[sid] + float(off)) * 1000)
    filt.append(f'[{i}:a]adelay={ms}|{ms}[a{i}]'); lab.append(f'[a{i}]')
fc = ';'.join(filt) + ';' + ''.join(lab) + f'amix=inputs={len(lab)}:normalize=0,apad=whole_dur={total},atrim=0:{total}[o]'
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *inputs, '-filter_complex', fc, '-map', '[o]', '-ar', '48000', '-ac', '1', f'{out}/voix.wav'], check=True)
print('voix.wav', round(total, 1), 's')
PY
