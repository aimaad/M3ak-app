// ---------- Outils communs ----------
const UI = 'ar'; // langue de l'interface montrée à l'écran (captures réelles de l'app)
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const P = (t, t0, d) => clamp((t - t0) / d);
const EO = (x) => 1 - Math.pow(1 - x, 3);
const EB = (x) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
const EIO = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const lerp = (a, b, p) => a + (b - a) * p;
function ap(el, t, t0, d = 0.6, o = {}) { const p = EO(P(t, t0, d)); const { x = 0, y = 30, s = 1 } = o; el.style.opacity = p; el.style.transform = `translate(${x * (1 - p)}px,${y * (1 - p)}px) scale(${s + (1 - s) * p})`; return p; }
function pop(el, t, t0, d = 0.5) { const p = P(t, t0, d); el.style.opacity = clamp(p * 3); el.style.transform = `scale(${0.55 + 0.45 * EB(p)})`; return p; }
const $ = (r, s) => r.querySelector(s); const $$ = (r, s) => [...r.querySelectorAll(s)];
const ICONS = {
  check: '<path d="M5 13l4 4L19 7"/>', alert: '<path d="M12 3L2 21h20L12 3z"/><path d="M12 10v5M12 18h.01"/>',
  car: '<path d="M3 13l2-5a2 2 0 0 1 2-1h10a2 2 0 0 1 2 1l2 5"/><path d="M3 13v5h2v-2h14v2h2v-5M3 13h18M7 16h.01M17 16h.01"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M9.5 9.5h4a1.8 1.8 0 0 1 0 3.5h-3a1.8 1.8 0 0 0 0 3.5h4"/>',
  wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/>',
  wifioff: '<path d="M1 1l22 22M16.7 11.1A11 11 0 0 1 21.5 13.6M5 12.5a11 11 0 0 1 5-2.7M8.5 16.4a6 6 0 0 1 7 0M12 20h.01"/>',
  spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  clip: '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M9 12h6M9 16h6"/>',
  send: '<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>', key: '<circle cx="8" cy="15" r="4"/><path d="M10.8 12.2L21 2M16 7l3 3"/>',
  doc2: '<path d="M4 4h16v16H4z"/><path d="M8 9h8M8 13h8M8 17h5"/>', cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>', gauge: '<path d="M12 14l4-4"/><path d="M3.3 17a10 10 0 1 1 17.4 0"/>', msg: '<path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.5 8.5 0 0 1-3.8-.9L3 21l2-5.3A8.4 8.4 0 1 1 21 11.5z"/>',
};
const IC = (n, sz = 34) => `<svg class="ic" viewBox="0 0 24 24" width="${sz}" height="${sz}">${ICONS[n]}</svg>`;
const shot = (n) => `../shots/${n}-${UI}.png`;
const LOGO = (size, tone = '#fff') => `<svg class="lg" viewBox="-0.25 -7.3 124 124" width="${size}" height="${size}"><path class="l1" d="M18 8 L18 92" fill="none" stroke="${tone}" stroke-width="13" stroke-linecap="round"/><circle class="l2" cx="46" cy="64" r="26" fill="none" stroke="${tone}" stroke-width="13"/><path class="l3" d="M81.2 34.4 A46 46 0 0 1 81.2 93.6" fill="none" stroke="#CA531D" stroke-width="8" stroke-linecap="round"/><path class="l4" d="M93.5 24.1 A62 62 0 0 1 93.5 103.9" fill="none" stroke="#CA531D" stroke-width="8" stroke-linecap="round"/></svg>`;
// dessin progressif du logo : p dans [0,1] ; les ondes pulsent ensuite
function drawLogo(root, p, tw = 0) {
  const parts = [['.l1', 0, .35], ['.l2', .2, .45], ['.l3', .55, .25], ['.l4', .7, .3]];
  parts.forEach(([sel, a, d]) => { const e = $(root, sel); if (!e) return; const L = e.getTotalLength(); const q = EO(clamp((p - a) / d)); if (q >= 1) { e.style.strokeDasharray = 'none'; e.style.strokeDashoffset = 0; } else { e.style.strokeDasharray = L; e.style.strokeDashoffset = L * (1 - q); } });
  const w3 = $(root, '.l3'), w4 = $(root, '.l4'); if (w3 && p >= 1) { const k = 0.5 + 0.5 * Math.sin(tw * 3.2); w3.style.opacity = 0.65 + 0.35 * k; w4.style.opacity = 0.65 + 0.35 * (1 - k); }
}
function phone(l, tp, w, h, inner = '') { return `<div class="phone" style="left:${l}px;top:${tp}px;width:${w}px;height:${h}px"><div class="screen">${inner}</div></div>`; }
const copy = ({ top = 190, kicker = '', title = '', lead = '', chips = [], w = 900 }) => `<div class="copy" style="top:${top}px;width:${w}px"><div class="kicker" data-k>${kicker}<i></i></div><div class="h1" data-h>${title}</div>${lead ? `<div class="lead" data-l>${lead}</div>` : ''}<div class="chips">${chips.map((c, i) => `<div class="chip ${c.cls || ''}" data-c="${i}">${c.icon ? IC(c.icon) : ''}<span>${c.t}</span></div>`).join('')}</div></div>`;
function copyAnim(root, t, t0 = 0.5, chipTimes = []) {
  ap($(root, '[data-k]'), t, t0, .6, { x: 40, y: 0 }); ap($(root, '[data-h]'), t, t0 + .15, .8, { x: 0, y: 30 }); const l = $(root, '[data-l]'); if (l) ap(l, t, t0 + .4, .7, { y: 20 });
  $$(root, '[data-c]').forEach((c, i) => pop(c, t, chipTimes[i] ?? (t0 + 1 + i * .5), .5));
}
const floatY = (t, a = 10, per = 3.6, ph = 0) => Math.sin(t / per * Math.PI * 2 + ph) * a;
function phoneIn(el, t, t0 = 0.3, d = 0.9, fromX = -120) { const p = EO(P(t, t0, d)); el.style.opacity = p; el.style.transform = `translate(${fromX * (1 - p)}px,${floatY(t, 8) + 20 * (1 - p)}px) scale(${0.94 + 0.06 * p})`; return p; }
const imgScreen = (src, h = 0) => `<img class="shot" src="${src}" style="${h ? 'top:' + h + 'px' : ''}">`;

