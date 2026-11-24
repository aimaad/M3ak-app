// ---------- 6b. Inspection : carte titre (la fonction principale) ----------
SCENES.inspTitle = {
  build(root) {
    const rings = [0, 1, 2].map((i) => `<div class="rg" style="position:absolute;left:${960 - 300}px;top:${330 - 300}px;width:600px;height:600px;border-radius:50%;border:3px solid rgba(236,122,69,.8);opacity:0"></div>`).join('');
    const brk = (st) => `<div class="tb" style="position:absolute;width:64px;height:64px;${st};opacity:0"></div>`;
    root.innerHTML = `${rings}
    <div id="tcar" style="position:absolute;left:560px;top:170px;width:800px;height:320px;opacity:0">${carSVG({ id: 'T', damages: [{ type: 'scratch', path: 'M392 204 L424 198 L442 206 L472 200' }, { type: 'dent', cx: 640, cy: 208, rx: 24, ry: 13 }] })}
      <div id="tbeam" style="position:absolute;top:-20px;bottom:-20px;width:110px;left:-110px;background:linear-gradient(90deg,rgba(236,122,69,0),rgba(236,122,69,.6),rgba(236,122,69,0))"></div>
      <div id="tbx1" style="position:absolute;left:366px;top:178px;width:112px;height:54px;border:4px solid var(--err);border-radius:12px;background:rgba(240,101,127,.16);opacity:0"></div>
      <div id="tbx2" style="position:absolute;left:566px;top:180px;width:82px;height:58px;border:4px solid var(--err);border-radius:12px;background:rgba(240,101,127,.16);opacity:0"></div></div>
    ${brk('left:520px;top:130px;border-left:7px solid var(--ol);border-top:7px solid var(--ol);border-radius:18px 0 0 0')}${brk('right:520px;top:130px;border-right:7px solid var(--ol);border-top:7px solid var(--ol);border-radius:0 18px 0 0')}${brk('left:520px;top:490px;border-left:7px solid var(--ol);border-bottom:7px solid var(--ol);border-radius:0 0 0 18px')}${brk('right:520px;top:490px;border-right:7px solid var(--ol);border-bottom:7px solid var(--ol);border-radius:0 0 18px 0')}
    <div id="tk" style="position:absolute;left:0;right:0;top:560px;text-align:center;font-weight:800;font-size:34px;color:var(--ol)">الميزة الرئيسية</div>
    <div id="th" style="position:absolute;left:0;right:0;top:620px;text-align:center;font-weight:900;font-size:128px;line-height:1.2">الفحص الذكي <span style="color:var(--ol)">بالكاميرا</span></div>
    <div id="ts" style="position:absolute;left:0;right:0;top:800px;text-align:center;font-weight:700;font-size:42px;color:#D5DADC">الحاجة اللي كتبدّل كلشي ف تسيير الوكالة</div>`;
  },
  update(root, t) {
    $$(root, '.rg').forEach((r, i) => { const q = ((t * 0.55) + i / 3) % 1; r.style.opacity = (1 - q) * .55 * P(t, .2, .6); r.style.transform = `scale(${.35 + q * 1.5})`; });
    const c = $(root, '#tcar'); const cp = EO(P(t, .2, .9)); c.style.opacity = cp; c.style.transform = `translateY(${(1 - cp) * 40 + floatY(t, 6)}px) scale(${.92 + .08 * cp})`;
    $$(root, '.tb').forEach((b) => { b.style.opacity = P(t, .5, .5) * (.7 + .3 * Math.sin(t * 5)); });
    const bp = P(t, 1.0, 2.2); const bm = $(root, '#tbeam'); bm.style.left = (-110 + bp * 920) + 'px'; bm.style.opacity = bp > 0 && bp < 1 ? 1 : 0;
    const a = P(t, 2.1, .4), b = P(t, 2.7, .4);
    $(root, '#tbx1').style.opacity = a; $(root, '#tbx1').style.transform = `scale(${1 + (1 - EB(a)) * .3})`; $(root, '#tbx2').style.opacity = b; $(root, '#tbx2').style.transform = `scale(${1 + (1 - EB(b)) * .3})`;
    ap($(root, '#tk'), t, .4, .6, { y: 20 }); ap($(root, '#th'), t, .7, .8, { y: 40, s: .94 }); ap($(root, '#ts'), t, 1.8, .7, { y: 24 });
  },
};

