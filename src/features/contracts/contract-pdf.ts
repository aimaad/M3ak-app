import * as Print from 'expo-print';

import type { StampConfig } from '@/features/agency/stamp';
import type { HandwrittenSignature } from '@/features/signatures/signature';
import { displayCase, displayName } from '@/features/vehicles/detail/names';
import { isolatePlate } from '@/features/vehicles/plate-bidi';

import { appendAnnex, buildDamageTariffSheet, buildDepartureAnnexSheet } from './annex';
import { defaultContractTemplate } from './default-template';
import { sampleContract } from './sample-contract';
import { ensureSignatures, parseTemplate, PLACEHOLDERS, type ContractTemplate, type TemplateContext, type TemplateValues } from './template';
import { PRINT_SIZE, renderTemplateHtml } from './template-render';
import type { Contract } from './types';

/** Les documents partagés avec le client restent à l'heure du Maroc, quel que soit le fuseau du téléphone qui les fabrique. */
function formatDateTime(iso: string): string {
  return `${new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' })} (heure du Maroc)`;
}

/**
 * Champs strictement nécessaires pour générer un contrat lisible. Si l'un
 * d'eux manque, on refuse de générer un document présenté comme définitif
 * (voir buildContractHtml -> assertContractIsComplete).
 */
export function assertContractIsComplete(contract: Contract, agencyName: string): string[] {
  const missing: string[] = [];
  if (!agencyName.trim()) missing.push('nom de l’agence');
  if (!contract.customerNom.trim()) missing.push('nom du client');
  if (!contract.vehicleImmatriculation.trim()) missing.push('immatriculation du véhicule');
  if (!contract.dateDebutPrevue) missing.push('date de départ');
  if (!contract.dateFinPrevue) missing.push('date de retour');
  if (contract.prixTotal == null) missing.push('prix total');
  return missing;
}

export type ContractAgencyInfo = {
  nom: string;
  raisonSociale?: string | null;
  adresse?: string | null;
  ville?: string | null;
  telephone?: string | null;
  email?: string | null;
};

export type ContractSignatures = {
  client?: HandwrittenSignature | null;
  agency?: HandwrittenSignature | null;
  /** Cachet de l'agence en data URI (png/jpeg uniquement ; toute autre valeur est ignorée). */
  stampDataUri?: string | null;
  /** Cachet généré par M3ak (vrai tampon dessiné) ; prioritaire sur la photo. */
  stampConfig?: StampConfig | null;
  /** Logo de l'agence en data URI (png/jpeg uniquement). */
  logoDataUri?: string | null;
  /** Nom de la personne de l'agence qui signe. */
  agencySignerName?: string | null;
};

const CONDITION_LABEL: Record<string, string> = { bon: 'Bon état', moyen: 'État moyen', mauvais: 'Mauvais état' };
const ACCESSORY_LABEL: Record<string, string> = {
  roue_secours: 'Roue de secours',
  triangle_gilet: 'Triangle + gilet',
  cric: 'Cric',
  extincteur: 'Extincteur',
  autoradio_gps: 'Autoradio / GPS',
  chargeur: 'Chargeur',
  carte_grise_vehicule: 'Carte grise',
  assurance_vehicule: "Attestation d'assurance",
};

const money = (value: number) => `${value.toLocaleString('fr-FR')} MAD`;

/** Informations qui évoluent (paiements, relevés de départ et de retour) : lues au moment de générer le PDF. */
export type LiveExtras = {
  payments?: { montant: number; methode: string; statut: string }[];
  kmDepart?: number | null;
  kmRetour?: number | null;
  carburantDepart?: number | null;
};

const PAYMENT_LABEL: Record<string, string> = { especes: 'Espèces', carte: 'Carte bancaire', virement: 'Virement', cheque: 'Chèque' };

function rentalDays(contract: Contract): number {
  const ms = new Date(contract.dateFinPrevue).getTime() - new Date(contract.dateDebutPrevue).getTime();
  return Number.isFinite(ms) && ms > 0 ? Math.max(1, Math.ceil(ms / 86_400_000)) : 0;
}

