// (FROM=… TO=… en secondes pour ne refaire qu'un morceau)
// Rend toutes les images (30 i/s) en parallèle : 4 navigateurs, chacun prend une image sur quatre.
const { chromium } = require('playwright'); const fs = require('fs');
const FPS = 30, W = Number(process.env.WORKERS || 4);
const OUT = process.env.OUT || '/tmp/claude-0/video/frames';
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const pages = await Promise.all(Array.from({ length: W }, async () => { const p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); await p.goto('file:///tmp/claude-0/video/src/engine.html'); await p.evaluate(() => window.ready); return p; }));
  const total = await pages[0].evaluate(() => window.TOTAL); const N = Math.floor(total * FPS);
  console.log('durée', total, 's ·', N, 'images');
  const A = Math.floor((Number(process.env.FROM) || 0) * FPS), B = Math.min(N, Math.ceil((Number(process.env.TO) || total) * FPS)); let done = 0; const t0 = Date.now();
  await Promise.all(pages.map(async (p, k) => {
    for (let i = A + k; i < B; i += W) {
      await p.evaluate((t) => window.seek(t), i / FPS);
      await p.screenshot({ path: `${OUT}/f${String(i).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 90 });
      if (++done % 300 === 0) console.log(done, '/', N, Math.round((Date.now() - t0) / 1000) + 's');
    }
  }));
  console.log('RENDU TERMINÉ', Math.round((Date.now() - t0) / 1000) + 's'); await b.close();
})();
