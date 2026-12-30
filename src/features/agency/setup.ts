/** Configuration obligatoire de l'agence au démarrage : champs requis, étapes, contrôles. Logique pure (testée). */
import type { AgencyDetails } from './types';

export type SetupField = 'nom' | 'ville' | 'telephone' | 'email' | 'adresse';
export type SetupStep = 'identity' | 'contact' | 'address';
export type SetupValues = Record<SetupField, string>;
export type SetupErrorCode = 'required' | 'invalid_phone' | 'invalid_email';
export type SetupErrors = Partial<Record<SetupField, SetupErrorCode>>;

/** Les écrans, dans l'ordre, et les champs que chacun demande. */
export const SETUP_STEPS: { key: SetupStep; fields: SetupField[] }[] = [
  { key: 'identity', fields: ['nom', 'ville'] },
  { key: 'contact', fields: ['telephone', 'email'] },
  { key: 'address', fields: ['adresse'] },
];

export const SETUP_FIELDS: SetupField[] = SETUP_STEPS.flatMap((step) => step.fields);

// Mêmes formats que le reste de l'app : +212 6XXXXXXXX ou 0[5-7]XXXXXXXX (fixe ou mobile).
const MOROCCAN_PHONE = /^(\+212|0)[5-7]\d{8}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const cleanPhone = (raw: string) => raw.trim().replace(/[\s.-]+/g, '');

export function validateSetupField(field: SetupField, raw: string): SetupErrorCode | null {
  const value = raw.trim();
  if (!value) return 'required';
  if (field === 'telephone' && !MOROCCAN_PHONE.test(cleanPhone(value))) return 'invalid_phone';
  if (field === 'email' && !EMAIL_PATTERN.test(value)) return 'invalid_email';
  return null;
}

export function validateSetupStep(step: SetupStep, values: SetupValues): SetupErrors {
  const errors: SetupErrors = {};
  for (const field of SETUP_STEPS.find((s) => s.key === step)?.fields ?? []) {
    const code = validateSetupField(field, values[field]);
    if (code) errors[field] = code;
  }
  return errors;
}

/** Les champs encore à remplir, pour une fiche d'agence donnée (un champ non valable compte comme manquant). */
export function missingSetupFields(details: Pick<AgencyDetails, SetupField> | null | undefined): SetupField[] {
  if (!details) return [...SETUP_FIELDS];
  return SETUP_FIELDS.filter((field) => validateSetupField(field, details[field] ?? '') !== null);
}

/** Barrière : seul le propriétaire est bloqué, et seulement quand la fiche est chargée et incomplète. */
export function mustCompleteSetup(role: string | null | undefined, details: Pick<AgencyDetails, SetupField> | null | undefined): boolean {
  return role === 'owner' && !!details && missingSetupFields(details).length > 0;
}

/**
 * Vrai tant qu'on ne sait pas encore si le propriétaire doit configurer son agence (rôle ou fiche en cours de chargement,
 * sans données déjà en mémoire) : les onglets ne s'affichent pas, pour ne pas montrer l'accueil une seconde avant de basculer.
 */
export function isSetupCheckPending(input: {
  membershipHasData: boolean;
  membershipFetching: boolean;
  role: string | null | undefined;
  detailsHasData: boolean;
  detailsLoading: boolean;
}): boolean {
  if (!input.membershipHasData && input.membershipFetching) return true;
  return input.role === 'owner' && !input.detailsHasData && input.detailsLoading;
}

export function setupValuesOf(details: Partial<Record<SetupField, string | null>> | null | undefined): SetupValues {
  return {
    nom: details?.nom ?? '',
    ville: details?.ville ?? '',
    telephone: details?.telephone ?? '',
    email: details?.email ?? '',
    adresse: details?.adresse ?? '',
  };
}
