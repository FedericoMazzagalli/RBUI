export type GameScreen = 'title' | 'playing' | 'paused' | 'ending';

export type TurnPhase = 'dilemma' | 'deliberation' | 'voting' | 'resolution';

export type CameraPreset = 'wall' | 'citizen' | 'walk' | 'overview';

export type CitizenMoodLabel =
  | 'Hopeful'
  | 'Relieved'
  | 'Reflective'
  | 'Anxious'
  | 'Indignant';

export type VoteChoice = 'yes' | 'abstain' | 'no';

export type HairStyle =
  | 'bob'
  | 'short_crop'
  | 'bun'
  | 'swept'
  | 'curly'
  | 'ponytail'
  | 'receding'
  | 'headscarf'
  | 'braids'
  | 'wavy'
  | 'bald'
  | 'cap';

export type AccessoryStyle =
  | 'none'
  | 'round_glasses'
  | 'square_glasses'
  | 'scarf'
  | 'work_collar'
  | 'beret'
  | 'earpiece'
  | 'stethoscope'
  | 'lapel_pin';

export interface CitizenAppearance {
  skin: string;
  hairColor: string;
  outfitColor: string;
  accentColor: string;
  hairStyle: HairStyle;
  accessory: AccessoryStyle;
  voiceFreq: number; // Hz base for procedural voice cadence
  browThickness: number;
  jawWidth: number;
}

export interface Citizen {
  id: string;
  name: string;
  age: number;
  archetype: string;
  faction: 'Care' | 'Labor' | 'Creative' | 'Civic' | 'Tech' | 'Commerce';
  bio: string;
  priority: string;
  mood: number; // 0..100
  trust: number; // 0..100
  ubiWeight: number; // -1..1 affinity toward generous UBI
  taxWeight: number; // -1..1 affinity toward automation/corporate taxes
  fiscalWeight: number; // -1..1 sensitivity to inflation/debt
  communityWeight: number; // -1..1 affinity toward commons/care/arts
  techWeight: number; // -1..1 comfort with automation/innovation
  appearance: CitizenAppearance;
  quotes: {
    hopeful: string;
    relieved: string;
    reflective: string;
    anxious: string;
    indignant: string;
    persuaded: string;
    resisted: string;
    priorityHint: string;
  };
  listenedThisCycle: boolean;
  persuadedThisCycle: boolean;
  concededThisCycle: boolean;
  lastReaction: string;
  lastVote: VoteChoice | null;
  reactionPulse: number; // timestamp ms for 3D nod/shake animation
  reactionKind: 'none' | 'nod' | 'shake' | 'cheer' | 'sigh';
}

export interface EconomyState {
  treasury: number; // $M reserves
  ubiMonthly: number; // $/citizen/month
  inflation: number; // %
  debt: number; // % of local GDP
  automation: number; // % of tasks automated
  innovation: number; // 0..100
  cohesion: number; // 0..100
  dignity: number; // 0..100
  corporatePower: number; // 0..100
  robotTaxRate: number; // %
  careFunding: number; // 0..100
}

export type ProposalCategory = 'dividend' | 'tax' | 'commons' | 'fiscal';

export interface ProposalEffects {
  treasuryDelta?: number;
  ubiDelta?: number;
  inflationDelta?: number;
  debtDelta?: number;
  automationDelta?: number;
  innovationDelta?: number;
  cohesionDelta?: number;
  dignityDelta?: number;
  corporatePowerDelta?: number;
  robotTaxDelta?: number;
  careFundingDelta?: number;
  moodDelta?: number;
}

export interface Proposal {
  id: string;
  title: string;
  category: ProposalCategory;
  summary: string;
  humanNote: string;
  effects: ProposalEffects;
  stanceWeights: {
    ubi: number;
    tax: number;
    fiscal: number;
    community: number;
    tech: number;
  };
  isUbiSlider?: boolean;
}

export interface DilemmaChoice {
  id: string;
  label: string;
  description: string;
  effects: ProposalEffects;
  factionMood?: Partial<Record<Citizen['faction'], number>>;
  corporateDelta?: number;
  reactionNote: string;
}

export interface DilemmaEvent {
  id: string;
  title: string;
  subtitle: string;
  body: string;
  choices: DilemmaChoice[];
}

export interface VoteResult {
  proposalId: string;
  proposalTitle: string;
  yesCount: number;
  noCount: number;
  abstainCount: number;
  playerVote: VoteChoice;
  passed: boolean;
  ballots: Record<string, VoteChoice>;
}

export interface ChronicleEntry {
  cycle: number;
  year: number;
  kind: 'dilemma' | 'vote' | 'persuasion';
  title: string;
  outcome: string;
  impactTone: 'positive' | 'neutral' | 'warning';
}

export type EndingId = 'purpose' | 'collapse' | 'revolt' | 'corporate';

export interface EndingInfo {
  id: EndingId;
  title: string;
  spanishSubtitle: string;
  epitaph: string;
  summary: string;
  tone: 'emerald' | 'amber' | 'rose' | 'slate';
}

export interface DebateTurn {
  speaker: 'player' | 'citizen';
  text: string;
  cycle: number;
  trustDelta?: number;
  moodDelta?: number;
  persuaded?: boolean;
  shiftNote?: string;
}

export interface SavedRunRecord {
  id: string;
  finishedAt: number;
  endingId: EndingId;
  endingTitle: string;
  endingTone: EndingInfo['tone'];
  cyclesPlayed: number;
  year: number;
  lawsPassed: number;
  dignity: number;
  cohesion: number;
  inflation: number;
  debt: number;
  corporatePower: number;
  ubiMonthly: number;
  debatesHeld: number;
  chronicle: ChronicleEntry[];
}

export interface GameState {
  screen: GameScreen;
  phase: TurnPhase;
  cycle: number; // 1..12
  maxCycles: number;
  year: number;
  influence: number;
  maxInfluence: number;
  economy: EconomyState;
  prevEconomy: EconomyState;
  citizens: Citizen[];
  selectedCitizenId: string | null;
  activeDilemma: DilemmaEvent | null;
  usedDilemmaIds: string[];
  proposalPool: Proposal[];
  selectedProposalId: string | null;
  ubiTarget: number;
  promisedFactions: Citizen['faction'][];
  voteResult: VoteResult | null;
  votingRevealCount: number;
  resolutionMessage: string;
  chronicle: ChronicleEntry[];
  ending: EndingInfo | null;
  corporateBailouts: number;
  passedLawsCount: number;
  muted: boolean;
  debateHistory: Record<string, DebateTurn[]>;
  debatesHeld: number;
}
