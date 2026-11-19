// ---------- 7. Inspection : capture guidée ----------
const ANGLES = ['الواجهة الأمامية', '3/4 أمامي أيمن', 'الجنب الأيمن', '3/4 خلفي أيمن', 'الواجهة الخلفية', '3/4 خلفي أيسر', 'الجنب الأيسر', '3/4 أمامي أيسر', 'الكابو', 'السقف', 'الزجاج الأمامي', 'العجلة الأمامية اليمنى', 'العجلة الخلفية اليمنى', 'العجلة الخلفية اليسرى', 'العجلة الأمامية اليسرى', 'لوحة القيادة', 'الفولان', 'الكراسي الأمامية', 'البانكيط الخلفية', 'الكوفر', 'السقف من الداخل', 'التابي', 'فرانة اليد', 'الأضواء'];
SCENES.inspIntro = {
  build(root) {
    const bars = Array.from({ length: 24 }, () => '<i style="display:block;height:12px;border-radius:6px;background:rgba(255,255,255,.14)"></i>').join('');
    const cam = `<div style="position:absolute;inset:0;background:linear-gradient(180deg,#0E1315,#1A2226 55%,#0E1315);direction:rtl;color:#fff">
      <div style="display:flex;justify-content:space-between;align-items:center;padding:30px 24px 10px"><div style="font-weight:800;font-size:28px">فحص الخروج</div><div id="cnt" style="background:var(--o);border-radius:999px;padding:4px 18px;font-weight:800;font-size:26px;direction:ltr">1 / 24</div></div>
      <div id="vf" style="position:absolute;left:18px;right:18px;top:96px;height:510px;border-radius:30px;overflow:hidden;background:radial-gradient(420px 300px at 50% 60%,#33444B,#141B1F 75%);border:2px solid rgba(255,255,255,.14)">
        <div style="position:absolute;left:0;right:0;bottom:0;height:150px;background:linear-gradient(180deg,rgba(0,0,0,0),rgba(0,0,0,.55))"></div>
        <div id="vcar" style="position:absolute;left:2%;right:2%;top:120px;height:290px">${carSVG({ id: 'v' })}</div>
        <div id="lbl" style="position:absolute;top:16px;left:0;right:0;text-align:center"><span style="display:inline-block;background:rgba(10,12,13,.7);border:1.5px solid rgba(236,122,69,.8);border-radius:999px;padding:6px 22px;font-weight:800;font-size:26px">الواجهة الأمامية</span></div>
        <div id="hint" style="position:absolute;bottom:18px;left:0;right:0;text-align:center;font-weight:700;font-size:22px;color:#D5DADC">قرّب شوية · وسط الإطار</div>
        <div class="co" style="position:absolute;left:22px;top:70px;width:46px;height:46px;border-left:6px solid var(--ol);border-top:6px solid var(--ol);border-radius:14px 0 0 0"></div>
        <div class="co" style="position:absolute;right:22px;top:70px;width:46px;height:46px;border-right:6px solid var(--ol);border-top:6px solid var(--ol);border-radius:0 14px 0 0"></div>
        <div class="co" style="position:absolute;left:22px;bottom:60px;width:46px;height:46px;border-left:6px solid var(--ol);border-bottom:6px solid var(--ol);border-radius:0 0 0 14px"></div>
        <div class="co" style="position:absolute;right:22px;bottom:60px;width:46px;height:46px;border-right:6px solid var(--ol);border-bottom:6px solid var(--ol);border-radius:0 0 14px 0"></div>
        <div id="flash" style="position:absolute;inset:0;background:#fff;opacity:0"></div>
      </div>
      <div id="seg" style="position:absolute;left:22px;right:22px;top:630px;display:grid;grid-template-columns:repeat(12,1fr);gap:8px">${bars}</div>
      <div style="position:absolute;left:0;right:0;top:688px;text-align:center;font-weight:700;font-size:22px;color:#B4BABC;white-space:nowrap">نفس الزوايا ف الخروج والرجوع</div>
      <div style="position:absolute;left:0;right:0;bottom:30px;display:flex;justify-content:center"><div id="sh" style="width:92px;height:92px;border-radius:50%;border:6px solid #fff;display:flex;align-items:center;justify-content:center"><div style="width:68px;height:68px;border-radius:50%;background:#fff"></div></div></div>
    </div>`;
    root.innerHTML = `${phone(232, 66, 440, 906, cam)}
    ${copy({ top: 190, kicker: 'الفحص الذكي بالكاميرا', title: '24 زاوية… كل زاوية <em>بإرشاد واضح</em>', lead: 'نفس التصاور ف الخروج وف الرجوع… باش المقارنة تكون دقيقة.', chips: [{ t: 'فحص الخروج', icon: 'check', cls: 'ok' }, { t: 'فحص الرجوع', icon: 'check', cls: 'ok' }, { t: 'خدّام بلا أنترنيت', icon: 'wifioff', cls: 'o' }] })}`;
  },
  update(root, t) {
    phoneIn($(root, '.phone'), t); copyAnim(root, t, .9, [8.6, 9.6, 11.6]);
    const prog = P(t, 1.8, 10.2); const n = 1 + Math.floor(prog * 23.999);
    $(root, '#cnt').textContent = `${n} / 24`;
    const segs = $$(root, '#seg i'); segs.forEach((s, i) => { s.style.background = i < n ? 'var(--ol)' : 'rgba(255,255,255,.14)'; });
    $(root, '#lbl span').textContent = ANGLES[n - 1];
    const frac = (prog * 23.999) % 1; // éclair juste après chaque prise
    $(root, '#flash').style.opacity = t > 1.8 && t < 12.1 ? Math.max(0, 0.75 - frac * 6) * (prog > 0 ? 1 : 0) : 0;
    const car = $(root, '#vcar'); const flip = (n % 2 === 0) ? -1 : 1; car.style.transform = `scaleX(${flip}) scale(${.9 + .12 * Math.sin(frac * Math.PI)}) translateY(${Math.sin(t * 1.3) * 3}px)`;
    $$(root, '.co').forEach((c) => { c.style.opacity = .65 + .35 * Math.sin(t * 5); });
    const sh = $(root, '#sh'); sh.style.transform = `scale(${1 - Math.max(0, .12 - frac * .6)})`;
  },
};