// ---------- 7. Inspection : capture guidée ----------
// Nombres : l'espace insécable fait partie du nombre (sinon « 5 000 » s'affiche « 000 5 » en arabe).
const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const SHOTS = [
  { name: 'الواجهة الأمامية', flip: 1, z: 1.9, tx: -42 },
  { name: 'الجنب الأيمن', flip: 1, z: 1, tx: 0 },
  { name: 'الواجهة الخلفية', flip: -1, z: 1.9, tx: -42 },
  { name: 'الجنب الأيسر', flip: -1, z: 1, tx: 0 },
];
const shotThumb = (id, k, h) => `<div style="position:relative;width:100%;height:${h}px;overflow:hidden;border-radius:14px;background:radial-gradient(260px 160px at 50% 70%,#33444B,#141B1F 80%)"><div style="position:absolute;left:2%;right:2%;top:14%;bottom:8%;transform:translateX(${SHOTS[k].tx}%) scaleX(${SHOTS[k].flip}) scale(${SHOTS[k].z})">${carSVG({ id: id + k })}</div></div>`;
SCENES.inspIntro = {
  build(root) {
    const cam = `<div style="position:absolute;inset:0;background:linear-gradient(180deg,#0E1315,#1A2226 55%,#0E1315);direction:rtl;color:#fff">
      <div style="display:flex;justify-content:space-between;align-items:center;padding:30px 24px 10px"><div style="font-weight:800;font-size:28px">فحص الخروج</div><div id="cnt" style="display:none;background:var(--o);border-radius:999px;padding:4px 18px;font-weight:800;font-size:26px;direction:ltr">1 / 4</div></div>
      <div id="vf" style="position:absolute;left:18px;right:18px;top:96px;height:480px;border-radius:30px;overflow:hidden;background:radial-gradient(420px 300px at 50% 60%,#33444B,#141B1F 75%);border:2px solid rgba(255,255,255,.14)">
        <div style="position:absolute;inset:0;background-image:linear-gradient(90deg,transparent 33%,rgba(255,255,255,.12) 33%,rgba(255,255,255,.12) calc(33% + 1px),transparent calc(33% + 1px),transparent 66%,rgba(255,255,255,.12) 66%,rgba(255,255,255,.12) calc(66% + 1px),transparent calc(66% + 1px)),linear-gradient(180deg,transparent 33%,rgba(255,255,255,.12) 33%,rgba(255,255,255,.12) calc(33% + 1px),transparent calc(33% + 1px),transparent 66%,rgba(255,255,255,.12) 66%,rgba(255,255,255,.12) calc(66% + 1px),transparent calc(66% + 1px))"></div>
        <div style="position:absolute;left:0;right:0;bottom:0;height:140px;background:linear-gradient(180deg,rgba(0,0,0,0),rgba(0,0,0,.55))"></div>
        <div id="vcar" style="position:absolute;left:2%;right:2%;top:100px;height:290px">${carSVG({ id: 'v' })}</div>
        <div id="guide" style="position:absolute;left:36px;right:36px;top:108px;bottom:92px;border:3px dashed rgba(236,122,69,.9);border-radius:26px"></div>
        <div id="scan" style="position:absolute;left:0;right:0;height:70px;top:0;background:linear-gradient(180deg,rgba(236,122,69,0),rgba(236,122,69,.5),rgba(236,122,69,0))"></div>
        <div id="lbl" style="position:absolute;top:16px;left:0;right:0;text-align:center"><span style="display:inline-block;background:rgba(10,12,13,.7);border:1.5px solid rgba(236,122,69,.8);border-radius:999px;padding:6px 22px;font-weight:800;font-size:26px">الواجهة الأمامية</span></div>
        <div id="hint" style="position:absolute;top:72px;left:0;right:0;text-align:center;font-weight:700;font-size:21px;color:#D5DADC">قرّب شوية · وسط الإطار</div>
        <div class="co" style="position:absolute;left:22px;top:114px;width:46px;height:46px;border-left:6px solid var(--ol);border-top:6px solid var(--ol);border-radius:14px 0 0 0"></div>
        <div class="co" style="position:absolute;right:22px;top:114px;width:46px;height:46px;border-right:6px solid var(--ol);border-top:6px solid var(--ol);border-radius:0 14px 0 0"></div>
        <div class="co" style="position:absolute;left:22px;bottom:84px;width:46px;height:46px;border-left:6px solid var(--ol);border-bottom:6px solid var(--ol);border-radius:0 0 0 14px"></div>
        <div class="co" style="position:absolute;right:22px;bottom:84px;width:46px;height:46px;border-right:6px solid var(--ol);border-bottom:6px solid var(--ol);border-radius:0 0 14px 0"></div>
        <div style="position:absolute;left:14px;right:14px;bottom:14px;display:flex;gap:8px;justify-content:center;direction:rtl">${['الإضاءة', 'الوضوح', 'الإطار'].map((x) => `<span class="q" style="display:inline-flex;align-items:center;gap:6px;background:rgba(61,220,151,.18);border:1.5px solid rgba(61,220,151,.6);color:#BFF5DC;border-radius:999px;padding:3px 12px;font-weight:700;font-size:19px;opacity:0">${IC('check', 18)}${x}</span>`).join('')}</div>
        <div id="ov" style="position:absolute;inset:0;background:rgba(14,19,21,.86);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;opacity:0;color:var(--ol)">${IC('spark', 76)}<div style="color:#fff;font-weight:800;font-size:27px">كيتصيفطو للتحليل…</div></div>
        <div id="flash" style="position:absolute;inset:0;background:#fff;opacity:0"></div>
      </div>
      <div id="seg" style="position:absolute;left:22px;right:22px;top:598px;display:grid;grid-template-columns:repeat(4,1fr);gap:10px">${'<i style="display:block;height:12px;border-radius:6px;background:rgba(255,255,255,.14)"></i>'.repeat(4)}</div>
      <div id="strip" style="position:absolute;left:22px;right:22px;top:628px;display:grid;grid-template-columns:repeat(4,1fr);gap:10px;direction:rtl">${[0, 1, 2, 3].map((k) => `<div class="sl" style="position:relative;opacity:.25">${shotThumb('s', k, 84)}<span class="sk" style="position:absolute;top:4px;left:4px;width:26px;height:26px;border-radius:50%;background:var(--ok);color:#06281A;display:flex;align-items:center;justify-content:center;opacity:0">${IC('check', 18)}</span></div>`).join('')}</div>
      <div style="position:absolute;left:0;right:0;top:728px;text-align:center;font-weight:700;font-size:22px;color:#B4BABC;white-space:nowrap">نفس الزوايا ف الخروج والرجوع</div>
      <div style="position:absolute;left:0;right:0;bottom:26px;display:flex;justify-content:center"><div id="sh" style="width:92px;height:92px;border-radius:50%;border:6px solid #fff;display:flex;align-items:center;justify-content:center"><div style="width:68px;height:68px;border-radius:50%;background:#fff"></div></div></div>
    </div>`;
    root.innerHTML = `${phone(232, 66, 440, 906, cam)}
    ${copy({ top: 110, kicker: 'الفحص الذكي بالكاميرا', title: 'صوّر الطوموبيل… <em>وكلشي كيتحلّل</em>', chips: [{ t: 'فحص الخروج', icon: 'check', cls: 'ok' }, { t: 'فحص الرجوع', icon: 'check', cls: 'ok' }, { t: 'خدّام بلا أنترنيت', icon: 'wifioff', cls: 'o' }] })}
    <div id="cards" style="position:absolute;right:120px;top:626px;width:900px;display:flex;gap:16px;direction:rtl">${SHOTS.map((s, k) => `<div class="cd glass" style="position:relative;flex:1;padding:12px;opacity:0">${shotThumb('c', k, 100)}<div style="font-weight:800;font-size:22px;text-align:center;margin-top:6px;line-height:1.3;white-space:nowrap">${s.name}</div><span class="ck2" style="position:absolute;top:18px;left:18px;width:34px;height:34px;border-radius:50%;background:var(--ok);color:#06281A;display:flex;align-items:center;justify-content:center;opacity:0">${IC('check', 22)}</span></div>`).join('')}</div>
    <div id="rdy" class="chip o" style="position:absolute;right:120px;top:840px;opacity:0">${IC('spark')}<span>جاهزين للتحليل بالذكاء الاصطناعي</span></div>`;
  },
  update(root, t) {
    phoneIn($(root, '.phone'), t); copyAnim(root, t, .5, [1.0, 1.6, 2.2]);
    const T0 = 1.8, D = 2.5; const el = t - T0; const done = el >= 4 * D;
    const k = el < 0 ? 0 : Math.min(3, Math.floor(el / D)); const lt = el < 0 ? 0 : (done ? D : el - k * D); const S = SHOTS[k];
    const al = lt > 0.9; const col = al ? 'var(--ok)' : 'var(--ol)';
    $(root, '#cnt').textContent = `${done ? 4 : k + 1} / 4`;
    const filled = (i) => done || i < k || (i === k && lt >= 1.75);
    $$(root, '#seg i').forEach((s, i) => { s.style.background = filled(i) ? 'var(--ol)' : 'rgba(255,255,255,.14)'; });
    $(root, '#lbl span').textContent = S.name; $(root, '#lbl span').style.borderColor = al ? 'rgba(61,220,151,.9)' : 'rgba(236,122,69,.8)';
    $(root, '#hint').textContent = al ? 'مزيان · ثبّت التيليفون' : 'قرّب شوية · وسط الإطار';
    const settle = EO(P(lt, 0.05, 0.85)); const car = $(root, '#vcar');
    car.style.opacity = P(lt, 0, .3); car.style.transform = `translateX(${S.tx}%) scaleX(${S.flip}) scale(${S.z * (1.18 - 0.18 * settle)}) translateY(${Math.sin(t * 1.3) * 3}px)`;
    const g = $(root, '#guide'); g.style.borderColor = al ? 'rgba(61,220,151,.95)' : 'rgba(236,122,69,.9)'; g.style.borderStyle = al ? 'solid' : 'dashed';
    $$(root, '.co').forEach((c) => { c.style.opacity = .7 + .3 * Math.sin(t * 5); c.style.borderColor = col; });
    const sp = P(lt, 0.05, 0.85); const sc = $(root, '#scan'); sc.style.top = (-70 + sp * 540) + 'px'; sc.style.opacity = sp > 0 && sp < 1 && !done ? 1 : 0;
    $$(root, '.q').forEach((q, i) => { q.style.opacity = done ? 0 : P(lt, 0.9 + i * 0.2, 0.2); });
    const fl = lt > 1.75 && lt < 2.2 ? .85 * (1 - (lt - 1.75) / .45) : 0; $(root, '#flash').style.opacity = el < 0 ? 0 : fl;
    $(root, '#sh').style.transform = `scale(${1 - (lt > 1.7 && lt < 1.95 ? .12 : 0)})`;
    $(root, '#ov').style.opacity = P(t, T0 + 4 * D, .5);
    $$(root, '.sl').forEach((s, i) => { s.style.opacity = filled(i) ? 1 : .25; $(s, '.sk').style.opacity = filled(i) ? 1 : 0; });
    $$(root, '.cd').forEach((c, i) => { const p = P(t, 2.4 + i * .25, .5); c.style.opacity = p * (filled(i) ? 1 : .55); c.style.transform = `translateY(${(1 - EO(p)) * 30}px)`; $(c, '.ck2').style.opacity = filled(i) ? 1 : 0; c.style.borderColor = filled(i) ? 'rgba(61,220,151,.6)' : ''; });
    pop($(root, '#rdy'), t, T0 + 4 * D + .4, .5);
  },
};

