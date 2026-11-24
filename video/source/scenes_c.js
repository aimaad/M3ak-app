// ---------- Constructeur de discussion (chat BIBIP) ----------
const CHAT_HEAD = `<div style="position:absolute;left:0;right:0;top:0;height:104px;background:#202527;color:#fff;direction:rtl;display:flex;align-items:center;gap:14px;padding:30px 22px 0"><div style="direction:ltr;flex:none">${LOGO(46)}</div><div style="flex:1"><div style="font-weight:900;font-size:28px;line-height:1.1">BIBIP</div><div style="font-weight:600;font-size:19px;color:#B4BABC">مساعد الوكالة</div></div><div style="width:14px;height:14px;border-radius:50%;background:var(--ok);flex:none"></div></div>`;
const CHAT_INPUT = `<div style="position:absolute;left:14px;right:14px;bottom:16px;height:64px;border-radius:32px;background:#fff;border:1.5px solid #DADCDA;direction:rtl;display:flex;align-items:center;justify-content:space-between;padding:0 12px 0 22px;color:#8E999F;font-weight:600;font-size:23px"><span>سول BIBIP…</span><span style="width:44px;height:44px;border-radius:50%;background:var(--o);display:flex;align-items:center;justify-content:center;color:#fff">${IC('send', 22)}</span></div>`;
const bubbleU = (text) => `<div class="m u" style="display:flex;justify-content:flex-start;margin:12px 0"><div style="position:relative;max-width:78%;background:#202527;color:#fff;border-radius:24px 24px 24px 6px;padding:14px 20px;font-weight:700;font-size:24px;line-height:1.5"><span style="visibility:hidden">${text}</span><span class="ty" style="position:absolute;inset:14px 20px"></span></div></div>`;
const bubbleB = (inner) => `<div class="m b" style="position:relative;margin:12px 0"><div class="dots" style="position:absolute;right:0;top:0;background:#fff;border:1.5px solid #E1E3E1;border-radius:22px;padding:14px 20px;display:flex;gap:7px;opacity:0"><i></i><i></i><i></i></div><div class="bd" style="max-width:88%;background:#fff;border:1.5px solid #E1E3E1;border-radius:24px 24px 6px 24px;padding:16px 20px;color:#202527;font-weight:600;font-size:23px;line-height:1.55;opacity:0">${inner}</div></div>`;
const srcChip = (t) => `<span style="display:inline-flex;align-items:center;gap:8px;background:#FBE9E0;border:1.5px solid #EC7A45;color:#9A3C12;border-radius:999px;padding:3px 14px;font-weight:700;font-size:19px;margin:8px 0 0 8px">${IC('file', 18)}${t}</span>`;
const imgBubble = (inner, h) => `<div class="m u im" style="display:flex;justify-content:flex-start;margin:12px 0"><div class="bd" style="width:300px;height:${h}px;border-radius:22px 22px 22px 6px;overflow:hidden;border:3px solid #202527;background:#222;opacity:0">${inner}</div></div>`;
const plateHTML = (s = 22) => `<span class="plate" style="font-size:${s}px;border-width:2px"><b>8921</b><b>ب</b><b>14</b></span>`;

function chatBuild(msgs) {
  return `<div style="position:absolute;inset:0;background:#F2F3F1;direction:rtl">${CHAT_HEAD}
    <div id="mview" style="position:absolute;left:0;right:0;top:112px;height:668px;overflow:hidden"><div id="mlist" style="padding:6px 16px 30px">${msgs.map((m) => m.html).join('')}</div></div>${CHAT_INPUT}</div>`;
}
function chatUpdate(root, t, msgs) {
  const els = $$(root, '#mlist > .m');
  if (!root._chat) { root._chat = els.map((e) => e.offsetTop + e.offsetHeight); }
  const bottoms = root._chat; const V = 668;
  let cur = -1; msgs.forEach((m, i) => { const sa = m.role === 'b' ? m.at - 1.5 : m.at; if (t >= sa) cur = i; });
  const offOf = (i) => (i < 0 ? 0 : Math.min(0, V - bottoms[i] - 18));
  const sa = cur >= 0 ? (msgs[cur].role === 'b' ? msgs[cur].at - 1.5 : msgs[cur].at) : 0;
  const off = lerp(offOf(cur - 1), offOf(cur), EO(P(t, sa, 0.7)));
  $(root, '#mlist').style.transform = `translateY(${off}px)`;
  msgs.forEach((m, i) => {
    const el = els[i]; if (m.role === 'u' && !m.img) {
      const p = ap(el, t, m.at - 0.05, .35, { y: 16 }); const txt = m.text; const n = Math.floor(clamp((t - m.at) / (m.type || 1.6)) * txt.length); el.querySelector('.ty').textContent = txt.slice(0, n);
    } else if (m.role === 'u') { const bd = $(el, '.bd'); ap(bd, t, m.at, .5, { y: 20, s: .92 }); } else {
      const dots = $(el, '.dots'), bd = $(el, '.bd'); const inT = t >= m.at - 1.5 && t < m.at; dots.style.opacity = inT ? P(t, m.at - 1.5, .2) : 0; dots.querySelectorAll('i').forEach((d, k) => { d.style.cssText = `display:block;width:9px;height:9px;border-radius:50%;background:#8E999F;transform:translateY(${Math.sin(t * 8 + k * 1.1) * 4}px)`; });
      const p = ap(bd, t, m.at, .5, { y: 16 }); if (m.after) m.after(el, t, m.at);
    }
  });
}
const CHAT_CHIPS = (list) => list.map((c) => `<span style="display:inline-flex;align-items:center;gap:8px;background:#202527;color:#fff;border-radius:999px;padding:5px 18px;font-weight:700;font-size:20px;margin:10px 8px 0 0">${c}</span>`).join('');

