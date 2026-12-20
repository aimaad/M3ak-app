import { useCallback, useEffect, useMemo, useState } from 'react';
import { PanResponder, Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { ThemedText } from '@/components/themed-text';
import { Palette } from '@/constants/theme';

import { strokeToPath, type HandwrittenSignature, type Point } from './signature';

type PadProps = {
  /** Hauteur fixe ; sans valeur, le cadre occupe tout l'espace disponible (écran sans défilement). */
  height?: number;
  clearLabel: string;
  placeholder: string;
  /** Appelé à chaque modification : tracés (déjà en texte) et taille de la zone. */
  onChange: (paths: string[], size: { width: number; height: number }) => void;
  /** Vrai pendant le tracé : l'écran parent bloque son défilement. Doit être stable (useCallback), sinon le geste est recréé. */
  onDrawingChange?: (drawing: boolean) => void;
};

/** Distance minimale (px) entre deux points gardés : allège le tracé sans le dégrader. */
const MIN_STEP = 1.2;
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Trait en cours : objet modifiable (pas un état affiché) ; le dessin n'est mis à jour qu'une fois par image. */
class LiveStroke {
  points: Point[] = [];
  frame: number | null = null;
  start(p: Point) { this.points = [p]; }
  /** Ajoute un point si le doigt a vraiment bougé ; renvoie vrai si le trait a changé. */
  add(p: Point): boolean {
    const last = this.points[this.points.length - 1];
    if (last && Math.abs(last.x - p.x) < MIN_STEP && Math.abs(last.y - p.y) < MIN_STEP) return false;
    this.points.push(p);
    return true;
  }
  take(): Point[] { const p = this.points; this.points = []; return p; }
  cancelFrame() { if (this.frame !== null) { cancelAnimationFrame(this.frame); this.frame = null; } }
  schedule(run: () => void) { if (this.frame === null) this.frame = requestAnimationFrame(() => { this.frame = null; run(); }); }
}

/**
 * Zone de signature à main levée : un doigt = un trait, bouton Effacer.
 * Fluide : le trait en cours vit dans une référence et n'est redessiné qu'une fois par image (pas de recopie de tous les points à chaque mouvement) ;
 * le parent n'est prévenu qu'à la fin d'un trait (il ne se redessine donc pas pendant que l'on signe).
 */
export function SignaturePad({ height, clearLabel, placeholder, onChange, onDrawingChange }: PadProps) {
  const [donePaths, setDonePaths] = useState<string[]>([]);
  const [livePath, setLivePath] = useState('');
  const [width, setWidth] = useState(0);
  const [measuredHeight, setMeasuredHeight] = useState(height ?? 0);
  // Trait en cours : objet modifiable (pas un état affiché), redessiné une fois par image.
  const [live] = useState(() => new LiveStroke());

  const flush = useCallback(() => setLivePath(strokeToPath(live.points)), [live]);
  useEffect(() => () => live.cancelFrame(), [live]);

  const finishStroke = useCallback(() => {
    live.cancelFrame();
    const d = strokeToPath(live.take());
    setLivePath('');
    if (d) setDonePaths((current) => [...current, d]);
    onDrawingChange?.(false);
  }, [live, onDrawingChange]);

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (event) => {
          onDrawingChange?.(true);
          live.start({ x: r1(event.nativeEvent.locationX), y: r1(event.nativeEvent.locationY) });
          live.schedule(flush);
        },
        onPanResponderMove: (event) => {
          if (live.add({ x: r1(event.nativeEvent.locationX), y: r1(event.nativeEvent.locationY) })) live.schedule(flush);
        },
        onPanResponderRelease: finishStroke,
        onPanResponderTerminate: finishStroke,
      }),
    [live, onDrawingChange, flush, finishStroke]
  );

  useEffect(() => {
    onChange(donePaths, { width, height: measuredHeight });
  }, [donePaths, width, measuredHeight, onChange]);

  const paths = donePaths;
  const strokes = paths;
  const clear = () => { live.cancelFrame(); live.take(); setLivePath(''); setDonePaths([]); };

  return (
    <View className={height ? 'gap-2' : 'flex-1 gap-2'}>
      <View
        {...responder.panHandlers}
        // Verrouillage IMMÉDIAT dès le premier contact (avant que le geste ne commence à faire défiler la page).
        onTouchStart={() => onDrawingChange?.(true)}
        onTouchEnd={() => onDrawingChange?.(false)}
        onTouchCancel={() => onDrawingChange?.(false)}
        onLayout={(event) => {
          setWidth(Math.round(event.nativeEvent.layout.width));
          setMeasuredHeight(Math.round(event.nativeEvent.layout.height));
        }}
        style={height ? { height } : { flex: 1, minHeight: 160 }}
        className="overflow-hidden rounded-2xl border-2 border-dashed border-content-muted bg-card"
      >
        <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
          <Svg width="100%" height="100%">
            {paths.map((d, index) => (
              <Path key={index} d={d} fill="none" stroke="#111111" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
            ))}
            {livePath ? <Path d={livePath} fill="none" stroke="#111111" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" /> : null}
          </Svg>
        </View>
        {paths.length === 0 && !livePath ? (
          <View pointerEvents="none" className="flex-1 items-center justify-center px-6">
            <ThemedText type="small" themeColor="textSecondary" className="text-center">
              {placeholder}
            </ThemedText>
          </View>
        ) : null}
      </View>
      <Pressable onPress={clear} disabled={strokes.length === 0 && !livePath} className="self-end rounded-full border border-border bg-card px-4 py-2">
        <ThemedText type="small" style={{ color: strokes.length === 0 ? Palette.primary : Palette.textPrimary, opacity: strokes.length === 0 ? 0.4 : 1 }}>
          {clearLabel}
        </ThemedText>
      </Pressable>
    </View>
  );
}

/** Affiche une signature enregistrée. */
export function SignatureView({ signature, height = 90 }: { signature: HandwrittenSignature; height?: number }) {
  const width = Math.round((signature.width / signature.height) * height);
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${signature.width} ${signature.height}`}>
      {signature.paths.map((d, index) => (
        <Path key={index} d={d} fill="none" stroke="#111111" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </Svg>
  );
}