window.SCENES = window.SCENES || {};

// ---------- 1. Accroche ----------
SCENES.hook = {
  mark: false,
  build(root) {
    root.innerHTML = `
    <div id="hcar" style="position:absolute;left:50%;top:330px;width:1000px;height:400px;margin-left:-500px;opacity:0">${carSVG({ id: 'h', damages: [{ type: 'scratch', path: 'M392 204 L424 198 L442 206 L472 200' }, { type: 'dent', cx: 640, cy: 206, rx: 22, ry: 12 }] })}</div>
    <div class="qc glass" style="position:absolute;right:230px;top:130px;width:1160px;padding:30px 42px;display:flex;gap:26px;align-items:center;font-weight:800;font-size:54px;color:#fff"><span style="color:var(--err);flex:none">${IC('alert', 64)}</span><span>شكون كرا هاد الطوموبيل؟</span></div>
    <div class="qc glass" style="position:absolute;right:230px;top:330px;width:1160px;padding:30px 42px;display:flex;gap:26px;align-items:center;font-weight:800;font-size:54px"><span style="color:var(--warn);flex:none">${IC('eye', 64)}</span><span>واش كان هاد الضرر قبل؟</span></div>
    <div class="qc glass" style="position:absolute;right:230px;top:530px;width:1160px;padding:30px 42px;display:flex;gap:26px;align-items:center;font-weight:800;font-size:54px"><span style="color:var(--ol);flex:none">${IC('coin', 64)}</span><span>شحال خاصك تخلّص عليه؟</span></div>
    <div id="hwho" style="position:absolute;left:0;right:0;top:240px;text-align:center;font-weight:900;font-size:120px;opacity:0">حتى جا…</div>
    <div id="hlogo" style="position:absolute;left:0;right:0;top:420px;display:flex;justify-content:center;align-items:center;gap:36px;direction:ltr;opacity:0">${LOGO(230)}<span style="font-family:Montserrat;font-weight:600;font-size:170px;letter-spacing:-4px">bibip</span></div>`;
  },
  update(root, t) {
    const qs = $$(root, '.qc'); const times = [0.7, 3.6, 6.9];
    const out = P(t, 10.1, 0.6);
    qs.forEach((q, i) => { const p = ap(q, t, times[i], .7, { x: 140, y: 0 }); q.style.opacity = p * (1 - out); q.style.transform += ` translateY(${-out * 40}px)`; });
    const car = $(root, '#hcar'); car.style.opacity = P(t, 1.0, 1.2) * 0.22 * (1 - out); car.style.transform = `translateY(${floatY(t, 6)}px) scale(${1 + P(t, 0, 14) * .05})`;
    const who = $(root, '#hwho'); who.style.opacity = P(t, 10.4, .5) * (1 - P(t, 12.0, .4)); who.style.transform = `translateY(${(1 - EO(P(t, 10.4, .6))) * 30}px)`;
    const lg = $(root, '#hlogo'); lg.style.opacity = P(t, 11.7, .3); lg.style.transform = `scale(${.9 + .1 * EO(P(t, 11.7, 1.0))})`; drawLogo(lg, P(t, 11.7, 1.4), t);
  },
};