// ---------- 8. Inspection : comparaison par l'IA ----------
SCENES.inspAI = {
  build(root) {
    const old = { type: 'scratch', path: 'M120 214 L140 208 L158 216 L176 210' };
    const nw1 = { type: 'scratch', path: 'M392 204 L424 198 L442 206 L472 200' }, nw2 = { type: 'dent', cx: 640, cy: 208, rx: 24, ry: 13 };
    const grid = '<div class="gd" style="position:absolute;inset:0;opacity:0;background-image:linear-gradient(rgba(255,255,255,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.07) 1px,transparent 1px);background-size:40px 40px"></div>';
    const panel = (id, left, label, cls, car, inner = '') => `<div id="${id}" class="glass" style="position:absolute;left:${left}px;top:215px;width:790px;height:400px;overflow:hidden;border-color:${cls === 'o' ? 'rgba(236,122,69,.6)' : 'rgba(255,255,255,.14)'}">
        ${grid}
        <div style="position:absolute;right:22px;top:18px;z-index:3;padding:6px 22px;border-radius:999px;font-weight:800;font-size:28px;background:${cls === 'o' ? 'var(--o)' : 'rgba(255,255,255,.14)'}">${label}</div>
        <div style="position:absolute;left:45px;top:70px;width:700px;height:280px">${car}</div>${inner}</div>`;
    const lab = (txt, top) => `<span style="position:absolute;top:${top}px;right:0;white-space:nowrap;background:var(--err);color:#111;border-radius:10px;padding:2px 14px;font-weight:800;font-size:25px">${txt}</span>`;
    const inA = `<div id="beam" style="position:absolute;top:0;bottom:0;width:140px;left:-140px;background:linear-gradient(90deg,rgba(236,122,69,0),rgba(236,122,69,.55),rgba(236,122,69,0));z-index:2"></div>
        <div id="hgA" style="position:absolute;left:330px;top:190px;width:210px;height:120px;border-radius:50%;background:radial-gradient(closest-side,rgba(240,101,127,.5),rgba(240,101,127,0));opacity:0"></div>
        <div id="hgB" style="position:absolute;left:530px;top:180px;width:150px;height:130px;border-radius:50%;background:radial-gradient(closest-side,rgba(240,101,127,.5),rgba(240,101,127,0));opacity:0"></div>
        <div id="oldA" style="position:absolute;left:128px;top:232px;width:96px;height:44px;border:3px dashed #9AA5AC;border-radius:10px;opacity:0"></div>
        <div id="bxA" style="position:absolute;left:366px;top:224px;width:112px;height:54px;border:4px solid var(--err);border-radius:12px;background:rgba(240,101,127,.14);opacity:0">${lab('خدش · جديد', -44)}</div>
        <div id="bxB" style="position:absolute;left:566px;top:226px;width:82px;height:58px;border:4px solid var(--err);border-radius:12px;background:rgba(240,101,127,.14);opacity:0">${lab('كدمة · جديد', -96)}</div>`;
    const inB = '<div id="oldB" style="position:absolute;left:128px;top:232px;width:96px;height:44px;border:3px dashed #9AA5AC;border-radius:10px;opacity:0"></div>';
    const steps = [['camera', 'ترتيب الصور'], ['eye', 'مقارنة قبل وبعد'], ['alert', 'كشف الأضرار الجديدة'], ['coin', 'تقدير التكلفة']];
    const res = [['خدش · الباب الأمامي الأيمن', 'متوسطة', 96, 'حوالي 850 د.م', 1000], ['كدمة · الجناح الأمامي', 'خفيفة', 91, 'حوالي 300 د.م', 130]];
    root.innerHTML = `
    ${copy({ top: 28, kicker: 'الذكاء الاصطناعي', title: 'كيقارن… وكيطلّع غير <em>الجديد</em>', w: 1600 })}
    ${panel('pB', 1000, 'قبل · الخروج', 'g', carSVG({ id: 'B', damages: [old] }), inB)}
    ${panel('pA', 130, 'بعد · الرجوع', 'o', carSVG({ id: 'A', damages: [old, nw1, nw2] }), inA)}
    <div id="oldTag" class="chip" style="position:absolute;left:1022px;top:548px;font-size:26px;opacity:0;color:#CBD2D6;padding:6px 20px">${IC('eye', 28)}<span>ضرر قديم · ما كيتحسبش</span></div>
    <div id="arrow" style="position:absolute;left:928px;top:385px;width:72px;text-align:center;color:var(--ol);opacity:0">${IC('spark', 60)}</div>
    <div id="steps" style="position:absolute;left:130px;right:130px;top:650px;display:flex;gap:18px;direction:rtl">${steps.map((s) => `<div class="sp glass" style="flex:1;height:108px;display:flex;align-items:center;gap:14px;padding:0 20px"><span style="color:var(--ol);display:flex">${IC(s[0], 42)}</span><span style="font-weight:800;font-size:28px;flex:1;line-height:1.25">${s[1]}</span><span style="position:relative;width:40px;height:40px;flex:none"><i class="spin" style="position:absolute;inset:3px;border:4px solid rgba(255,255,255,.18);border-top-color:var(--ol);border-radius:50%;opacity:0"></i><span class="ck" style="position:absolute;inset:0;color:var(--ok);opacity:0;display:flex">${IC('check', 40)}</span></span></div>`).join('')}</div>
    ${res.map((c) => `<div class="rc glass" style="position:absolute;left:${c[4]}px;top:645px;width:790px;height:226px;padding:18px 28px;direction:rtl">
      <div style="display:flex;justify-content:space-between;align-items:center"><div style="font-weight:900;font-size:36px;line-height:1.3">${c[0]}</div><div style="background:var(--err);color:#111;font-weight:900;font-size:26px;border-radius:999px;padding:2px 18px;flex:none">جديد</div></div>
      <div style="display:flex;gap:26px;margin-top:10px;font-weight:700;font-size:28px;color:#D5DADC;line-height:1.4"><span>الخطورة: <b style="color:#fff">${c[1]}</b></span><span>الثقة: <b class="cf" data-v="${c[2]}" style="color:var(--ok);direction:ltr;display:inline-block">0%</b></span><span>التكلفة: <b style="color:var(--ol)">${c[3]}</b></span></div>
      <div style="display:flex;align-items:center;gap:22px;margin-top:16px"><div style="flex:1;height:12px;border-radius:6px;background:rgba(255,255,255,.12);overflow:hidden"><div class="cb" style="height:100%;width:0;background:linear-gradient(90deg,var(--o),var(--ok))"></div></div>
      <div class="dec" style="display:flex;gap:10px;opacity:0"><span class="chip ok" style="font-size:24px;padding:4px 16px">${IC('check', 24)}أكّد</span><span class="chip err" style="font-size:24px;padding:4px 16px">${IC('x', 24)}رفض</span></div></div></div>`).join('')}`;
  },
  update(root, t) {
    copyAnim(root, t, .4, []);
    ap($(root, '#pB'), t, .6, .8, { x: 80, y: 0 }); ap($(root, '#pA'), t, 1.1, .8, { x: -80, y: 0 });
    $$(root, '.gd').forEach((g) => { g.style.opacity = P(t, 2.2, .5) * (1 - P(t, 9.4, .6)); });
    const st = $(root, '#steps'); st.style.opacity = P(t, 1.6, .5) * (1 - P(t, 10.8, .5));
    $$(root, '.sp').forEach((s, i) => { const t0 = 2.0 + i * 2.1; const a = P(t, t0, .3); const dn = t > t0 + 1.9; $(s, '.spin').style.opacity = a * (dn ? 0 : 1); $(s, '.spin').style.transform = `rotate(${t * 420}deg)`; $(s, '.ck').style.opacity = P(t, t0 + 1.9, .25); s.style.borderColor = a > 0 && !dn ? 'rgba(236,122,69,.85)' : (dn ? 'rgba(61,220,151,.45)' : ''); s.style.opacity = .55 + .45 * a; });
    const bp = P(t, 3.2, 3.6); const beam = $(root, '#beam'); beam.style.left = (-140 + bp * 930) + 'px'; beam.style.opacity = bp > 0 && bp < 1 ? 1 : 0;
    $(root, '#arrow').style.opacity = P(t, 2.4, .5) * (1 - P(t, 7, .5)); $(root, '#arrow').style.transform = `rotate(${t * 40}deg)`;
    const a = $(root, '#bxA'), b = $(root, '#bxB'); const pa = P(t, 6.4, .45), pb = P(t, 8.0, .45);
    a.style.opacity = pa; a.style.transform = `scale(${1 + (1 - EB(pa)) * .3})`; b.style.opacity = pb; b.style.transform = `scale(${1 + (1 - EB(pb)) * .3})`;
    $(root, '#hgA').style.opacity = pa * (.7 + .3 * Math.sin(t * 4)); $(root, '#hgB').style.opacity = pb * (.7 + .3 * Math.sin(t * 4 + 1));
    const po = P(t, 9.0, .6); ['#oldA', '#oldB'].forEach((s) => { $(root, s).style.opacity = po; }); $(root, '#oldTag').style.opacity = po;
    $$(root, '.rc').forEach((c, i) => { ap(c, t, 11.6 + i * 1.1, .7, { y: 40 }); const v = Number($(c, '.cf').dataset.v); const q = EO(P(t, 12.0 + i * 1.1, 1.1)); $(c, '.cf').textContent = Math.round(v * q) + '%'; $(c, '.cb').style.width = (v * q) + '%'; const d = $(c, '.dec'); d.style.opacity = P(t, 15 + i * .4, .5); });
    const dcs = $$(root, '.rc')[0]; const ok = P(t, 16.6, .4); if (ok > 0) { $(dcs, '.dec .ok').style.boxShadow = `0 0 ${24 * ok}px rgba(61,220,151,.8)`; }
  },
};

