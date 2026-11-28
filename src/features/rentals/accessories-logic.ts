// Logique pure des accessoires loués (testée sans réseau).
export type RentableAccessory = { key: string; label: string | null; dailyPrice: number | null; available: number | null };
export type RentalAccessory = { key: string; label: string | null; quantity: number; unitPrice: number | null; lineTotal: number | null };
/** Quantités choisies, par clé d'accessoire. */
export type AccessorySelection = Record<string, number>;

/** Quantité maximale proposable : le stock restant sur la période (illimité = 10), jamais plus de 10 d'un coup. */
export function maxQuantity(available: number | null): number {
  return Math.min(10, available === null ? 10 : Math.max(0, available));
}

/** Prix d'une ligne : quantité × prix par jour × nombre de jours (affichage ; le serveur recalcule et fige le vrai prix). */
export function accessoryLineTotal(dailyPrice: number, quantity: number, days: number): number {
  return Math.round(dailyPrice * quantity * days * 100) / 100;
}

export function accessoriesTotal(items: Pick<RentableAccessory, 'key' | 'dailyPrice'>[], selection: AccessorySelection, days: number): number {
  return items.reduce((sum, item) => sum + accessoryLineTotal(item.dailyPrice ?? 0, selection[item.key] ?? 0, days), 0);
}

/** Change une quantité en gardant la sélection propre : 0 retire l'accessoire, jamais au-delà du stock. */
export function withQuantity(selection: AccessorySelection, key: string, quantity: number, available: number | null): AccessorySelection {
  const next = { ...selection };
  const clamped = Math.max(0, Math.min(Math.floor(quantity), maxQuantity(available)));
  if (clamped === 0) delete next[key];
  else next[key] = clamped;
  return next;
}

