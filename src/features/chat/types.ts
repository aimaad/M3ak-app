export type ChatSource = { type: 'rental'; id: string; label: string };

/** Une ligne d'une carte de données (construite par le serveur à partir des résultats réels des outils). */
export type ChatCardItem = {
  kind: 'vehicle' | 'rental';
  id: string;
  title: string;
  plate: string | null;
  customer: string | null;
  date: string | null;
  tone: 'free' | 'late' | 'rented' | 'pending';
};
export type ProofFactKey = 'before_inspection' | 'before_signed' | 'after_inspection' | 'after_signed' | 'position' | 'confirmed' | 'client_signed' | 'retenue_validated';
export type ProofFact = { key: ProofFactKey; ok: boolean; value: string | null };
export type ProofPhoto = { id: string; angle: string | null; serverTime: string | null };
export type ProofSide = { at: string | null; photos: ProofPhoto[] };
export type ProofRetenueLine = { label: string; amount: number; adjustedFrom: number | null; reason: string | null; removed: boolean };
/** Carte « preuve » d'un dommage (construite par le serveur à partir des résultats réels : photos datées par le serveur, signatures, retenue). */
export type ProofItem = {
  damageId: string;
  vehicleId: string;
  vehicle: string;
  plate: string | null;
  zone: string;
  damageType: string;
  severity: string | null;
  attribution: 'location' | 'agence' | 'incertaine';
  customer: string | null;
  rentalId: string | null;
  rentalNumber: string | null;
  before: ProofSide | null;
  after: ProofSide | null;
  facts: ProofFact[];
  /** null = non autorisé à voir la retenue ; [] = aucune retenue pour ce dommage. */
  retenue: ProofRetenueLine[] | null;
  settlementId: string | null;
  reportSealed: boolean;
  /** Payé par le locataire (seulement si un locataire est responsable) et réparé. */
  paidByRenter: boolean;
  paidAt: string | null;
  repaired: boolean;
  repairedAt: string | null;
};
export type AvailabilityBlocker = { kind: 'rental' | 'maintenance' | 'indisponible' | 'late_return' | 'archived'; customer: string | null; rentalId: string | null; rentalNumber: string | null; until: string | null; toReassign: boolean };
export type AvailabilityItem = {
  vehicleId: string;
  title: string;
  plate: string | null;
  free: boolean;
  periodStart: string;
  periodEnd: string;
  blockers: AvailabilityBlocker[];
  nextSlot: { start: string; end: string } | null;
  accessoryShort: boolean;
  accessory: string | null;
};
export type ChatCard =
  | { type: 'vehicles' | 'rentals'; items: ChatCardItem[] }
  | { type: 'proof'; items: ProofItem[]; /** « C'est ce dommage ? » : un seul dommage avec les boutons Oui / Non, un autre. */ confirm?: boolean }
  | { type: 'availability'; items: AvailabilityItem[] };

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources: ChatSource[];
  cards: ChatCard[];
  /** Message vocal : audio privé (chemin dans le stockage) et durée ; le texte du message est sa transcription. */
  audioPath: string | null;
  audioMs: number | null;
  viaVoice: boolean;
  createdAt: string;
};

/** `preview` : début de la dernière réponse de BIBIP (null si aucune). */
export type ChatConversation = { id: string; title: string; updatedAt: string; preview: string | null; /** Commencée à la voix. */ viaVoice: boolean };

export type ChatAnswer = { conversationId: string; answer: string; sources: ChatSource[]; cards: ChatCard[] };
