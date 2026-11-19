// Voiture stylisée (vue de côté, face à droite) en SVG : sert aux scènes d'inspection.
// `opts.scratch` / `opts.dent` : emplacements des dommages dessinés (coordonnées du viewBox 800x320).
window.carSVG = function carSVG(opts = {}) {
  const id = opts.id || 'c' + Math.floor(Math.random() * 1e6);
  const body = opts.body || '#DDE3E8';
  const dmg = (opts.damages || []).map((d) => {
    if (d.type === 'scratch') return `<path d="${d.path}" stroke="#7A2230" stroke-width="5" stroke-linecap="round" fill="none" opacity=".95"/><path d="${d.path}" stroke="#F7C6CF" stroke-width="1.6" stroke-linecap="round" fill="none" transform="translate(1.5,-1.5)" opacity=".8"/>`;
    if (d.type === 'dent') return `<ellipse cx="${d.cx}" cy="${d.cy}" rx="${d.rx}" ry="${d.ry}" fill="url(#dent${id})" opacity=".9"/>`;
    return '';
  }).join('');
  return `
<svg viewBox="0 0 800 320" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%;display:block">
  <defs>
    <linearGradient id="b${id}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFFFFF"/><stop offset=".45" stop-color="${body}"/><stop offset="1" stop-color="#AEB8BF"/>
    </linearGradient>
    <linearGradient id="g${id}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#9FC3D8"/><stop offset="1" stop-color="#3D5A6B"/>
    </linearGradient>
    <radialGradient id="dent${id}" cx=".4" cy=".35" r=".8">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity=".9"/><stop offset=".5" stop-color="#8E99A1" stop-opacity=".8"/><stop offset="1" stop-color="#5E6A72" stop-opacity=".95"/>
    </radialGradient>
    <radialGradient id="r${id}" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#E8ECEF"/><stop offset=".55" stop-color="#B9C2C8"/><stop offset="1" stop-color="#6C777E"/>
    </radialGradient>
    <filter id="sh${id}" x="-10%" y="-10%" width="120%" height="140%"><feDropShadow dx="0" dy="14" stdDeviation="10" flood-color="#000" flood-opacity=".35"/></filter>
  </defs>
  <ellipse cx="400" cy="296" rx="330" ry="14" fill="#000" opacity=".28"/>
  <g filter="url(#sh${id})">
    <path d="M70 236 C70 212 88 198 126 192 L210 124 C232 102 272 90 316 90 L476 90 C522 90 556 108 590 142 L672 162 C712 170 732 190 732 222 L732 252 L70 252 Z" fill="url(#b${id})" stroke="#8D989F" stroke-width="2.5"/>
    <path d="M226 130 C244 114 272 104 306 104 L366 104 L366 156 L200 156 Z" fill="url(#g${id})" stroke="#6D7D88" stroke-width="2"/>
    <path d="M378 104 L470 104 C500 104 530 118 556 144 L556 156 L378 156 Z" fill="url(#g${id})" stroke="#6D7D88" stroke-width="2"/>
    <line x1="372" y1="98" x2="372" y2="248" stroke="#9AA5AC" stroke-width="2.2"/>
    <line x1="562" y1="150" x2="566" y2="246" stroke="#9AA5AC" stroke-width="2.2"/>
    <line x1="204" y1="160" x2="208" y2="244" stroke="#9AA5AC" stroke-width="2.2"/>
    <rect x="326" y="176" width="36" height="7" rx="3.5" fill="#8D989F"/>
    <rect x="516" y="176" width="36" height="7" rx="3.5" fill="#8D989F"/>
    <path d="M706 188 L732 196 L732 212 L700 210 Z" fill="#FFE9A8" stroke="#C9A64A" stroke-width="1.5"/>
    <path d="M72 204 L90 200 L90 222 L70 224 Z" fill="#E0505F" stroke="#9A2C38" stroke-width="1.5"/>
    <rect x="72" y="244" width="660" height="10" fill="#4A545A" opacity=".55"/>
    ${dmg}
  </g>
  <g>
    <circle cx="210" cy="254" r="54" fill="#1B1F21"/><circle cx="210" cy="254" r="34" fill="url(#r${id})"/><circle cx="210" cy="254" r="9" fill="#5B666D"/>
    <g stroke="#8C979E" stroke-width="5" stroke-linecap="round"><line x1="210" y1="226" x2="210" y2="238"/><line x1="210" y1="270" x2="210" y2="282"/><line x1="182" y1="254" x2="194" y2="254"/><line x1="226" y1="254" x2="238" y2="254"/></g>
    <circle cx="590" cy="254" r="54" fill="#1B1F21"/><circle cx="590" cy="254" r="34" fill="url(#r${id})"/><circle cx="590" cy="254" r="9" fill="#5B666D"/>
    <g stroke="#8C979E" stroke-width="5" stroke-linecap="round"><line x1="590" y1="226" x2="590" y2="238"/><line x1="590" y1="270" x2="590" y2="282"/><line x1="562" y1="254" x2="574" y2="254"/><line x1="606" y1="254" x2="618" y2="254"/></g>
  </g>
</svg>`;
};
