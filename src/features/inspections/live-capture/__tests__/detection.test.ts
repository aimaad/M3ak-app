import { boxToView, pickVehicle, pixelLayout, toGray, toModelInput, type RgbImage } from '../detection';
import { framingIssue } from '../framing';

describe('lecture de la sortie du modèle', () => {
  const boxes = [0.2, 0.1, 0.8, 0.9, /* 2 */ 0.1, 0.1, 0.3, 0.3, /* 3 */ 0.0, 0.0, 0.5, 0.5, 0, 0, 0, 0];
  it('garde le plus grand véhicule sûr', () => {
    const box = pickVehicle(boxes, [2, 2, 2, 0], [0.9, 0.95, 0.4, 0], 4);
    expect(box?.x).toBeCloseTo(0.1);
    expect(box?.y).toBeCloseTo(0.2);
    expect(box?.w).toBeCloseTo(0.8);
    expect(box?.h).toBeCloseTo(0.6);
  });
  it('accepte voiture, bus, camion ; refuse personne, vélo, moto', () => {
    expect(pickVehicle([0, 0, 1, 1], [5], [0.9], 1)).not.toBeNull();
    expect(pickVehicle([0, 0, 1, 1], [7], [0.9], 1)).not.toBeNull();
    expect(pickVehicle([0, 0, 1, 1], [0], [0.99], 1)).toBeNull();
    expect(pickVehicle([0, 0, 1, 1], [1], [0.99], 1)).toBeNull();
    expect(pickVehicle([0, 0, 1, 1], [3], [0.99], 1)).toBeNull();
  });
  it('score trop faible, aucune détection, rectangle vide : rien', () => {
    expect(pickVehicle([0, 0, 1, 1], [2], [0.49], 1)).toBeNull();
    expect(pickVehicle([0, 0, 1, 1], [2], [0.99], 0)).toBeNull();
    expect(pickVehicle([0.5, 0.5, 0.5, 0.5], [2], [0.99], 1)).toBeNull();
  });
  it('rectangle ramené dans l\'image', () => {
    const box = pickVehicle([-0.2, -0.1, 1.3, 1.2], [2], [0.9], 1);
    expect(box).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });
});

describe('image → entrée du modèle', () => {
  const make = (format: string, bpp: 3 | 4): RgbImage => {
    const layout = pixelLayout(format)!;
    const width = 4, height = 2, stride = width * bpp + 4;
    const data = new Uint8Array(stride * height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const i = y * stride + x * bpp; data[i + layout.r] = 200; data[i + layout.g] = 100; data[i + layout.b] = 50; }
    return { data, width, height, stride, layout };
  };
  it('formats de pixels connus, ordre des couleurs respecté', () => {
    expect(pixelLayout('rgb-bgra-8-bit')).toMatchObject({ r: 2, b: 0 });
    expect(pixelLayout('rgb-rgba-8-bit')).toMatchObject({ r: 0, b: 2 });
    expect(pixelLayout('yuv-420-8-bit-video')).toBeNull();
    for (const [format, bpp] of [['rgb-bgra-8-bit', 4], ['rgb-rgba-8-bit', 4], ['rgb-rgb-8-bit', 3]] as const) {
      const input = toModelInput(make(format, bpp), 6);
      expect(input).toHaveLength(6 * 6 * 3);
      expect([input[0], input[1], input[2]]).toEqual([200, 100, 50]);
      expect([input[input.length - 3], input[input.length - 2], input[input.length - 1]]).toEqual([200, 100, 50]);
    }
  });
  it('niveaux de gris : luminance pondérée, taille réduite', () => {
    const gray = toGray(make('rgb-rgba-8-bit', 4), 2);
    expect(gray.width).toBe(2);
    expect(gray.height).toBe(1);
    expect(gray.data[0]).toBe((200 * 77 + 100 * 150 + 50 * 29) >> 8);
  });
});

describe('cadrage de la voiture détectée', () => {
  it('bien cadrée, quelle que soit sa taille', () => {
    expect(framingIssue({ x: 0.1, y: 0.35, w: 0.8, h: 0.3 })).toBeNull();
    expect(framingIssue({ x: 0.2, y: 0.4, w: 0.6, h: 0.25 })).toBeNull();
  });
  it('aucune voiture, trop loin, coupée, décentrée', () => {
    expect(framingIssue(null)).toBe('noVehicle');
    expect(framingIssue({ x: 0.3, y: 0.4, w: 0.4, h: 0.2 })).toBe('moveCloser');
    expect(framingIssue({ x: 0, y: 0.3, w: 0.9, h: 0.4 })).toBe('moveBack');
    expect(framingIssue({ x: 0.2, y: 0.3, w: 0.8, h: 0.4 })).toBe('moveBack');
    expect(framingIssue({ x: 0.34, y: 0.35, w: 0.64, h: 0.3 })).toBe('center');
    expect(framingIssue({ x: 0.15, y: 0.75, w: 0.7, h: 0.2 })).toBe('center');
  });
});

describe('rectangle à l\'écran (aperçu « cover »)', () => {
  it('écran plus allongé que l\'image : l\'image est agrandie en hauteur et rognée sur les côtés', () => {
    const r = boxToView({ x: 0, y: 0, w: 1, h: 1 }, 480, 640, 400, 1000);
    expect(r.height).toBeCloseTo(1000);
    expect(r.width).toBeCloseTo(750);
    expect(r.left).toBeCloseTo(-175);
  });
  it('mêmes proportions : correspondance directe', () => {
    expect(boxToView({ x: 0.25, y: 0.5, w: 0.5, h: 0.25 }, 480, 640, 480, 640)).toEqual({ left: 120, top: 320, width: 240, height: 160 });
  });
});
