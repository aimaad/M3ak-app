import { isSetupCheckPending, missingSetupFields, mustCompleteSetup, setupValuesOf, validateSetupField, validateSetupStep } from '../setup';

const full = { nom: 'Atlas Cars', ville: 'Casablanca', telephone: '+212 661 234 567', email: 'contact@atlas.ma', adresse: '12 rue Zerktouni' };

describe('configuration obligatoire de l\'agence', () => {
  it('chaque champ est obligatoire', () => {
    expect(validateSetupField('nom', '  ')).toBe('required');
    expect(validateSetupField('adresse', '')).toBe('required');
  });
  it('téléphone marocain et e-mail contrôlés', () => {
    expect(validateSetupField('telephone', '0661234567')).toBeNull();
    expect(validateSetupField('telephone', '+212 661-234-567')).toBeNull();
    expect(validateSetupField('telephone', '12345')).toBe('invalid_phone');
    expect(validateSetupField('email', 'pas-un-mail')).toBe('invalid_email');
    expect(validateSetupField('email', 'a@b.ma')).toBeNull();
  });
  it('contrôle par écran', () => {
    expect(validateSetupStep('identity', setupValuesOf({ nom: 'A' }))).toEqual({ ville: 'required' });
    expect(validateSetupStep('contact', setupValuesOf(full))).toEqual({});
  });
  it('champs manquants d\'une fiche', () => {
    expect(missingSetupFields(full)).toEqual([]);
    expect(missingSetupFields({ ...full, adresse: '', email: null as unknown as string })).toEqual(['email', 'adresse']);
    expect(missingSetupFields(null)).toHaveLength(5);
  });
  it('seul le propriétaire est bloqué, une fois la fiche chargée', () => {
    expect(mustCompleteSetup('owner', { ...full, adresse: '' })).toBe(true);
    expect(mustCompleteSetup('owner', full)).toBe(false);
    expect(mustCompleteSetup('owner', undefined)).toBe(false);
    expect(mustCompleteSetup('manager', { ...full, adresse: '' })).toBe(false);
    expect(mustCompleteSetup('employee', { ...full, nom: '' })).toBe(false);
  });
});

describe('isSetupCheckPending', () => {
  const base = { membershipHasData: true, membershipFetching: false, role: 'owner', detailsHasData: true, detailsLoading: false };
  it("attend quand le rôle n'est pas encore connu (juste après le code d'invitation)", () => {
    expect(isSetupCheckPending({ ...base, membershipHasData: false, membershipFetching: true, role: undefined })).toBe(true);
  });
  it('attend quand le propriétaire est connu mais sa fiche se charge', () => {
    expect(isSetupCheckPending({ ...base, detailsHasData: false, detailsLoading: true })).toBe(true);
  });
  it("n'attend pas quand tout est connu, ni pour un employé", () => {
    expect(isSetupCheckPending(base)).toBe(false);
    expect(isSetupCheckPending({ ...base, role: 'employee', detailsHasData: false, detailsLoading: false })).toBe(false);
  });
});
