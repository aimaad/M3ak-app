import type { FindingV2 } from './v2-api';

/** Range les constats : nouveaux (confirmés, sans correspondance), déjà connus (confirmés), à vérifier (pas encore décidés), écartés. */
export function groupFindings(findings: readonly FindingV2[]) {
  return {
    fresh: findings.filter((f) => f.decision === 'confirme' && f.matchesDamageId === null),
    known: findings.filter((f) => f.decision === 'confirme' && f.matchesDamageId !== null),
    toVerify: findings.filter((f) => f.decision === 'propose'),
    discarded: findings.filter((f) => f.decision === 'ecarte'),
  };
}
