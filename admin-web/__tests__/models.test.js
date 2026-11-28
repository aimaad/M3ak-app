// Modèles IA de l'inspection : ce que la console propose et refuse.
const { adminErrorMessage, evaluationLabel, inspectionChoices, isStableModel } = require('../format.js');

describe('noms de modèles', () => {
  it('seuls les noms exacts et stables sont acceptés', () => {
    for (const ok of ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro', 'gemini-3-flash', 'gemini-2.5-flash-002']) expect(isStableModel(ok)).toBe(true);
    for (const bad of ['gemini-flash-latest', 'gemini-2.5-pro-preview', 'gemini-2.0-flash-exp', 'gpt-4', '', null, 'gemini-2.5-flash; drop']) expect(isStableModel(bad)).toBe(false);
  });
});

describe('analyse d’inspection : seuls les modèles qui ont passé les seuils sont proposés', () => {
  const models = [
    { model: 'gemini-2.5-pro', status: 'passed' },
    { model: 'gemini-2.5-flash', status: 'failed' },
    { model: 'gemini-3-flash', status: 'unevaluated' },
    { model: 'gemini-2.5-flash-lite', status: 'passed' },
  ];
  it('filtre et trie', () => {
    expect(inspectionChoices(models).map((m) => m.model)).toEqual(['gemini-2.5-flash-lite', 'gemini-2.5-pro']);
    expect(inspectionChoices(null)).toEqual([]);
  });
  it('résultats affichés à côté du modèle, « jamais évalué » sinon', () => {
    expect(evaluationLabel({ status: 'passed', evaluated_at: '2026-11-28', recall: 0.93, precision: 0.8, severity: 0.7, odometer_exact: 0.97, fuel_exact: 0.9, avg_cost_usd: 0.031 })).toContain('Rappel 93 %');
    expect(evaluationLabel({ status: 'passed', evaluated_at: '2026-11-28', recall: 0.93, odometer_exact: 0.97, avg_cost_usd: null })).toContain('coût inconnu');
    expect(evaluationLabel({ model: 'x', status: 'unevaluated' })).toBe('Jamais évalué');
  });
  it('messages d’erreur clairs', () => {
    expect(adminErrorMessage({ message: 'model_not_evaluated' })).toContain('jamais été évalué');
    expect(adminErrorMessage({ message: 'model_below_thresholds' })).toContain('sous les seuils');
    expect(adminErrorMessage({ message: 'invalid_model' })).toContain('stable');
  });
});