/** Valeurs des champs automatiques ({{client_nom}}…) à partir du contrat figé, de la fiche agence et des informations en direct. */
export function contractTemplateValues(contract: Contract, info: ContractAgencyInfo, extras: LiveExtras = {}): TemplateValues {
  const days = rentalDays(contract);
  const paid = (extras.payments ?? []).filter((payment) => payment.statut === 'paye');
  const advance = paid.reduce((sum, payment) => sum + payment.montant, 0);
  const methods = [...new Set(paid.map((payment) => PAYMENT_LABEL[payment.methode] ?? payment.methode))].join(', ');
  const values: TemplateValues = {
    ...(contract.snapshotValues as TemplateValues | null),
    prix_jour: contract.prixTotal != null && days > 0 ? money(Math.round(contract.prixTotal / days)) : '',
    nombre_jours: days > 0 ? String(days) : '',
    avance: paid.length > 0 ? money(advance) : '',
    reste: contract.prixTotal != null && paid.length > 0 ? money(Math.max(0, contract.prixTotal - advance)) : '',
    mode_paiement: methods,
    // Avant le départ réel, le contrat reprend les relevés de l'inspection de départ (figés à sa création).
    km_depart: extras.kmDepart != null ? String(extras.kmDepart) : ((contract.snapshotValues as TemplateValues | null)?.km_depart ?? ''),
    km_retour: extras.kmRetour != null ? String(extras.kmRetour) : '',
    carburant_depart: extras.carburantDepart != null ? `${extras.carburantDepart} %` : ((contract.snapshotValues as TemplateValues | null)?.carburant_depart ?? ''),
    numero: contract.numero,
    date_contrat: formatDateTime(contract.createdAt),
    ville_contrat: info.ville ?? '',
    agence_nom: info.nom,
    agence_raison_sociale: info.raisonSociale ?? '',
    agence_adresse: info.adresse ?? '',
    agence_adresse_complete: [info.adresse, info.ville].filter(Boolean).join(', '),
    agence_ville: info.ville ?? '',
    agence_telephone: info.telephone ?? '',
    agence_email: info.email ?? '',
    client_nom: contract.customerNom,
    client_cin: contract.customerCin || (contract.snapshotValues as TemplateValues | null)?.client_cin || '',
    client_telephone: contract.customerTelephone ?? '',
    conducteur_principal: contract.driverNom ?? '',
    autres_conducteurs: contract.autresConducteurs.join('\n'),
    vehicule: `${displayName({ marque: contract.vehicleMarque, modele: contract.vehicleModele })} (${isolatePlate(contract.vehicleImmatriculation)})`,
    marque: displayCase(contract.vehicleMarque),
    modele: displayCase(contract.vehicleModele),
    immatriculation: isolatePlate(contract.vehicleImmatriculation),
    date_debut: formatDateTime(contract.dateDebutPrevue),
    date_fin: formatDateTime(contract.dateFinPrevue),
    prix_total: contract.prixTotal != null ? money(contract.prixTotal) : '',
    caution: money(contract.cautionMontant),
    etat_depart: contract.etatDepart ? (CONDITION_LABEL[contract.etatDepart] ?? '') : '',
    accessoires_depart: contract.accessoiresDepart.map((key) => ACCESSORY_LABEL[key] ?? key).join(', '),
    observations_depart: contract.observationsDepart ?? '',
    conditions_particulieres: contract.conditionsParticulieres ?? '',
  };
  for (const key of PLACEHOLDERS) values[key] = values[key] ?? '';
  return values;
}

export function contractTemplateContext(contract: Contract): TemplateContext {
  return {
    hasDrivers: !!contract.driverNom || contract.autresConducteurs.length > 0,
    hasConditions: !!contract.conditionsParticulieres,
    hasDeparture: !!contract.etatDepart || !!(contract.snapshotValues as TemplateValues | null)?.dommages_depart,
  };
}

/**
 * Modèle à utiliser : celui figé sur le contrat s'il est signé, sinon celui de l'agence, sinon le modèle M3ak standard.
 * Un modèle illisible ou invalide retombe sur le standard (jamais d'erreur au moment de générer un contrat).
 */
export function resolveTemplate(contract: Contract, info: ContractAgencyInfo, agencyTemplate?: unknown): ContractTemplate {
  const custom = parseTemplate(contract.termsSnapshot ?? agencyTemplate ?? null);
  if (custom) return ensureSignatures(custom);
  const agencyLines = [
    info.nom + (info.raisonSociale && info.raisonSociale !== info.nom ? ` — ${info.raisonSociale}` : ''),
    [info.adresse, info.ville].filter(Boolean).join(', '),
  ].filter(Boolean);
  return defaultContractTemplate({ caution: money(contract.cautionMontant), city: info.ville ?? '', agencyLines });
}

/** Le contrat rempli, SANS l'annexe (le modèle seul). Sert aux tests de mise en page du modèle. */
export function buildContractTemplateHtml(
  contract: Contract,
  agency: string | ContractAgencyInfo,
  signatures: ContractSignatures = {},
  agencyTemplate?: unknown,
  extras: LiveExtras = {}
): string {
  const info: ContractAgencyInfo = typeof agency === 'string' ? { nom: agency } : agency;
  return renderTemplateHtml(resolveTemplate(contract, info, agencyTemplate), {
    values: contractTemplateValues(contract, info, extras),
    context: contractTemplateContext(contract),
    clientName: contract.customerNom,
    agencyName: info.nom,
    agencySignerName: signatures.agencySignerName,
    clientSignedAtLabel: contract.clientSignedAt ? formatDateTime(contract.clientSignedAt) : null,
    agencySignedAtLabel: contract.signedAt ? formatDateTime(contract.signedAt) : null,
    signatures: { client: signatures.client, agency: signatures.agency },
    stampDataUri: signatures.stampDataUri,
    stampConfig: signatures.stampConfig,
    logoDataUri: signatures.logoDataUri,
  });
}

