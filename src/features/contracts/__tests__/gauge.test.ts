import { carSvg, damagedMarks, fuelPercent, gaugeSvg } from '../template-render';

describe('jauge de carburant du contrat', () => {
  it('BUG corrigé : aucune couleur n\'est restée « {Palette.xxx} » (sans $), sinon l\'aiguille et le trait de la jauge ne s\'affichent pas', () => {
    for (const percent of [0, 25, 50, 100, null]) {
      const svg = gaugeSvg(percent);
      expect(svg).not.toMatch(/\{Palette\./);
      expect(svg).not.toMatch(/\{Brand\./);
      for (const color of svg.match(/(?:stroke|fill)="([^"]+)"/g) ?? []) expect(color).toMatch(/(?:stroke|fill)="(none|#[0-9A-Fa-f]{3,8}|rgba?\([^"]+\))"/);
    }
  });
  it('l\'aiguille est dessinée au niveau relevé, avec le pourcentage', () => {
    const half = gaugeSvg(50);
    expect(half).toContain('50 %');
    expect(half).toMatch(/<line x1="80" y1="70" x2="80\.0" y2="12\.0" stroke="#[0-9A-Fa-f]{6}" stroke-width="3"/);
    const full = gaugeSvg(100);
    expect(full).toMatch(/x2="138\.0" y2="70\.0"/);
    expect(gaugeSvg(0)).toMatch(/x2="22\.0" y2="70\.0"/);
  });
  it('niveau inconnu : jauge vide à cocher à la main (pas d\'aiguille)', () => {
    expect(gaugeSvg(null)).not.toContain('stroke-width="3"');
  });
  it('lit « 62 % », « 62,5 », valeurs hors bornes ramenées entre 0 et 100, texte sans nombre : inconnu', () => {
    expect(fuelPercent('62 %')).toBe(62);
    expect(fuelPercent('62,5')).toBe(62.5);
    expect(fuelPercent('250')).toBe(100);
    expect(fuelPercent('plein')).toBeNull();
    expect(fuelPercent(null)).toBeNull();
  });
});

describe('schéma de la voiture : dommages dessinés', () => {
  it('un rond rouge par zone abîmée, rien si aucune', () => {
    expect(carSvg([])).not.toContain('<circle');
    const svg = carSvg(damagedMarks('portiere_avant_gauche, capot,capot,jante_arriere_droit'));
    expect(svg.match(/<circle/g)).toHaveLength(3);
    expect(svg).not.toMatch(/\{Palette\./);
  });
  it('ignore les zones sans place sur le dessin (intérieur, autre, inconnues) et le texte vide', () => {
    expect(damagedMarks('interieur,autre,xyz')).toEqual([]);
    expect(damagedMarks(undefined)).toEqual([]);
    expect(damagedMarks('coffre,interieur')).toEqual(['coffre']);
  });
});