// ---------- 9. Inspection : rapport et caution ----------
SCENES.inspReport = {
  build(root) {
    const rep = `<div style="position:absolute;inset:0;background:#F5F5F3;color:#202527;direction:rtl">
      <div style="background:#202527;color:#fff;padding:22px 24px 16px;border-radius:0 0 30px 30px"><div style="display:flex;justify-content:space-between;align-items:center"><div style="font-weight:900;font-size:30px">تقرير الفحص</div><div class="plate" style="font-size:20px"><b>8921</b><b>ب</b><b>14</b></div></div><div style="margin-top:8px;color:#B4BABC;font-weight:600;font-size:22px">Dacia Logan · كراء RES-2026-00031</div></div>
      <div id="rb1" style="margin:14px 18px 0;border-radius:20px;background:#FCE4E8;border:2px solid #F0657F;padding:10px 16px"><div style="display:flex;gap:10px;align-items:center;color:#9C2037;font-weight:900;font-size:25px"><span style="flex:none;color:#C23A55">${IC('alert', 30)}</span>2 أضرار جديدة · ما كانتش ف الخروج</div></div>
      <div id="rb2" style="margin:12px 18px 0;display:flex;gap:12px"><div style="flex:1;border-radius:18px;background:#fff;border:1.5px solid #E4E5E3;padding:8px"><div style="font-weight:700;font-size:18px;color:#6C777E;text-align:center">قبل</div>${'<div style="height:62px">' + carSVG({ id: 'rB' }) + '</div>'}</div><div style="flex:1;border-radius:18px;background:#fff;border:2px solid #CA531D;padding:8px"><div style="font-weight:700;font-size:18px;color:#CA531D;text-align:center">بعد</div>${'<div style="height:62px">' + carSVG({ id: 'rA', damages: [{ type: 'scratch', path: 'M392 204 L424 198 L442 206 L472 200' }, { type: 'dent', cx: 640, cy: 208, rx: 24, ry: 13 }] }) + '</div>'}</div></div>
      <div id="rb3" style="margin:12px 18px 0;border-radius:20px;background:#fff;border:1.5px solid #E4E5E3;padding:6px 16px">
        <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;font-weight:800;font-size:22px"><span>خدش · الباب الأيمن</span><span style="color:#CA531D">850 د.م</span></div>
        <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;font-weight:800;font-size:22px;border-top:1px solid #ECEDEB"><span>كدمة · الجناح الأمامي</span><span style="color:#CA531D">300 د.م</span></div></div>
      <div id="rb4" style="margin:12px 18px 0;border-radius:20px;background:#fff;border:1.5px solid #E4E5E3;padding:10px 16px">
        <div style="display:flex;justify-content:space-between;font-weight:700;font-size:22px;color:#6C777E"><span>الضمانة</span><span style="color:#202527;font-weight:800">5 000 د.م</span></div>
        <div style="height:14px;border-radius:7px;background:#ECEDEB;margin:10px 0;overflow:hidden;direction:ltr"><div id="cbar" style="height:100%;width:77%;background:#CA531D;border-radius:7px"></div></div>
        <div style="display:flex;justify-content:space-between;font-weight:700;font-size:22px;color:#C23A55"><span>الخصم</span><span id="ded" style="font-weight:900">0 د.م</span></div>
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-top:6px;font-weight:900;font-size:28px"><span>الباقي للكليان</span><span id="rest" style="color:#1F9D6B">5 000 د.م</span></div></div>
      <div id="rb5" style="position:absolute;left:18px;right:18px;bottom:20px;display:flex;gap:12px"><div style="flex:1;background:#202527;color:#fff;border-radius:18px;padding:16px 0;text-align:center;font-weight:800;font-size:23px">PDF · التقرير</div><div id="wa" style="flex:1;background:#25A55F;color:#fff;border-radius:18px;padding:16px 0;text-align:center;font-weight:800;font-size:23px">واتساب · صيفط</div></div></div>`;
    root.innerHTML = `${phone(232, 66, 440, 906, rep)}
    ${copy({ top: 200, kicker: 'التقرير', title: 'تقرير جاهز… <em>وصيفطو ف الواتساب</em>', chips: [{ t: 'صور قبل وبعد', icon: 'camera', cls: 'o' }, { t: 'الخصم من الضمانة بوحدو', icon: 'coin', cls: 'o' }, { t: 'PDF بلا مجهود', icon: 'file', cls: 'o' }, { t: 'بلا نقاش', icon: 'shield', cls: 'ok' }] })}`;
  },
  update(root, t) {
    phoneIn($(root, '.phone'), t); copyAnim(root, t, .8, [4.2, 5.4, 6.6, 9.0]);
    ['#rb1', '#rb2', '#rb3', '#rb4', '#rb5'].forEach((s, i) => ap($(root, s), t, 1.0 + i * .6, .6, { y: 24 }));
    const q = EO(P(t, 4.6, 2.2)); $(root, '#ded').textContent = fmt(Math.round(1150 * q)) + ' د.م';
    $(root, '#rest').textContent = fmt(5000 - Math.round(1150 * q)) + ' د.م'; $(root, '#cbar').style.width = (100 - 23 * q - 0) + '%';
    const w = $(root, '#wa'); const pu = P(t, 8.6, .3); w.style.transform = `scale(${1 + .06 * Math.sin(pu * Math.PI) + .03 * Math.sin(t * 4) * (t > 8.6 ? 1 : 0)})`;
  },
};
