// Moteur de rendu déterministe : seek(t) dessine l'image exacte à l'instant t (secondes). Aucune horloge : même image à chaque rendu.
(function () {
  const TL = window.TIMELINE;
  let acc = 0;
  const scenes = TL.scenes.map((s) => { const o = { ...s, start: acc }; acc += s.dur; return o; });
  const TOTAL = acc;
  window.TOTAL = TOTAL;
  const host = document.getElementById('scenes');
  const sub = document.querySelector('#sub'); const subSpan = sub.querySelector('span');
  const brand = document.getElementById('brandmark'); const bar = document.getElementById('bar');

  scenes.forEach((s) => {
    const root = document.createElement('div'); root.className = 'scene'; root.id = 'scene-' + s.id;
    host.appendChild(root); s.root = root; s.def = window.SCENES[s.id];
    s.def.build(root, s);
    // fenêtres de sous-titres : proportionnelles à la longueur de chaque phrase
    const pad = 0.55, avail = s.dur - pad - 0.6; const lens = s.phrases.map((p) => p.length); const sum = lens.reduce((a, b) => a + b, 0);
    if (s.win) { s.windows = s.phrases.map((p, i) => ({ a: s.win[i][0], b: s.win[i][1], text: p })); return; }
    let c = pad; s.windows = s.phrases.map((p, i) => { const d = avail * lens[i] / sum; const w = { a: c, b: c + d, text: p }; c += d; return w; });
  });

  window.H = window.H || {};
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  window.seek = function (t) {
    t = clamp(t, 0, TOTAL - 0.001);
    scenes.forEach((s, i) => {
      const lt = t - s.start; const vis = lt >= -0.01 && lt <= s.dur + 0.01;
      if (!vis) { s.root.style.opacity = 0; s.root.style.visibility = 'hidden'; return; }
      s.root.style.visibility = 'visible';
      const fin = clamp(lt / 0.45), fout = clamp((s.dur - lt) / 0.45);
      const f = Math.min(i === 0 ? 1 : fin, i === scenes.length - 1 ? 1 : fout);
      s.root.style.opacity = f;
      s.def.update(s.root, lt, s.dur, s);
    });
    const cur = scenes.find((s) => t >= s.start && t < s.start + s.dur) || scenes[scenes.length - 1];
    const lt = t - cur.start;
    // logo en haut : discret, sauf scènes où le grand logo est à l'écran
    const mark = cur.def.mark === false ? 0 : clamp(lt / 0.6) * clamp((cur.dur - lt) / 0.4);
    brand.style.opacity = mark;
    // sous-titre courant
    const w = cur.windows.find((x) => lt >= x.a - 0.05 && lt <= x.b + 0.12);
    if (w) {
      const fi = clamp((lt - w.a) / 0.22), fo = clamp((w.b + 0.1 - lt) / 0.18);
      if (subSpan.dataset.t !== w.text) { subSpan.textContent = w.text; subSpan.dataset.t = w.text; }
      sub.style.opacity = Math.min(fi, fo); sub.style.transform = `translateY(${(1 - fi) * 14}px)`;
    } else sub.style.opacity = 0;
    bar.style.width = (t / TOTAL * 100) + '%';
    document.getElementById('fade').style.opacity = Math.max(1 - t / 0.7, 0, 1 - (TOTAL - t) / 1.2);
    // orbes : lent mouvement
    document.getElementById('orb1').style.transform = `translate(${Math.sin(t / 7) * 60}px,${Math.cos(t / 9) * 40}px)`;
    document.getElementById('orb2').style.transform = `translate(${Math.cos(t / 8) * 50}px,${Math.sin(t / 6) * 40}px)`;
  };
  window.ready = (async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((im) => (im.decode ? im.decode().catch(() => {}) : Promise.resolve())));
    window.seek(0); return TOTAL;
  })();
})();