// ---------- 2. Présentation de la marque ----------
SCENES.brand = {
  mark: false,
  build(root) {
    root.innerHTML = `
    <div id="bl" style="position:absolute;left:130px;top:260px;width:760px;display:flex;flex-direction:column;align-items:center;gap:20px;direction:ltr">${LOGO(380)}<span style="font-family:Montserrat;font-weight:600;font-size:190px;letter-spacing:-5px;line-height:1">bibip</span><span style="font-weight:800;font-size:44px;color:var(--ol);direction:rtl">معاك</span></div>
    ${copy({ top: 150, kicker: 'التطبيق الكامل لوكالات الكراء', title: 'كلشي ف <em>تيليفونك</em>', chips: [{ t: 'الأسطول', icon: 'car' }, { t: 'الكراءات', icon: 'key' }, { t: 'الكليان', icon: 'users' }, { t: 'العقود', icon: 'file' }, { t: 'الأداءات', icon: 'coin' }, { t: 'الصيانة', icon: 'wrench' }] })}
    <div id="bb" style="position:absolute;right:120px;top:700px;width:900px;display:flex;gap:18px;direction:rtl"><div class="chip o" data-b>${IC('msg')}<span>عربية · Français</span></div><div class="chip o" data-b>${IC('wifioff')}<span>خدّام بلا أنترنيت</span></div></div>`;
  },
  update(root, t) {
    const l = $(root, '#bl'); l.style.opacity = P(t, .3, .4); l.style.transform = `scale(${.92 + .08 * EO(P(t, .3, 1.1))}) translateY(${floatY(t, 6)}px)`; drawLogo(l, P(t, .3, 1.5), t);
    copyAnim(root, t, 1.2, [3.2, 4.2, 5.2, 6.2, 7.2, 8.2]);
    $$(root, '[data-b]').forEach((b, i) => pop(b, t, 9.4 + i * 0.9, .5));
  },
};

// ---------- 3. Tableau de bord ----------
SCENES.dashboard = {
  build(root) {
    root.innerHTML = `${phone(232, 66, 440, 906, imgScreen(shot('home')))}
    ${copy({ top: 220, kicker: 'لوحة القيادة', title: 'النهار ديالك… ف <em>نظرة وحدة</em>', chips: [{ t: 'شكون يخرج', icon: 'send', cls: 'o' }, { t: 'شكون يرجع', icon: 'car', cls: 'o' }, { t: 'شكون تأخّر', icon: 'alert', cls: 'err' }, { t: 'المالك', icon: 'key' }, { t: 'المسؤول', icon: 'clip' }, { t: 'الموظف', icon: 'user' }] })}`;
  },
  update(root, t) {
    phoneIn($(root, '.phone'), t); const im = $(root, '.shot'); im.style.height = 'auto';
    copyAnim(root, t, .8, [3.4, 4.4, 5.4, 8.4, 9.2, 10]);
  },
};

