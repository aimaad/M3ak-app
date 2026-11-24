// ---------- Ajout d'un client par l'IA (permis) ----------
SCENES.clientScan = {
  build(root) {
    const fields = [['الاسم العائلي', 'ALAMI'], ['الاسم الشخصي', 'Karim'], ['البطاقة الوطنية', 'AB123456'], ['رقم البيرمي', '20/086579'], ['تاريخ الإصدار', '12/03/2018']];
    const lic = `<div style="position:absolute;inset:0;background:linear-gradient(135deg,#F6EFD9,#E6EFE0);color:#1F3B2A;direction:ltr;font-family:Montserrat,Cairo,sans-serif">
      <div style="text-align:center;padding:16px 20px 0;font-weight:700;font-size:21px;letter-spacing:.5px">ROYAUME DU MAROC — PERMIS DE CONDUIRE (SPÉCIMEN)</div>
      <div style="text-align:center;font-family:Cairo;font-weight:700;font-size:19px">المملكة المغربية — رخصة السياقة (نموذج للاختبار)</div>
      <div style="position:absolute;left:24px;top:84px;width:150px;height:190px;border-radius:12px;background:linear-gradient(180deg,#C7D3CB,#97A89D);display:flex;align-items:flex-end;justify-content:center;overflow:hidden"><svg viewBox="0 0 100 120" width="130"><circle cx="50" cy="44" r="24" fill="#6E7F74"/><path d="M6 120c0-30 20-44 44-44s44 14 44 44z" fill="#6E7F74"/></svg></div>
      ${[['Nom', 'ALAMI', 96], ['Prénom', 'Karim', 150], ['C.N.I.', 'AB123456', 204], ['Permis N°', '20/086579', 258], ['Délivré le', '12/03/2018', 312]].map((f) => `<div class="lf" style="position:absolute;left:200px;right:26px;top:${f[2]}px;border-bottom:1.5px solid #6E8F7A"><div style="font-size:15px;color:#4C6A57">${f[0]}</div><div style="font-weight:800;font-size:28px">${f[1]}</div></div>`).join('')}
      <div style="position:absolute;left:24px;bottom:22px;display:flex;gap:8px">${['A1', 'B', 'C', 'D'].map((c) => `<span style="border:2px solid #3E6B50;border-radius:6px;padding:2px 10px;font-weight:800;font-size:20px;${c === 'B' ? 'background:#3E6B50;color:#fff' : ''}">${c}</span>`).join('')}</div>
      <div style="position:absolute;right:24px;bottom:22px;font-size:15px;color:#9A3C3C;font-weight:700">DOCUMENT FICTIF — TEST</div></div>`;
    root.innerHTML = `
    <div id="lc" style="position:absolute;left:90px;top:300px;width:800px;height:500px;border-radius:26px;overflow:hidden;box-shadow:0 40px 90px rgba(0,0,0,.55);border:3px solid #3B4349">${lic}
      <div id="beam" style="position:absolute;left:0;right:0;height:90px;top:-90px;background:linear-gradient(180deg,rgba(236,122,69,0),rgba(236,122,69,.55),rgba(236,122,69,0))"></div></div>
    <div id="ph" class="chip o" style="position:absolute;left:90px;top:820px;opacity:0">${IC('camera')}<span>الوجه + الظهر</span></div>
    ${copy({ top: 90, kicker: 'إضافة كليان', title: 'صوّر البيرمي… <em>والملف جاهز</em>', w: 1600 })}
    <div id="form" class="glass" style="position:absolute;right:120px;top:330px;width:830px;padding:14px 34px;direction:rtl">${fields.map((f, i) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;${i ? 'border-top:1px solid rgba(255,255,255,.1)' : ''}"><span style="color:var(--m);font-weight:600;font-size:30px">${f[0]}</span><span class="fv" data-v="${f[1]}" style="font-weight:800;font-size:34px;direction:ltr;display:flex;gap:14px;align-items:center"><span class="ck" style="color:var(--ok);opacity:0">${IC('check', 30)}</span><span class="tx"></span></span></div>`).join('')}</div>
    <div id="rv" class="chip ok" style="position:absolute;right:120px;top:790px;opacity:0">${IC('shield')}<span>نتا غير كتراجع وكتأكّد</span></div>`;
  },
  update(root, t) {
    copyAnim(root, t, .5, []);
    const lc = $(root, '#lc'); ap(lc, t, .4, .9, { x: -80, y: 0, s: .95 }); lc.style.transform += ` translateY(${floatY(t, 5)}px) rotate(${-1 + Math.sin(t / 4) * .4}deg)`;
    pop($(root, '#ph'), t, 1.0, .5);
    const bp = P(t, 2.0, 5.5); const beam = $(root, '#beam'); beam.style.top = (-90 + bp * 600) + 'px'; beam.style.opacity = bp > 0 && bp < 1 ? 1 : 0;
    ap($(root, '#form'), t, 1.4, .8, { x: 60, y: 0 });
    $$(root, '.fv').forEach((f, i) => { const t0 = 3.0 + i * 1.1; const txt = f.dataset.v; const n = Math.floor(clamp((t - t0) / 0.8) * txt.length); f.querySelector('.tx').textContent = txt.slice(0, n); f.querySelector('.ck').style.opacity = P(t, t0 + .85, .2); });
    pop($(root, '#rv'), t, 10.5, .6);
  },
};

// ---------- Mise en évidence de la rapidité ----------
SCENES.speed = {
  build(root) {
    const card = (icon, label, big, id) => `<div id="${id}" class="glass" style="position:absolute;top:360px;width:760px;height:430px;padding:36px;text-align:center">
      <div style="font-weight:900;font-size:50px;margin-bottom:26px">${label}</div>
      <div style="display:flex;align-items:center;justify-content:center;gap:34px;direction:rtl">
        <div class="sp1" style="width:150px;height:150px;border-radius:40px;background:rgba(236,122,69,.2);border:3px solid var(--ol);display:flex;align-items:center;justify-content:center;color:var(--ol)">${IC('camera', 84)}</div>
        <div class="sp2" style="color:var(--ol)">${IC('spark', 70)}</div>
        <div class="sp3" style="width:150px;height:150px;border-radius:40px;background:rgba(61,220,151,.18);border:3px solid var(--ok);display:flex;align-items:center;justify-content:center;color:var(--ok)">${IC(icon, 84)}</div></div>
      <div style="font-weight:800;font-size:40px;margin-top:30px;color:#D5DADC">${big}</div></div>`;
    root.innerHTML = `${copy({ top: 80, kicker: 'السرعة', title: 'تصويرة وحدة… <em>وبركا</em>', w: 1600 })}
    ${card('user', 'كليان جديد', 'الملف كامل ف ثواني', 'sa').replace('top:360px', 'top:360px;right:130px')}
    ${card('car', 'طوموبيل جديدة', 'البطاقة كاملة ف ثواني', 'sb').replace('top:360px', 'top:360px;right:960px')}`;
  },
  update(root, t) {
    copyAnim(root, t, .4, []);
    [['#sa', 1.6], ['#sb', 3.0]].forEach(([id, t0]) => {
      const c = $(root, id); ap(c, t, t0, .8, { y: 50, s: .95 });
      const k = P(t, t0 + 1.0, 1.6); const s1 = $(c, '.sp1'), s2 = $(c, '.sp2'), s3 = $(c, '.sp3');
      s1.style.transform = `scale(${1 + .08 * Math.sin(P(t, t0 + .8, .6) * Math.PI)})`; s2.style.opacity = clamp(k * 2) * (1 - P(k, .85, .15)); s2.style.transform = `translateX(${-40 * (1 - k)}px) rotate(${k * 360}deg)`;
      pop(s3, t, t0 + 2.4, .6);
    });
  },
};

// ---------- Contrat : génération automatique, signature, cachet, personnalisation ----------
SCENES.contract = {
  build(root) {
    const rows = [['السائق', 'Karim Alami · AB123456'], ['الطوموبيل', 'Dacia Logan · 8921 | ب‎ | 14'], ['الفترة', '18/11 → 21/11/2026'], ['الثمن', '1 200 MAD'], ['الضمانة', '5 000 MAD']];
    const stamp = `<svg viewBox="0 0 140 140" width="124" height="124" direction="ltr"><defs><path id="arcT" d="M19 70 A51 51 0 0 1 121 70"/><path id="arcB" d="M10 70 A60 60 0 0 0 130 70"/></defs><circle cx="70" cy="70" r="66" fill="none" stroke="#2B5EA8" stroke-width="3.6"/><circle cx="70" cy="70" r="45" fill="none" stroke="#2B5EA8" stroke-width="1.6"/><text font-family="Montserrat" font-weight="700" font-size="11.5" fill="#2B5EA8" letter-spacing="1.2"><textPath href="#arcT" startOffset="50%" text-anchor="middle">ATLAS LOCATION</textPath></text><text font-family="Montserrat" font-weight="700" font-size="10.5" fill="#2B5EA8" letter-spacing="1.6"><textPath href="#arcB" startOffset="50%" text-anchor="middle">CASABLANCA · MAROC</textPath></text><text x="70" y="62" text-anchor="middle" font-family="Montserrat" font-weight="700" font-size="9" fill="#2B5EA8" direction="ltr" style="unicode-bidi:bidi-override">ICE</text><text x="70" y="76" text-anchor="middle" font-family="Montserrat" font-weight="700" font-size="8.6" fill="#2B5EA8" direction="ltr" style="unicode-bidi:bidi-override">001234560000078</text><text x="70" y="90" text-anchor="middle" font-family="Montserrat" font-weight="700" font-size="8.6" fill="#2B5EA8" direction="ltr" style="unicode-bidi:bidi-override">0522 11 12 22</text></svg>`;
    const sig = (id, col, w = 210, h = 80) => `<svg viewBox="0 0 240 90" width="${w}" height="${h}"><path id="${id}" d="M10 66 C30 8 52 96 74 38 S112 26 124 58 C134 86 164 18 196 48 L230 40" fill="none" stroke="${col}" stroke-width="4.5" stroke-linecap="round"/></svg>`;
    const paper = `<div id="pp" style="position:absolute;left:100px;top:96px;width:690px;height:790px;background:#fff;border-radius:14px;box-shadow:0 40px 90px rgba(0,0,0,.55);color:#202527;direction:rtl;padding:26px 34px">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #CA531D;padding-bottom:12px"><div style="font-weight:900;font-size:34px">عقد الكراء</div><div style="font-family:Montserrat;font-weight:700;font-size:20px;color:#6C777E;direction:ltr">ATLAS LOCATION · N° 2026-00031</div></div>
      ${rows.map((r) => `<div class="cr" style="display:flex;justify-content:space-between;padding:13px 0;border-bottom:1px solid #E6E8E6;font-size:27px"><span style="color:#6C777E;font-weight:700">${r[0]}</span><span class="cv" data-v="${r[1]}" style="font-weight:800;direction:ltr"></span></div>`).join('')}
      <div style="display:flex;gap:22px;margin-top:26px">
        <div style="flex:1;border:2px dashed #B9C0C4;border-radius:16px;height:230px;position:relative;padding:10px"><div style="font-weight:800;font-size:22px;color:#6C777E">إمضاء الوكالة + الطابع</div><div id="stp" style="position:absolute;left:12px;top:62px;opacity:0">${stamp}</div><div id="sgA" style="position:absolute;left:142px;top:92px;opacity:0;transform:scale(.8)">${sig('pA', '#1F3F7A', 140, 54)}</div><div id="preset" style="position:absolute;right:10px;bottom:8px;background:#E1F7EC;color:#1F9D6B;border-radius:999px;padding:2px 14px;font-weight:800;font-size:19px;opacity:0">مسجَّل قبل ✓</div></div>
        <div style="flex:1;border:2px dashed #B9C0C4;border-radius:16px;height:230px;position:relative;padding:10px"><div style="font-weight:800;font-size:22px;color:#6C777E">إمضاء الكليان</div><div id="sgB" style="position:absolute;left:28px;top:88px">${sig('pB', '#202527')}</div><div id="signed" style="position:absolute;right:10px;bottom:8px;background:#E1F7EC;color:#1F9D6B;border-radius:999px;padding:2px 14px;font-weight:800;font-size:19px;opacity:0">تمّ التوقيع ✓</div></div></div></div>`;
    const toggles = ['المعلومات القانونية (Patente · RC · IF · CNSS)', 'السائق الثاني', 'الكيلومتراج ومستوى الوقود', 'الفرانشيز', 'الشروط العامة ف الظهر'];
    root.innerHTML = `${paper}
    ${copy({ top: 90, kicker: 'العقد', title: 'العقد… <em>كيتصاوب بوحدو</em>', chips: [{ t: 'كلشي كيتعمّر بوحدو', icon: 'file', cls: 'o' }, { t: 'الكليان كيوقّع ف التيليفون', icon: 'check', cls: 'ok' }, { t: 'الإمضاء والطابع مسجّلين قبل', icon: 'shield', cls: 'ok' }] })}
    <div id="cust" class="glass" style="position:absolute;right:120px;top:500px;width:900px;padding:18px 30px;direction:rtl"><div style="font-weight:900;font-size:36px;line-height:1.3;color:var(--ol);margin-bottom:6px">عقدك… كيف بغيتي ${IC('wrench', 32)}</div>${toggles.map((x) => `<div class="tg" style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;line-height:1.3;font-weight:700;font-size:28px;border-top:1px solid rgba(255,255,255,.08)"><span>${x}</span><span class="sw" style="width:70px;height:38px;border-radius:19px;background:rgba(255,255,255,.18);position:relative;flex:none;direction:ltr"><i style="position:absolute;top:4px;left:4px;width:30px;height:30px;border-radius:50%;background:#fff;display:block"></i></span></div>`).join('')}</div>`;
    root._lens = {};
  },
  update(root, t) {
    copyAnim(root, t, .4, [3.2, 8.4, 11.2]);
    const cf = 1 - P(t, 12.2, .4); $$(root, '[data-c]').forEach((c) => { c.style.opacity = (parseFloat(c.style.opacity) || 0) * cf; });
    ap($(root, '#pp'), t, .3, .9, { x: -80, y: 0, s: .96 }); $(root, '#pp').style.transform += ` translateY(${floatY(t, 5)}px)`;
    $$(root, '.cv').forEach((c, i) => { const t0 = 1.2 + i * .8; const txt = c.dataset.v; c.textContent = txt.slice(0, Math.floor(clamp((t - t0) / .7) * txt.length)); });
    // cachet + signature de l'agence : déjà enregistrés
    const st = $(root, '#stp'); const sp = P(t, 6.4, .5); st.style.opacity = sp; st.style.transform = `scale(${1.5 - .5 * EO(sp)}) rotate(${-8 * (1 - sp) - 4}deg)`;
    const draw = (id, p0, d) => { const path = $(root, id); const L = path.getTotalLength(); path.style.strokeDasharray = L; path.style.strokeDashoffset = L * (1 - EO(P(t, p0, d))); };
    $(root, '#sgA').style.opacity = P(t, 7.0, .2); draw('#pA', 7.0, 1.2); $(root, '#preset').style.opacity = P(t, 8.4, .4);
    draw('#pB', 8.8, 1.6); $(root, '#signed').style.opacity = P(t, 10.6, .4);
    ap($(root, '#cust'), t, 12.6, .8, { y: 40 });
    $$(root, '.tg').forEach((g, i) => { const k = EO(P(t, 14.2 + i * .9, .35)); const sw = $(g, '.sw'); sw.style.background = k > .5 ? 'var(--ok)' : 'rgba(255,255,255,.18)'; $(sw, 'i').style.left = (4 + 32 * k) + 'px'; });
  },
};
