import { crossTabPush, singleScreenOnTop, snapshotOf, type StackState, type TabBarState } from '../stale-tab-stacks';

const stack = (key: string, names: string[]): StackState => ({ key, index: names.length - 1, routes: names.map((name) => ({ key: `${name}-${key}`, name })) });
const state = (index: number, locations: string[]): TabBarState => ({ index, routes: [{ key: 'accueil', name: 'accueil', state: stack('A', ['index']) }, { key: 'locations', name: 'locations', state: stack('L', locations) }] });

describe('écran ouvert depuis un autre onglet', () => {
  it('Accueil → Planning alors que Locations avait déjà sa liste : on ne garde que le Planning', () => {
    const before = snapshotOf(state(0, ['index']));
    const push = crossTabPush(before, state(1, ['index', 'calendrier']));
    expect(push?.keep.map((r) => r.name)).toEqual(['calendrier']);
  });
  it('simple changement d’onglet (pile inchangée) : rien à faire', () => {
    expect(crossTabPush(snapshotOf(state(0, ['index', 'detail'])), state(1, ['index', 'detail']))).toBeNull();
  });
  it('navigation dans le même onglet : rien à faire', () => {
    expect(crossTabPush(snapshotOf(state(1, ['index'])), state(1, ['index', 'detail']))).toBeNull();
  });
  it('onglet jamais ouvert (pile vide avant) : rien à faire', () => {
    const none: TabBarState = { index: 0, routes: [{ key: 'accueil', name: 'accueil', state: stack('A', ['index']) }, { key: 'locations', name: 'locations' }] };
    expect(crossTabPush(snapshotOf(none), state(1, ['calendrier']))).toBeNull();
  });
  it('écran seul dans sa pile (hors liste) : vrai ; liste ou plusieurs écrans : faux', () => {
    expect(singleScreenOnTop(state(1, ['calendrier']))).toBe(true);
    expect(singleScreenOnTop(state(1, ['index']))).toBe(false);
    expect(singleScreenOnTop(state(1, ['index', 'calendrier']))).toBe(false);
  });
});