// ---------- 4. L'astoul (flotte) ----------
SCENES.fleet = {
  build(root) {
    root.innerHTML = `${phone(232, 66, 440, 906, `${imgScreen(shot('fleet'))}<img class="shot" id="f2" src="${shot('vehicle2')}" style="opacity:0">`)}
    ${copy({ top: 190, kicker: 'الأسطول', title: 'الطوموبيلات ديالك… <em>كلها قدامك</em>', chips: [{ t: 'متاحة', icon: 'check', cls: 'ok' }, { t: 'مكرّية', icon: 'key' }, { t: 'ف الصيانة', icon: 'wrench', cls: 'o' }, { t: 'الكيلومتراج', icon: 'gauge' }, { t: 'الوثائق', icon: 'file' }, { t: 'الأرباح', icon: 'coin' }] })}`;
  },
  update(root, t) {
    phoneIn($(root, '.phone'), t); const f2 = $(root, '#f2'); f2.style.opacity = EIO(P(t, 6.2, 0.9));
    copyAnim(root, t, .8, [2.6, 3.6, 4.6, 7.4, 8.4, 9.4]);
  },
};

// ---------- 5. Ajout par scan de la carte grise ----------
SCENES.scan = {
  build(root) {
    const fields = [['الماركة', 'DACIA'], ['الموديل', 'LOGAN'], ['اللوحة', '8921 | ب | 14'], ['رقم الشاسي', 'UU1LSDAAH54321876'], ['الوقود', 'ديزل · 5 بلايص · 6 CV']];
    const boxes = [[3.6, 8.5, 53, 7.5], [3.6, 30, 30, 7.5], [3.6, 11.5, 50, 8.5], [3.6, 38.8, 62, 7.5], [66, 38.8, 30, 7.5]];
    root.innerHTML = `
    <div id="cg" style="position:absolute;left:90px;top:330px;width:800px;height:509px;border-radius:26px;overflow:hidden;box-shadow:0 40px 90px rgba(0,0,0,.55);border:3px solid #3B4349;transform-origin:center">
      <img src="../assets/carte-grise-specimen.png" style="width:100%;height:100%;display:block">
      ${boxes.map((b, i) => `<div class="bx" style="position:absolute;left:${b[0]}%;top:${[13, 29.5, 13.5, 40, 40][i]}%;width:${[55, 30, 36, 60, 30][i]}%;height:8%;border:3px solid var(--ol);border-radius:8px;background:rgba(236,122,69,.16);opacity:0"></div>`).join('')}
      <div id="beam" style="position:absolute;left:0;right:0;height:90px;top:-90px;background:linear-gradient(180deg,rgba(236,122,69,0),rgba(236,122,69,.55),rgba(236,122,69,0))"></div>
    </div>
    ${copy({ top: 90, kicker: 'إضافة طوموبيل', title: 'صوّر الكارط گريز… <em>وسالا</em>' })}
    <div id="form" class="glass" style="position:absolute;right:120px;top:330px;width:830px;padding:14px 34px;direction:rtl">${fields.map((f, i) => `<div class="fr" style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;${i ? 'border-top:1px solid rgba(255,255,255,.1)' : ''}"><span style="color:var(--m);font-weight:600;font-size:30px">${f[0]}</span><span class="fv" data-v="${f[1]}" style="font-weight:800;font-size:34px;direction:ltr;display:flex;gap:14px;align-items:center"><span class="ck" style="color:var(--ok);opacity:0">${IC('check', 32)}</span><span class="tx"></span></span></div>`).join('')}</div>
    <div id="dup" class="chip ok" style="position:absolute;right:120px;top:790px;opacity:0">${IC('shield')}<span>كيعلمك إلا كانت الطوموبيل ديجا كاينة</span></div>`;
  },
  update(root, t) {
    copyAnim(root, t, .5, []);
    const cg = $(root, '#cg'); ap(cg, t, .4, .9, { x: -80, y: 0, s: .95 }); cg.style.transform += ` translateY(${floatY(t, 5)}px) rotate(${-1.2 + Math.sin(t / 4) * .4}deg)`;
    const beam = $(root, '#beam'); const bp = P(t, 1.2, 5.5); beam.style.top = (-90 + bp * 600) + 'px'; beam.style.opacity = bp > 0 && bp < 1 ? 1 : 0;
    $$(root, '.bx').forEach((b, i) => { const p = P(t, 2.0 + i * 1.0, .4); b.style.opacity = p * (1 - P(t, 9.8, .6) * .5); });
    const form = $(root, '#form'); ap(form, t, 1.0, .8, { x: 60, y: 0 });
    $$(root, '.fv').forEach((f, i) => { const t0 = 2.4 + i * 1.0; const txt = f.dataset.v; const n = Math.floor(clamp((t - t0) / 0.8) * txt.length); f.querySelector('.tx').textContent = txt.slice(0, n); f.querySelector('.ck').style.opacity = P(t, t0 + 0.85, .2); });
    pop($(root, '#dup'), t, 9.6, .6);
  },
};

// ---------- 6. Locations, clients, contrats ----------
SCENES.rentals = {
  build(root) {
    root.innerHTML = `${phone(232, 66, 440, 906, `<img class="shot" src="${shot('newrental')}"><img class="shot" id="r2" src="${shot('rentals')}" style="opacity:0"><img class="shot" id="r3" src="${shot('calendar')}" style="opacity:0">`)}
    ${copy({ top: 90, kicker: 'الكراء… بسهولة', title: 'الكراء ف <em>دقيقة</em>', chips: [] })}
    <div id="steps" style="position:absolute;right:120px;top:330px;width:900px;display:flex;flex-direction:column;gap:16px">
      ${[['1', 'كتختار الكليان والطوموبيل والتواريخ', 'الثمن والضمانة كيتحسبو بوحدهم', 'coin'], ['2', 'صوّر البطاقة الوطنية والبيرمي', 'المعلومات كتعمّر بوحدها', 'camera'], ['3', 'العقد كيتصاوب… والكليان كيوقّع ف التيليفون', 'PDF جاهز للطباعة والمشاركة', 'file']].map((s) => `<div class="st glass" style="display:flex;align-items:center;gap:24px;padding:16px 26px"><div class="num" style="width:62px;height:62px;border-radius:50%;background:var(--o);display:flex;align-items:center;justify-content:center;font-weight:900;font-size:38px;flex:none">${s[0]}</div><div style="flex:1"><div style="font-weight:800;font-size:33px;line-height:1.3">${s[1]}</div><div style="font-weight:600;font-size:26px;color:var(--m)">${s[2]}</div></div><span style="color:var(--ol)">${IC(s[3], 48)}</span></div>`).join('')}
    </div>`;
  },
  update(root, t) {
    phoneIn($(root, '.phone'), t); copyAnim(root, t, .6, []);
    const r2 = $(root, '#r2'), r3 = $(root, '#r3'); r2.style.opacity = EIO(P(t, 5.0, .8)); r3.style.opacity = EIO(P(t, 9.4, .8));
    $$(root, '.st').forEach((s, i) => { const p = ap(s, t, 1.6 + i * 3.6, .7, { x: 80, y: 0 }); const act = t >= 1.6 + i * 3.6 && t < 1.6 + (i + 1) * 3.6 + (i === 2 ? 99 : 0); s.style.borderColor = act ? 'rgba(236,122,69,.8)' : 'rgba(255,255,255,.12)'; });
  },
};
