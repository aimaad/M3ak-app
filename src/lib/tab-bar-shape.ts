/** Forme de la barre d'onglets : une pilule dont le bord haut est creusé d'une encoche ronde autour du bouton « + » central. Logique pure (testée). */

export type BarShape = { path: string; notchHalfWidth: number };

/**
 * Chemin SVG de la barre (largeur × hauteur, extrémités arrondies) avec une encoche circulaire de rayon `notchRadius` dont le centre
 * est à `notchCenterY` sous le bord haut (valeur positive = dans la barre). Sans encoche (rayon nul ou centre hors barre) : simple pilule.
 */
export function tabBarPath(width: number, height: number, notchRadius: number, notchCenterY: number): BarShape {
  const r = height / 2;
  const reach = notchRadius * notchRadius - notchCenterY * notchCenterY;
  const hasNotch = notchRadius > 0 && reach > 0 && width > 2 * r + 2 * notchRadius;
  const half = hasNotch ? Math.sqrt(reach) : 0;
  const mid = width / 2;
  const top = hasNotch
    ? `H ${round(mid - half)} A ${notchRadius} ${notchRadius} 0 1 0 ${round(mid + half)} 0 H ${round(width - r)}`
    : `H ${round(width - r)}`;
  const path = [
    `M 0 ${r}`,
    `A ${r} ${r} 0 0 1 ${r} 0`,
    top,
    `A ${r} ${r} 0 0 1 ${width} ${r}`,
    `A ${r} ${r} 0 0 1 ${round(width - r)} ${height}`,
    `H ${r}`,
    `A ${r} ${r} 0 0 1 0 ${r}`,
    'Z',
  ].join(' ');
  return { path, notchHalfWidth: half };
}

const round = (n: number) => Math.round(n * 100) / 100;