// ---------- 8. Inspection : comparaison par l'IA ----------
SCENES.inspAI = {
  build(root) {
    const old = { type: 'scratch', path: 'M120 214 L140 208 L158 216 L176 210' };
    const nw1 = { type: 'scratch', path: 'M392 204 L424 198 L442 206 L472 200' }, nw2 = { type: 'dent', cx: 640, cy: 208, rx: 24, ry: 13 };
    const panel = (id, left, label, cls, car) => `<div id="${id}" class="glass" style="position:absolute;left:${left}px;top:215px;width:790px;height:420px;overflow:hidden;border-color:${cls === 'o' ? 'rgba(236,122,69,.6)' : 'rgba(255,255,255,.14)'}">
        <div style="position:absolute;right:22px;top:18px;z-index:3;padding:6px 22px;border-radius:999px;font-weight:800;font-size:28px;background:${cls === 'o' ? 'var(--o)' : 'rgba(255,255,255,.14)'}">${label}</div>
        <div style="position:absolute;left:45px;top:70px;width:700px;height:280px">${car}</div>`;
    root.innerHTML = `
    ${copy({ top: 28, kicker: 'الذكاء الاصطناعي', title: 'كيقارن… وكيطلّع غير <em>الجديد</em>', w: 1600 })}
    ${panel('pB', 1000, 'قبل · الخروج', 'g', carSVG({ id: 'B', damages: [old] }))}
        <div id="oldB" style="position:absolute;left:128px;top:232px;width:96px;height:44px;border:3px dashed #9AA5AC;border-radius:10px;opacity:0"></div></div>
    ${panel('pA', 130, 'بعد · الرجوع', 'o', carSVG({ id: 'A', damages: [old, nw1, nw2] }))}
        <div id="beam" style="position:absolute;top:0;bottom:0;width:140px;left:-140px;background:linear-gradient(90deg,rgba(236,122,69,0),rgba(236,122,69,.55),rgba(236,122,69,0));z-index:2"></div>
        <div id="oldA" style="position:absolute;left:128px;top:232px;width:96px;height:44px;border:3px dashed #9AA5AC;border-radius:10px;opacity:0"></div>
        <div id="bxA" style="position:absolute;left:366px;top:224px;width:112px;height:54px;border:4px solid var(--err);border-radius:12px;background:rgba(240,101,127,.14);opacity:0"><span style="position:absolute;top:-44px;right:0;white-space:nowrap;background:var(--err);color:#111;border-radius:10px;padding:2px 14px;font-weight:800;font-size:25px">خدش · جديد</span></div>
        <div id="bxB" style="position:absolute;left:566px;top:226px;width:82px;height:58px;border:4px solid var(--err);border-radius:12px;background:rgba(240,101,127,.14);opacity:0"><span style="position:absolute;top:-96px;right:0;white-space:nowrap;background:var(--err);color:#111;border-radius:10px;padding:2px 14px;font-weight:800;font-size:25px">كدمة · جديد</span></div></div>
    <div id="oldTag" class="chip" style="position:absolute;left:1022px;top:560px;font-size:26px;opacity:0;color:#CBD2D6;padding:6px 20px">${IC('eye', 28)}<span>ضرر قديم · ما كيتحسبش</span></div>
    <div id="arrow" style="position:absolute;left:928px;top:400px;width:72px;text-align:center;color:var(--ol);opacity:0">${IC('spark', 60)}</div>
    ${[['خدش · الباب الأمامي الأيمن', 'متوسطة', 96, 'حوالي 850 د.م', 1000], ['كدمة · الرفرف الأمامي', 'خفيفة', 91, '≈ 300 د.م', 130]].map((c, i) => `<div class="rc glass" style="position:absolute;left:${c[4]}px;top:655px;width:790px;height:184px;padding:18px 28px;direction:rtl">
      <div style="display:flex;justify-content:space-between;align-items:center"><div style="font-weight:900;font-size:36px">${c[0]}</div><div class="nw" style="background:var(--err);color:#111;font-weight:900;font-size:26px;border-radius:999px;padding:2px 18px">جديد</div></div>
      <div style="display:flex;gap:26px;margin-top:12px;font-weight:700;font-size:28px;color:#D5DADC"><span>الخطورة: <b style="color:#fff">${c[1]}</b></span><span>الثقة: <b class="cf" data-v="${c[2]}" style="color:var(--ok)">0%</b></span><span>التكلفة: <b style="color:var(--ol)">${c[3]}</b></span></div>
      <div style="height:12px;border-radius:6px;background:rgba(255,255,255,.12);margin-top:14px;overflow:hidden"><div class="cb" style="height:100%;width:0;background:linear-gradient(90deg,var(--o),var(--ok))"></div></div>
      <div class="dec" style="position:absolute;left:24px;top:20px;display:flex;gap:10px;opacity:0"><span class="chip ok" style="font-size:24px;padding:4px 16px">${IC('check', 24)}أكّد</span><span class="chip err" style="font-size:24px;padding:4px 16px">${IC('x', 24)}رفض</span></div></div>`).join('')}
    <div id="stat" class="glass" style="position:absolute;left:130px;top:690px;width:1660px;height:128px;padding:20px 36px;direction:rtl;opacity:0"><div style="display:flex;justify-content:space-between;font-weight:800;font-size:34px"><span id="stt">جاري تحضير الصور…</span><span id="stp" style="color:var(--ol);direction:ltr">0%</span></div><div style="height:14px;border-radius:7px;background:rgba(255,255,255,.12);margin-top:18px;overflow:hidden"><div id="stb" style="height:100%;width:0;background:linear-gradient(90deg,var(--o),var(--ol))"></div></div></div>
    <div id="human" class="chip o" style="position:absolute;left:0;right:0;margin:0 auto;width:max-content;top:985px;opacity:0;display:none"></div>`;
  },
  update(root, t) {
    copyAnim(root, t, .4, []);
    const st = $(root, '#stat'); const sp = P(t, 3.2, 3.8); st.style.opacity = P(t, 1.6, .5) * (1 - P(t, 11.0, .5));
    $(root, '#stb').style.width = (EO(sp) * 100) + '%'; $(root, '#stp').textContent = Math.round(EO(sp) * 100) + '%';
    $(root, '#stt').textContent = t < 3.2 ? 'جاري تحضير الصور…' : t < 7.0 ? 'كيقارن 24 زاوية بين الخروج والرجوع…' : 'تم التحليل · 2 أضرار جديدة · ضرر قديم واحد';
    ap($(root, '#pB'), t, .6, .8, { x: 80, y: 0 }); ap($(root, '#pA'), t, 1.1, .8, { x: -80, y: 0 });
    const bp = P(t, 3.2, 3.6); const beam = $(root, '#beam'); beam.style.left = (-140 + bp * 930) + 'px'; beam.style.opacity = bp > 0 && bp < 1 ? 1 : 0;
    $(root, '#arrow').style.opacity = P(t, 2.4, .5) * (1 - P(t, 7, .5)); $(root, '#arrow').style.transform = `rotate(${t * 40}deg)`;
    const a = $(root, '#bxA'), b = $(root, '#bxB'); const pa = P(t, 6.4, .45), pb = P(t, 8.0, .45);
    a.style.opacity = pa; a.style.transform = `scale(${1 + (1 - EB(pa)) * .3})`; b.style.opacity = pb; b.style.transform = `scale(${1 + (1 - EB(pb)) * .3})`;
    const po = P(t, 10.6, .6); ['#oldA', '#oldB'].forEach((s) => { $(root, s).style.opacity = po; }); $(root, '#oldTag').style.opacity = po;
    $$(root, '.rc').forEach((c, i) => { ap(c, t, 11.6 + i * 1.1, .7, { y: 40 }); const v = Number($(c, '.cf').dataset.v); const q = EO(P(t, 12.0 + i * 1.1, 1.1)); $(c, '.cf').textContent = Math.round(v * q) + '%'; $(c, '.cb').style.width = (v * q) + '%'; const d = $(c, '.dec'); d.style.opacity = P(t, 15 + i * .4, .5); });
    // validation humaine : la première carte est confirmée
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
        <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;font-weight:800;font-size:22px;border-top:1px solid #ECEDEB"><span>كدمة · الرفرف الأمامي</span><span style="color:#CA531D">300 د.م</span></div></div>
      <div id="rb4" style="margin:12px 18px 0;border-radius:20px;background:#fff;border:1.5px solid #E4E5E3;padding:10px 16px">
        <div style="display:flex;justify-content:space-between;font-weight:700;font-size:22px;color:#6C777E"><span>الضمانة</span><span style="color:#202527;font-weight:800">5 000 د.م</span></div>
        <div style="height:14px;border-radius:7px;background:#ECEDEB;margin:10px 0;overflow:hidden;direction:ltr"><div id="cbar" style="height:100%;width:77%;background:#CA531D;border-radius:7px"></div></div>
        <div style="display:flex;justify-content:space-between;font-weight:700;font-size:22px;color:#C23A55"><span>الخصم</span><span id="ded" style="font-weight:900">0 د.م</span></div>
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-top:6px;font-weight:900;font-size:28px"><span>الباقي للكليان</span><span id="rest" style="color:#1F9D6B">5 000 د.م</span></div></div>
      <div id="rb5" style="position:absolute;left:18px;right:18px;bottom:20px;display:flex;gap:12px"><div style="flex:1;background:#202527;color:#fff;border-radius:18px;padding:16px 0;text-align:center;font-weight:800;font-size:23px">PDF · التقرير</div><div id="wa" style="flex:1;background:#25A55F;color:#fff;border-radius:18px;padding:16px 0;text-align:center;font-weight:800;font-size:23px">واتساب · صيفط</div></div></div>`;
    root.innerHTML = `${phone(232, 66, 440, 906, rep)}
    ${copy({ top: 200, kicker: 'التقرير', title: 'تقرير جاهز… <em>وصيفطو ف الواتساب</em>', chips: [{ t: 'صور قبل وبعد', icon: 'camera', cls: 'o' }, { t: 'الخصم من الضمانة بوحدو', icon: 'coin', cls: 'o' }, { t: 'PDF بلا مجهود', icon: 'file', cls: 'o' }, { t: 'بلا نقاش', icon: 'shield', cls: 'ok' }] })}`;
  },
  update(root, t) {
    phoneIn($(root, '.phone'), t); copyAnim(root, t, .8, [4.2, 5.4, 6.6, 9.0]);
    ['#rb1', '#rb2', '#rb3', '#rb4', '#rb5'].forEach((s, i) => ap($(root, s), t, 1.0 + i * .6, .6, { y: 24 }));
    const q = EO(P(t, 4.6, 2.2)); $(root, '#ded').textContent = Math.round(1150 * q).toLocaleString('fr-FR').replace(/ | /g, ' ') + ' د.م';
    $(root, '#rest').textContent = (5000 - Math.round(1150 * q)).toLocaleString('fr-FR').replace(/ | /g, ' ') + ' د.م'; $(root, '#cbar').style.width = (100 - 23 * q - 0) + '%';
    const w = $(root, '#wa'); const pu = P(t, 8.6, .3); w.style.transform = `scale(${1 + .06 * Math.sin(pu * Math.PI) + .03 * Math.sin(t * 4) * (t > 8.6 ? 1 : 0)})`;
  },
};
