import { buildContractHtml } from '../contract-pdf';
import { sampleContract } from '../sample-contract';

const sig = { paths: ['M10 60 L100 20'], width: 300, height: 120 } as never;
const make = (heavy: boolean) => {
  const base = sampleContract();
  return {
    ...base,
    statut: 'signe' as const,
    conditionsParticulieres: heavy ? 'le client s\'engage à restituer le véhicule propre avec le plein de carburant. '.repeat(14) : null,
    snapshotValues: { ...(base.snapshotValues ?? {}), carburant_depart: '62 %', km_depart: '49470', dommages_depart: Array.from({ length: heavy ? 9 : 1 }, (_, i) => `Zone ${i} — rayure (légère)`).join('\n'), equipements_depart: Array.from({ length: heavy ? 10 : 2 }, (_, i) => `Équipement ${i}`).join('\n') },
  };
};
const firstZoom = (html: string): number => Number(/<div class="fit" style="zoom:([0-9.]+);/.exec(html)?.[1] ?? '1');
const html = (heavy: boolean) => buildContractHtml(make(heavy) as never, { nom: 'Location test', ville: 'Casablanca' }, { client: sig, agency: sig } as never, undefined, { kmDepart: 49470, carburantDepart: 62 });

describe('mise en page du contrat : les signatures restent sur la page', () => {
  it('un contrat chargé (longues listes de dommages et d\'équipements) est réduit davantage qu\'un contrat léger : les signatures ne sortent plus de la feuille', () => {
    expect(firstZoom(html(true))).toBeLessThan(firstZoom(html(false)));
  });
  it('les deux zones de signature (client et agence) sont toujours présentes sur la première feuille', () => {
    const first = html(true).split('<section class="sheet')[1];
    expect(first).toContain('class="signatures"');
    expect(first.match(/class="sign-box"/g)?.length).toBe(2);
  });
});