// ---------- 10. Chat : questions en darija ----------
SCENES.chat = {
  build(root) {
    const U1 = 'شكون كرا هاد الطوموبيل ملي وقع هاد الضرر؟';
    const msgs = [
      { role: 'u', at: 2.4, type: 2.4, text: U1, html: bubbleU(U1) },
      { role: 'b', at: 8.2, html: bubbleB(`<div style="font-weight:800;margin-bottom:6px">Dacia Logan ${plateHTML(20)}</div>كراها <b>كريم ع.</b> من 12 حتى 16 نونبر.<br>الضرر ظهر ف <b>فحص الرجوع</b> وما كانش ف فحص الخروج.<div>${srcChip('كراء RES-2026-00031')}${srcChip('فحص الرجوع 16/11')}</div>`) },
      { role: 'u', at: 11.6, type: 1.7, text: 'شكون خاصو يرجع غدا؟', html: bubbleU('شكون خاصو يرجع غدا؟') },
      { role: 'b', at: 15.0, html: bubbleB(`غدا غادي يرجعو <b>3 طوموبيلات</b>:<br>• Logan — كريم ع.<br>• Clio — سناء ب.<br>• Sandero — ياسين م.<div>${srcChip('3 كراءات')}</div>`) },
    ];
    root._msgs = msgs;
    root.innerHTML = `${phone(232, 66, 440, 906, chatBuild(msgs))}
    ${copy({ top: 190, kicker: 'شات BIBIP', title: 'سول… <em>وهو يجاوبك</em>', lead: 'بالدارجة، بحال ما كتهضر مع الموظف ديالك.', chips: [{ t: 'دارجة', icon: 'chat', cls: 'o' }, { t: 'عربية', icon: 'chat', cls: 'o' }, { t: 'Français', icon: 'chat', cls: 'o' }, { t: 'من معلومات وكالتك', icon: 'shield', cls: 'ok' }, { t: 'مع المصدر', icon: 'file', cls: 'ok' }] })}`;
  },
  update(root, t) { phoneIn($(root, '.phone'), t); copyAnim(root, t, .8, [2.4, 3.2, 4.0, 9.0, 10.2]); chatUpdate(root, t, root._msgs); },
};

