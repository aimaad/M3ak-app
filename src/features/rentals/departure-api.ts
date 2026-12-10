import { getSupabase } from '@/lib/supabase';

import {
  DEFAULT_DEPARTURE_POLICY,
  parseDepartureCheck,
  type DepartureCheck,
  type DeparturePolicy,
} from './departure-check';

/** Liste de contrôle du client et de chaque conducteur (règle unique côté serveur). */
export async function getDepartureCheck(rentalId: string): Promise<DepartureCheck> {
  const { data, error } = await getSupabase().rpc('rental_departure_check', { p_rental_id: rentalId });
  if (error) throw new Error(error.message);
  return parseDepartureCheck(data);
}

/** Confirmation humaine, horodatée et attribuée. Le serveur refuse s'il reste un blocage documentaire. */
export async function confirmDepartureCheck(rentalId: string): Promise<DepartureCheck> {
  const { data, error } = await getSupabase().rpc('confirm_rental_departure_check', { p_rental_id: rentalId });
  if (error) throw new Error(error.message);
  return parseDepartureCheck(data);
}

/** Dérogation : accepter le départ malgré des documents non conformes. La raison est obligatoire (5 caractères au moins), tracée et signée. */
export async function overrideDepartureCheck(rentalId: string, reason: string): Promise<DepartureCheck> {
  const { data, error } = await getSupabase().rpc('override_rental_departure_check', { p_rental_id: rentalId, p_reason: reason });
  if (error) throw new Error(error.message);
  return parseDepartureCheck(data);
}

type PolicyRow = {
  block_departure: boolean;
  require_customer_id_document: boolean;
  require_driver_licence: boolean;
  require_licence_valid_until_end: boolean;
  require_manual_confirmation: boolean;
  confirmation_role: 'employee' | 'manager';
  max_additional_drivers: number;
  require_id_at_rental?: boolean;
  require_licence_at_customer?: boolean;
  allow_skip_inspection?: boolean;
  allow_decline_ai?: boolean;
  capture_gps?: boolean;
  inspect_body?: boolean;
  inspect_interior?: boolean;
  inspection_depart_mode?: 'obligatoire' | 'facultative';
  inspection_retour_mode?: 'obligatoire' | 'facultative';
  employees_can_collect?: boolean;
  employees_can_validate_retenue?: boolean;
  payment_at_departure?: 'acompte' | 'total';
  managers_can_see_amounts?: boolean;
  managers_can_edit_amounts?: boolean;
  employees_can_see_amounts?: boolean;
  employees_can_edit_amounts?: boolean;
};

export async function getDeparturePolicy(agencyId: string): Promise<DeparturePolicy> {
  const { data, error } = await getSupabase()
    .from('agency_departure_policies')
    .select('*')
    .eq('agency_id', agencyId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return DEFAULT_DEPARTURE_POLICY;
  const row = data as PolicyRow;
  return {
    blockDeparture: row.block_departure,
    requireCustomerIdDocument: row.require_customer_id_document,
    requireDriverLicence: row.require_driver_licence,
    requireLicenceValidUntilEnd: row.require_licence_valid_until_end,
    requireManualConfirmation: row.require_manual_confirmation,
    confirmationRole: row.confirmation_role,
    maxAdditionalDrivers: row.max_additional_drivers,
    requireIdAtRental: row.require_id_at_rental ?? false,
    requireLicenceAtCustomer: row.require_licence_at_customer ?? true,
    allowSkipInspection: row.allow_skip_inspection ?? true,
    allowDeclineAi: row.allow_decline_ai ?? true,
    captureGps: row.capture_gps ?? true,
    inspectBody: row.inspect_body ?? true,
    inspectInterior: row.inspect_interior ?? true,
    inspectionDepartMode: row.inspection_depart_mode ?? 'facultative',
    inspectionRetourMode: row.inspection_retour_mode ?? 'facultative',
    employeesCanCollect: row.employees_can_collect ?? true,
    employeesCanValidateRetenue: row.employees_can_validate_retenue ?? true,
    paymentAtDeparture: row.payment_at_departure ?? 'acompte',
    managersCanSeeAmounts: row.managers_can_see_amounts ?? true,
    managersCanEditAmounts: row.managers_can_edit_amounts ?? true,
    employeesCanSeeAmounts: row.employees_can_see_amounts ?? false,
    employeesCanEditAmounts: row.employees_can_edit_amounts ?? false,
  };
}

/** Réservé au propriétaire (RLS) : ces exigences engagent l'agence, pas l'application. */
export async function saveDeparturePolicy(agencyId: string, policy: DeparturePolicy): Promise<void> {
  const { error } = await getSupabase().from('agency_departure_policies').upsert({
    agency_id: agencyId,
    block_departure: policy.blockDeparture,
    require_customer_id_document: policy.requireCustomerIdDocument,
    require_driver_licence: policy.requireDriverLicence,
    require_licence_valid_until_end: policy.requireLicenceValidUntilEnd,
    require_manual_confirmation: policy.requireManualConfirmation,
    confirmation_role: policy.confirmationRole,
    max_additional_drivers: policy.maxAdditionalDrivers,
    require_id_at_rental: policy.requireIdAtRental,
    require_licence_at_customer: policy.requireLicenceAtCustomer,
    allow_skip_inspection: policy.allowSkipInspection,
    allow_decline_ai: policy.allowDeclineAi,
    capture_gps: policy.captureGps,
    inspect_body: policy.inspectBody,
    inspect_interior: policy.inspectInterior,
    inspection_depart_mode: policy.inspectionDepartMode,
    inspection_retour_mode: policy.inspectionRetourMode,
    employees_can_collect: policy.employeesCanCollect,
    payment_at_departure: policy.paymentAtDeparture,
  });
  if (error) throw error;
}

/** Réglage « qui voit / modifie les montants » : propriétaire seulement (le serveur contrôle). « Modifier » est forcé à non si « voir » est non. */
export async function setAmountPermissions(agencyId: string, role: 'manager' | 'employee', see: boolean, edit: boolean): Promise<void> {
  const { error } = await getSupabase().rpc('set_amount_permissions', { p_agency_id: agencyId, p_role: role, p_see: see, p_edit: edit && see });
  if (error) throw error;
}
