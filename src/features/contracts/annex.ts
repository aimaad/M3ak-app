// Annexe « État du véhicule au départ » : une page ajoutée à TOUS les contrats (modèle par défaut ou personnalisé), après le dernier feuillet.
// Elle fait partie du même document que le contrat : le PDF est un seul fichier, donc scellé avec une seule empreinte SHA-256.
// Contenu : carte des dommages, équipements présents et manquants, propreté, odeur de tabac, kilométrage, carburant, signature du client.
import { MAP_ROWS, OTHER_ZONES } from '@/features/inspections/manual-damage-zones';
import { parseDepartureTariff, TARIFF_CELLS } from '@/features/return/tariff';
import { signatureToSvg, type HandwrittenSignature } from '@/features/signatures/signature';

const ZONE_FR: Record<string, string> = {
  jante_avant_gauche: 'Jante AV G', pare_choc_avant: 'Pare-chocs AV', jante_avant_droit: 'Jante AV D',
  aile_avant_gauche: 'Aile AV G', capot: 'Capot', aile_avant_droit: 'Aile AV D',
  retroviseur_gauche: 'Rétro G', pare_brise: 'Pare-brise', retroviseur_droit: 'Rétro D',
  portiere_avant_gauche: 'Portière AV G', toit: 'Toit', portiere_avant_droit: 'Portière AV D',
  portiere_arriere_gauche: 'Portière AR G', lunette_arriere: 'Lunette AR', portiere_arriere_droit: 'Portière AR D',
  aile_arriere_gauche: 'Aile AR G', coffre: 'Coffre', aile_arriere_droit: 'Aile AR D',
  jante_arriere_gauche: 'Jante AR G', pare_choc_arriere: 'Pare-chocs AR', jante_arriere_droit: 'Jante AR D',
  calandre: 'Calandre', phare_avant: 'Phare', feu_arriere: 'Feu AR', bas_de_caisse: 'Bas de caisse', vitre: 'Vitre',
  tableau_de_bord: 'Tableau de bord', coffre_interieur: 'Coffre (int.)', interieur: 'Intérieur', autre: 'Autre',
};

export const escapeHtml = (value: string): string => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export type AnnexInput = {
  values: Record<string, string | undefined>;
  contractNumber: string;
  vehicle: string;
  clientName: string;
  clientSignature: HandwrittenSignature | null;
  clientSignedAtLabel: string | null;
};