// ---------- 11. Chat : créer une voiture ----------
SCENES.chatCreate = {
  build(root) {
    const cg = `<img src="../assets/carte-grise-specimen.png" style="width:100%;height:100%;object-fit:cover">`;
    const carPhoto = `<div style="width:100%;height:100%;background:linear-gradient(180deg,#9CC4E4,#DCEBF5 55%,#B5BDC2 56%,#8E979C)"><div style="padding:34px 12px 0;height:100%">${carSVG({ id: 'cp' })}</div></div>`;
    const msgs = [
      { role: 'u', at: 1.0, type: 1.3, text: 'بغيت نزيد طوموبيل', html: bubbleU('بغيت نزيد طوموبيل') },
      { role: 'b', at: 4.2, html: bubbleB(`مرحبا! غادي نزيدوها ف 3 خطوات.<br><b>الخطوة 1:</b> صيفط ليا تصويرة ديال الكارط گريز.<div>${CHAT_CHIPS([IC('camera', 20) + ' صوّر', IC('file', 20) + ' المعرض'])}</div>`) },
      { role: 'u', img: true, at: 6.4, html: imgBubble(cg, 190) },
      { role: 'b', at: 9.6, html: bubbleB(`<div style="color:#1F9D6B;font-weight:800;margin-bottom:4px">${IC('check', 22)} قريت الكارط گريز</div><div style="background:#F6F6F4;border-radius:14px;padding:8px 12px;font-size:21px;line-height:1.6">Dacia <b>LOGAN</b> · ديزل · 2021<br>${plateHTML(18)} · 5 بلايص · 6 CV<br><span style="direction:ltr;display:inline-block">UU1LSDAAH54321876</span></div>واش المعلومات صحيحة؟${CHAT_CHIPS(['إيه، كمّل'])}`) },
      { role: 'u', at: 12.3, type: .8, text: 'إيه، كمّل', html: bubbleU('إيه، كمّل') },
      { role: 'b', at: 14.2, html: bubbleB(`زوين! <b>الخطوة 2:</b> صيفط ليا تصويرة ديال الطوموبيل.`) },
      { role: 'u', img: true, at: 15.4, html: imgBubble(carPhoto, 170) },
      { role: 'b', at: 17.6, html: bubbleB(`<b>الخطوة 3:</b> شحال الثمن اليومي؟`) },
      { role: 'u', at: 18.4, type: .8, text: '400 درهم', html: bubbleU('400 درهم') },
      { role: 'b', at: 20.0, html: bubbleB(`<div style="color:#1F9D6B;font-weight:900;font-size:25px">${IC('check', 24)} تزادت الطوموبيل ف الأسطول!</div><div style="margin-top:8px;border:2px solid #EC7A45;border-radius:16px;padding:10px 12px;background:#FFF7F2"><div style="font-weight:900">Dacia Logan ${plateHTML(17)}</div><div style="display:flex;justify-content:space-between;font-size:20px;margin-top:4px"><span style="color:#1F9D6B;font-weight:800">● متاحة</span><b>400 د.م / نهار</b></div></div>`) },
    ];
    root._msgs = msgs;
    root.innerHTML = `${phone(232, 66, 440, 906, chatBuild(msgs))}
    ${copy({ top: 170, kicker: 'جديد ✦', title: 'زيد طوموبيل… <em>بالدردشة</em>', lead: 'كتهضر، وهو كيمشي معاك خطوة بخطوة.', chips: [{ t: '1 · الكارط گريز', icon: 'file', cls: 'o' }, { t: '2 · تصويرة الطوموبيل', icon: 'camera', cls: 'o' }, { t: '3 · الثمن', icon: 'coin', cls: 'o' }, { t: 'بلا استمارات · بلا تعقيد', icon: 'check', cls: 'ok' }] })}`;
  },
  update(root, t) { phoneIn($(root, '.phone'), t); copyAnim(root, t, .6, [5.0, 12.6, 17.0, 20.4]); chatUpdate(root, t, root._msgs); },
};

// ---------- 12. Alertes intelligentes ----------
SCENES.alerts = {
  build(root) {
    root.innerHTML = `${phone(232, 66, 440, 906, imgScreen(shot('dues')))}
    ${copy({ top: 100, kicker: 'تنبيهات ذكية', title: 'كيفكّر معاك… <em>قبل الوقت</em>', chips: [{ t: 'الفيدانج', icon: 'wrench' }, { t: 'الفرامل', icon: 'wrench' }, { t: 'البنوات', icon: 'wrench' }, { t: 'التأمين', icon: 'shield' }, { t: 'الفيزيت تيكنيك', icon: 'clip' }, { t: 'الفينيط', icon: 'file' }] })}
    <div id="n1" class="glass" style="position:absolute;right:120px;top:640px;width:900px;padding:20px 28px;display:flex;gap:22px;align-items:center;background:rgba(236,122,69,.12);border-color:rgba(236,122,69,.6)"><span style="color:var(--ol);flex:none">${IC('bell', 54)}</span><div><div style="font-weight:900;font-size:34px">الفيدانج · Dacia Logan</div><div style="font-weight:600;font-size:28px;color:#D5DADC">خاصك دير الفيدانج قبل 12 دجنبر</div></div></div>
    <div id="n2" class="glass" style="position:absolute;right:120px;top:790px;width:900px;padding:20px 28px;display:flex;gap:22px;align-items:center;background:rgba(240,101,127,.14);border-color:rgba(240,101,127,.7)"><span style="color:var(--err);flex:none">${IC('alert', 54)}</span><div><div style="font-weight:900;font-size:34px;color:#FFD3DB">خاص تسوّي الوضعية</div><div style="font-weight:600;font-size:28px;color:#F4C9D1">التأمين ديال Renault Clio سالا · تنبيه أحمر</div></div></div>`;
  },
  update(root, t) {
    phoneIn($(root, '.phone'), t); copyAnim(root, t, .5, [2.4, 3.2, 4.0, 4.8, 5.6, 6.4]);
    ap($(root, '#n1'), t, 7.6, .7, { x: 100, y: 0 }); const n2 = $(root, '#n2'); ap(n2, t, 10.2, .7, { x: 100, y: 0 }); if (t > 10.9) n2.style.boxShadow = `0 0 ${18 + 14 * Math.sin(t * 5)}px rgba(240,101,127,.55)`;
  },
};

