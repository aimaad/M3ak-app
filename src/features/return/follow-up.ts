/**
 * Suite voulue après un retour : « lui donner une autre voiture » (choisi dans la prolongation quand la voiture est réservée après).
 * Gardé en mémoire le temps du parcours de retour (état → retenue → clôture) ; à la clôture, l'app propose la nouvelle location.
 */
const wanted = new Set<string>();

export function wantOtherVehicle(rentalId: string): void { wanted.add(rentalId); }
export function wantsOtherVehicle(rentalId: string): boolean { return wanted.has(rentalId); }
export function clearOtherVehicle(rentalId: string): void { wanted.delete(rentalId); }