/** Remplit le modèle (instantané : aucun appel réseau ni IA) et ajoute l'annexe « État du véhicule au départ » à TOUS les contrats : un seul document, donc une seule empreinte. */
export function buildContractHtml(
  contract: Contract,
  agency: string | ContractAgencyInfo,
  signatures: ContractSignatures = {},
  agencyTemplate?: unknown,
  extras: LiveExtras = {}
): string {
  const info: ContractAgencyInfo = typeof agency === 'string' ? { nom: agency } : agency;
  const values = contractTemplateValues(contract, info, extras);
  const annexInput = {
    values, contractNumber: contract.numero, vehicle: `${displayName({ marque: contract.vehicleMarque, modele: contract.vehicleModele })} · ${isolatePlate(contract.vehicleImmatriculation)}`,
    clientName: contract.customerNom, clientSignature: signatures.client ?? null, clientSignedAtLabel: contract.clientSignedAt ? formatDateTime(contract.clientSignedAt) : null,
  };
  // Deuxième annexe « Tarifs en cas de dommage » quand le contrat porte le barème signé (les contrats d'avant n'en ont pas).
  const template = resolveTemplate(contract, info, agencyTemplate);
  const tariffSheet = template.attachTariff === false ? null : buildDamageTariffSheet(annexInput);
  // L'annexe « État du véhicule » n'est ajoutée que si le contrat ne montre pas DÉJÀ ces informations (dommages, équipements, propreté, kilométrage, carburant) :
  // le modèle par défaut les contient sur la première feuille, une annexe les répéterait (une feuille de plus à imprimer pour rien).
  const stateAnnex = templateShowsDepartureState(template) ? null : buildDepartureAnnexSheet({ ...annexInput, last: !tariffSheet });
  return appendAnnex(buildContractTemplateHtml(contract, agency, signatures, agencyTemplate, extras), ...(stateAnnex ? [stateAnnex] : []), ...(tariffSheet ? [tariffSheet] : []));
}

/** Le modèle affiche-t-il déjà l'état du véhicule au départ (dommages et équipements constatés) ? */
export function templateShowsDepartureState(template: ContractTemplate): boolean {
  const json = JSON.stringify(template.blocks);
  return json.includes('{{dommages_depart}}') && json.includes('{{equipements_depart}}');
}

export async function generateContractPdf(
  contract: Contract,
  agency: string | ContractAgencyInfo,
  signatures: ContractSignatures = {},
  agencyTemplate?: unknown,
  extras: LiveExtras = {}
): Promise<string> {
  const missing = assertContractIsComplete(contract, typeof agency === 'string' ? agency : agency.nom);
  if (missing.length > 0) {
    throw new Error(`Informations manquantes pour générer le contrat : ${missing.join(', ')}`);
  }

  const html = buildContractHtml(contract, agency, signatures, agencyTemplate, extras);
  const { uri } = await Print.printToFileAsync({ html, base64: false, width: PRINT_SIZE.width, height: PRINT_SIZE.height });
  return uri;
}

/**
 * Contrat VIERGE : seules les informations de l'agence sont remplies ; tout le reste est une ligne à remplir au stylo.
 * Sert à l'aperçu « vierge » de l'éditeur et à imprimer des exemplaires papier.
 */
export async function generateBlankContractPdf(agency: ContractAgencyInfo, agencyTemplate?: unknown, logoDataUri?: string | null): Promise<string> {
  const blank = { ...sampleContract(), snapshotValues: null, numero: '', customerNom: '' };
  const template = resolveTemplate(blank, agency, agencyTemplate);
  const values: TemplateValues = {
    agence_nom: agency.nom,
    agence_raison_sociale: agency.raisonSociale ?? '',
    agence_adresse: agency.adresse ?? '',
    agence_adresse_complete: [agency.adresse, agency.ville].filter(Boolean).join(', '),
    agence_ville: agency.ville ?? '',
    agence_telephone: agency.telephone ?? '',
    agence_email: agency.email ?? '',
  };
  const html = renderTemplateHtml(template, {
    values,
    context: { hasDrivers: true, hasConditions: true, hasDeparture: true },
    clientName: '',
    agencyName: agency.nom,
    logoDataUri,
  });
  const { uri } = await Print.printToFileAsync({ html, base64: false, width: PRINT_SIZE.width, height: PRINT_SIZE.height });
  return uri;
}