// ---------- 13. Sécurité, rôles, traçabilité ----------
SCENES.security = {
  build(root) {
    const cards = [['shield', 'كل وكالة… <em>معلومات ديالها</em>', 'ما كيشوف حد معلومات وكالة أخرى'], ['users', 'صلاحيات واضحة', 'المالك · المسؤول · الموظف'], ['clip', 'سجل ديال كل عملية', 'شكون دار شنو، ومتى'], ['wifioff', 'خدّام بلا أنترنيت', 'الفحص كيتصيفط ملي كيرجع الخط']];
    root.innerHTML = `${copy({ top: 70, kicker: 'الأمان والثقة', title: 'معلومات الكليان… <em>ف أمان</em>' })}
    ${cards.map((c, i) => `<div class="sc glass" style="position:absolute;right:${i % 2 ? 130 + 880 : 130}px;top:${i < 2 ? 380 : 640}px;width:840px;height:220px;padding:28px 34px;display:flex;gap:30px;align-items:center"><div style="width:110px;height:110px;border-radius:30px;background:rgba(202,83,29,.22);display:flex;align-items:center;justify-content:center;color:var(--ol);flex:none">${IC(c[0], 62)}</div><div><div style="font-weight:900;font-size:44px;line-height:1.2">${c[1]}</div><div style="font-weight:600;font-size:30px;color:#D5DADC;margin-top:8px">${c[2]}</div></div></div>`).join('')}`;
  },
  update(root, t) { copyAnim(root, t, .4, []); $$(root, '.sc').forEach((c, i) => { ap(c, t, 1.4 + i * 1.6, .8, { y: 50, s: .95 }); }); },
};

// ---------- 14. Appel à l'action ----------
SCENES.cta = {
  mark: false,
  build(root) {
    root.innerHTML = `<div id="cl" style="position:absolute;left:0;right:0;top:120px;display:flex;justify-content:center;align-items:center;gap:36px;direction:ltr">${LOGO(250)}<span style="font-family:Montserrat;font-weight:600;font-size:190px;letter-spacing:-5px;line-height:1">bibip</span></div>
    <div id="ch" style="position:absolute;left:0;right:0;top:440px;text-align:center;font-weight:900;font-size:92px;line-height:1.2">جرّب BIBIP… <span style="color:var(--ol)">وشوف الفرق</span></div>
    <div id="cs" style="position:absolute;left:0;right:0;top:590px;text-align:center;font-weight:700;font-size:44px;color:#D5DADC">ف أول نهار غادي تحس بالفرق</div>
    <div id="cb" style="position:absolute;left:0;right:0;top:690px;display:flex;justify-content:center"><div style="background:var(--o);color:#fff;border-radius:999px;padding:22px 90px;font-weight:900;font-size:56px;box-shadow:0 20px 60px rgba(202,83,29,.55)">ابدا دابا</div></div>
    <div id="cc" style="position:absolute;left:0;right:0;top:850px;display:flex;justify-content:center;gap:18px;direction:rtl">${['الأسطول', 'الكراءات', 'الفحص بالذكاء الاصطناعي', 'شات BIBIP'].map((x) => `<div class="chip" style="font-size:30px">${x}</div>`).join('')}</div>`;
  },
  update(root, t) {
    const cl = $(root, '#cl'); cl.style.opacity = P(t, .2, .3); cl.style.transform = `scale(${.9 + .1 * EO(P(t, .2, 1))})`; drawLogo(cl, P(t, .2, 1.3), t);
    ap($(root, '#ch'), t, 2.2, .8, { y: 40 }); ap($(root, '#cs'), t, 5.8, .7, { y: 24 });
    const cb = $(root, '#cb'); const p = ap(cb, t, 7.4, .7, { y: 30, s: .9 }); cb.firstChild.style.transform = `scale(${1 + .04 * Math.sin(t * 4)})`;
    $$(root, '#cc .chip').forEach((c, i) => pop(c, t, 9.0 + i * .4, .5));
    const out = P(t, 13.6, 1.3); root.style.filter = ''; $(root, '#cl').style.opacity = P(t, .2, .3) * (1 - out * .0);
  },
};
