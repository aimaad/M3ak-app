/**
 * Suite voulue après un retour : « lui donner une autre voiture » (choisi dans la prolongation quand la voiture est réservée après).
 * Gardé en mémoire le temps du parcours de retour (état → retenue → clôture) ; à la clôture, l'app propose la nouvelle location.
 */
const wanted = new Map<string, { endDay: string | null }>();

/** `endDay` : la date de fin que le client voulait (choisie dans la prolongation), reprise pour la nouvelle location. */
export function wantOtherVehicle(rentalId: string, endDay: string | null = null): void { wanted.set(rentalId, { endDay }); }
export function wantsOtherVehicle(rentalId: string): boolean { return wanted.has(rentalId); }
export function otherVehicleEndDay(rentalId: string): string | null { return wanted.get(rentalId)?.endDay ?? null; }
export function clearOtherVehicle(rentalId: string): void { wanted.delete(rentalId); }
