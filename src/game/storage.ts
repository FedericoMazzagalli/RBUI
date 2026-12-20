import type {GameState, SavedRunRecord} from './types';

const AUTOSAVE_KEY = 'rbui_autosave_v1';
const ARCHIVE_KEY = 'rbui_run_archive_v1';
const MAX_ARCHIVED_RUNS = 20;

export function saveActiveRun(state: GameState): void {
  try {
    if (state.screen === 'title' || state.screen === 'ending') return;
    // Always restore cleanly into playing (or stable deliberation if caught mid-reveal)
    const normalizedPhase =
      state.phase === 'voting' ? 'deliberation' : state.phase;
    const payload: GameState = {
      ...state,
      screen: 'playing',
      phase: normalizedPhase,
      selectedCitizenId: null,
      voteResult: normalizedPhase === 'deliberation' ? null : state.voteResult,
      votingRevealCount: 0,
    };
    localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota/privacy errors
  }
}

export function loadActiveRun(): GameState | null {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GameState>;
    if (
      !parsed ||
      !Array.isArray(parsed.citizens) ||
      parsed.citizens.length !== 12 ||
      !parsed.economy ||
      typeof parsed.cycle !== 'number' ||
      !Array.isArray(parsed.proposalPool) ||
      parsed.proposalPool.length === 0
    ) {
      return null;
    }
    return {
      ...(parsed as GameState),
      screen: 'playing',
      selectedCitizenId: null,
      debateHistory: parsed.debateHistory ?? {},
      debatesHeld: typeof parsed.debatesHeld === 'number' ? parsed.debatesHeld : 0,
      chronicle: Array.isArray(parsed.chronicle) ? parsed.chronicle : [],
      promisedFactions: Array.isArray(parsed.promisedFactions)
        ? parsed.promisedFactions
        : [],
      usedDilemmaIds: Array.isArray(parsed.usedDilemmaIds)
        ? parsed.usedDilemmaIds
        : [],
    };
  } catch {
    return null;
  }
}

export function clearActiveRun(): void {
  try {
    localStorage.removeItem(AUTOSAVE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function loadRunArchive(): SavedRunRecord[] {
  try {
    const raw = localStorage.getItem(ARCHIVE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_ARCHIVED_RUNS) as SavedRunRecord[];
  } catch {
    return [];
  }
}

export function appendRunArchive(state: GameState): SavedRunRecord[] {
  const existing = loadRunArchive();
  if (!state.ending) return existing;
  const record: SavedRunRecord = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    finishedAt: Date.now(),
    endingId: state.ending.id,
    endingTitle: state.ending.title,
    endingTone: state.ending.tone,
    cyclesPlayed: state.cycle,
    year: state.year,
    lawsPassed: state.passedLawsCount,
    dignity: state.economy.dignity,
    cohesion: state.economy.cohesion,
    inflation: state.economy.inflation,
    debt: state.economy.debt,
    corporatePower: state.economy.corporatePower,
    ubiMonthly: state.economy.ubiMonthly,
    debatesHeld: state.debatesHeld ?? 0,
    chronicle: state.chronicle.slice(0, 40),
  };
  const next = [record, ...existing].slice(0, MAX_ARCHIVED_RUNS);
  try {
    localStorage.setItem(ARCHIVE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function clearRunArchive(): void {
  try {
    localStorage.removeItem(ARCHIVE_KEY);
  } catch {
    // ignore storage errors
  }
}