/** Feuillet HTML de l'annexe. Tout texte est échappé ; aucune donnée absente n'est inventée (« — »). `last` : dernier feuillet du document (par défaut oui). */
export function buildDepartureAnnexSheet(input: AnnexInput & { last?: boolean }): string {
  const e = escapeHtml;
  const v = input.values;
  const damaged = new Set((v.dommages_zones_depart ?? '').split(',').map((z) => z.trim()).filter(Boolean));
  const cell = (zone: string) => {
    const on = damaged.has(zone);
    return `<td style="border:1px solid ${on ? '#C0392B' : '#D5D8D9'};background:${on ? '#FBE3E0' : '#FFFFFF'};color:${on ? '#C0392B' : '#444'};font-weight:${on ? 700 : 400};text-align:center;padding:5px 3px;font-size:10px">${e(ZONE_FR[zone] ?? zone)}</td>`;
  };
  const map = `<table style="width:100%;border-collapse:separate;border-spacing:3px;table-layout:fixed">${MAP_ROWS.map((row) => `<tr>${row.map(cell).join('')}</tr>`).join('')}</table>`;
  const others = OTHER_ZONES.filter((z) => damaged.has(z));
  const damageLines = (v.dommages_depart ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  const equipLines = (v.equipements_depart ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  const li = (items: string[], empty: string) => (items.length ? `<ul style="margin:4px 0 0;padding-inline-start:16px">${items.map((i) => `<li>${i}</li>`).join('')}</ul>` : `<div style="color:#777">${empty}</div>`);
  const equipItems = equipLines.map((l) => (/MANQUANT$/.test(l) ? `<b style="color:#C0392B">${e(l)}</b>` : e(l)));
  const dash = (value: string | undefined) => (value && value.trim() ? e(value) : '—');
  const signature = input.clientSignature ? signatureToSvg(input.clientSignature, 54) : '';
  return `<section class="sheet${input.last === false ? '' : ' last'} annex"><div class="fit" style="font-family:Helvetica,Arial,sans-serif;font-size:12px;color:#202527">
<div style="font-size:16px;font-weight:800">ANNEXE · État du véhicule au départ</div>
<div style="font-size:12px;direction:rtl;text-align:right;font-weight:700">ملحق: حالة السيارة عند الاستلام</div>
<div style="margin:4px 0 8px;color:#555">Contrat ${e(input.contractNumber)} · ${e(input.vehicle)} · ${e(input.clientName)}</div>
<div style="font-weight:700;margin:6px 0 3px">Carte des dommages (vue de dessus, avant en haut)</div>${map}
${others.length ? `<div style="margin-top:3px;color:#C0392B">Autres zones : ${e(others.map((z) => ZONE_FR[z] ?? z).join(', '))}</div>` : ''}
<div style="font-weight:700;margin:8px 0 2px">Dommages existants</div>${li(damageLines.map(e), 'Aucun dommage constaté')}
<div style="font-weight:700;margin:8px 0 2px">Équipements constatés (présents et manquants)</div>${li(equipItems, '—')}
<table style="width:100%;margin-top:8px;border-collapse:collapse"><tr>
<td style="width:50%;vertical-align:top"><b>Propreté</b> : ${dash(v.proprete_depart)}<br/><b>Odeur de tabac</b> : ${dash(v.odeur_tabac_depart)}</td>
<td style="vertical-align:top"><b>Kilométrage</b> : ${dash(v.km_depart ? `${v.km_depart} km` : undefined)}<br/><b>Carburant</b> : ${dash(v.carburant_depart)}</td></tr></table>
<div style="margin-top:14px;border-top:1px solid #C9CDCE;padding-top:8px"><b>Signature du client</b> — lu et approuvé · ${e(input.clientName)}${input.clientSignedAtLabel ? ` · ${e(input.clientSignedAtLabel)}` : ''}<div style="min-height:58px">${signature}</div></div>
</div></section>`;
}

/** Ajoute l'annexe après le dernier feuillet du contrat (le feuillet qui était « last » ne l'est plus). */
export function appendAnnex(contractHtml: string, ...annexSheets: string[]): string {
  const annexSheet = annexSheets.join('');
  const withoutLast = contractHtml.replace(/<section class="sheet last">/g, '<section class="sheet">');
  const at = withoutLast.indexOf('<script>');
  return at >= 0 ? `${withoutLast.slice(0, at)}${annexSheet}${withoutLast.slice(at)}` : withoutLast.replace('</body>', `${annexSheet}</body>`);
}

const GROUP_FR: Record<string, string> = { portiere: 'Portière ou aile', pare_chocs: 'Pare-chocs', capot: 'Capot ou coffre', jante: 'Jante', retroviseur: 'Rétroviseur', pare_brise: 'Pare-brise', siege: 'Siège et intérieur' };
const FAMILY_FR: Record<string, string> = { rayure: 'rayure', bosse: 'bosse' };
const CATEGORY_FR: Record<string, string> = { economique: 'Économique', compacte: 'Compacte', berline: 'Berline', suv: 'SUV', utilitaire: 'Utilitaire', minibus: 'Minibus', luxe: 'Luxe' };

/**
 * Annexe « Tarifs en cas de dommage » : le barème en vigueur au départ, calculé pour la catégorie de CE véhicule (barème × coefficient, arrondi à 50 MAD),
 * signé par le client avec le contrat. Le retour utilise ce barème-là, même si le propriétaire l'a modifié depuis. Vide (null) si le contrat n'en porte pas
 * (contrats d'avant cette annexe).
 */
export function buildDamageTariffSheet(input: AnnexInput): string | null {
  const tariff = parseDepartureTariff(input.values.tarif_dommages_depart);
  if (!tariff) return null;
  const e = escapeHtml;
  const price = (zone: string, family: string, severity: string) => tariff.rows.find((r) => r.zone === zone && r.family === family && r.severity === severity)?.amount;
  const fmt = (n: number | undefined) => (n == null ? '—' : `${n.toLocaleString('fr-FR')} MAD`);
  const cellStyle = 'border:1px solid #D5D8D9;padding:5px 7px;font-size:11px';
  const rows = TARIFF_CELLS.map((c) => {
    const label = `${GROUP_FR[c.zone] ?? c.zone}${FAMILY_FR[c.family] ? ` — ${FAMILY_FR[c.family]}` : ''}`;
    return `<tr><td style="${cellStyle}">${e(label)}</td>${['leger', 'modere', 'grave'].map((sev) => `<td style="${cellStyle};text-align:right">${e(fmt(price(c.zone, c.family, sev)))}</td>`).join('')}</tr>`;
  }).join('');
  const category = tariff.category ? (CATEGORY_FR[tariff.category] ?? tariff.category) : 'non renseignée';
  const coef = String(tariff.coefficient).replace('.', ',');
  const signature = input.clientSignature ? signatureToSvg(input.clientSignature, 54) : '';
  return `<section class="sheet last annex"><div class="fit" style="font-family:Helvetica,Arial,sans-serif;font-size:12px;color:#202527">
<div style="font-size:16px;font-weight:800">ANNEXE · Tarifs en cas de dommage</div>
<div style="font-size:12px;direction:rtl;text-align:right;font-weight:700">ملحق: تعريفة الأضرار</div>
<div style="margin:4px 0 8px;color:#555">Contrat ${e(input.contractNumber)} · ${e(input.vehicle)} · ${e(input.clientName)}</div>
<div>En cas de NOUVEAU dommage constaté au retour (absent de l'état des lieux de départ), la retenue sur la caution suit le barème ci-dessous : prix par dommage, selon la zone et la gravité.
Prix calculés pour ce véhicule (catégorie <b>${e(category)}</b>, coefficient <b>× ${e(coef)}</b>, arrondi à 50 MAD).</div>
<table style="width:100%;border-collapse:collapse;margin-top:8px"><tr style="background:#F3F4F4;font-weight:700"><td style="${cellStyle}">Zone</td><td style="${cellStyle};text-align:right">Légère</td><td style="${cellStyle};text-align:right">Moyenne</td><td style="${cellStyle};text-align:right">Profonde</td></tr>${rows}</table>
<div style="margin-top:8px;color:#555">Ce barème est celui en vigueur à la date du départ. Il est signé avec le contrat et ne change plus pour cette location, même si le Loueur modifie ses tarifs ensuite.${tariff.hash ? ` Empreinte du barème : ${e(tariff.hash)}.` : ''}</div>
<div style="margin-top:14px;border-top:1px solid #C9CDCE;padding-top:8px"><b>Signature du client</b> — lu et approuvé · ${e(input.clientName)}${input.clientSignedAtLabel ? ` · ${e(input.clientSignedAtLabel)}` : ''}<div style="min-height:58px">${signature}</div></div>
</div></section>`;
}
