import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ChevronDown,
  ChevronUp,
  Volume2,
  VolumeX,
  Pause,
  Play,
  FileText,
  RotateCcw,
  Check,
  Users,
  Compass,
  Eye,
  ArrowRight,
  ScrollText,
  Share2,
} from 'lucide-react';
import {rbuiAudio} from './game/audio';
import {
  applyEffects,
  checkEnding,
  computeMaxInfluence,
  computeMacroTick,
  createInitialGameState,
  getMoodQuote,
  getPredictedVote,
  pickNextDilemma,
  pickProposalPool,
  resolveVote,
} from './game/simulation';
import type {
  CameraPreset,
  Citizen,
  DebateTurn,
  DilemmaChoice,
  GameState,
  Proposal,
  SavedRunRecord,
  VoteChoice,
} from './game/types';
import {
  appendRunArchive,
  clearActiveRun,
  clearRunArchive,
  loadActiveRun,
  loadRunArchive,
  saveActiveRun,
} from './game/storage';
import {WallOfFacesScene} from './game/wallScene';
import {CitizenInspector} from './components/CitizenInspector';
import {PolicyArchiveDrawer} from './components/PolicyArchiveDrawer';
import {LanguageSelector} from './components/LanguageSelector';
import {
  SUPPORTED_LANGUAGES,
  UI_TRANSLATIONS,
  getLangMeta,
  type LangCode,
} from './i18n/translations';

const SAVE_KEY = 'rbui_right_to_live_save_v1';
const LANG_KEY = 'rbui_lang_v1';

function detectInitialLang(): LangCode {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved && SUPPORTED_LANGUAGES.some((l) => l.code === saved)) {
      return saved as LangCode;
    }
    const nav = navigator.language?.slice(0, 2).toLowerCase();
    if (nav && SUPPORTED_LANGUAGES.some((l) => l.code === nav)) {
      return nav as LangCode;
    }
  } catch {
    // ignore storage errors
  }
  return 'en';
}

function loadBestEnding(): string | null {
  try {
    return localStorage.getItem(SAVE_KEY);
  } catch {
    return null;
  }
}

function saveBestEnding(title: string) {
  try {
    localStorage.setItem(SAVE_KEY, title);
  } catch {
    // ignore storage errors
  }
}

function DeltaMark({cur, prev, invert = false}: {cur: number; prev: number; invert?: boolean}) {
  const diff = cur - prev;
  if (Math.abs(diff) < 0.2) return null;
  const good = invert ? diff < 0 : diff > 0;
  return (
    <span
      className={`ml-0.5 text-[10px] ${good ? 'text-[#6ad0a0]' : 'text-[#ef897a]'}`}
      aria-hidden="true"
    >
      {diff > 0 ? '▲' : '▼'}
    </span>
  );
}

function RbuiEmblem({className = 'w-11 h-11'}: {className?: string}) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      fill="none"
      aria-hidden="true"
    >
      <circle cx="32" cy="32" r="29" stroke="#d9a05b" strokeWidth="2.5" />
      <path
        d="M16 44C16 33.5 23.2 26 32 26C40.8 26 48 33.5 48 44"
        stroke="#f4efe8"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="24" cy="21" r="4" stroke="#f4efe8" strokeWidth="2" />
      <circle cx="32" cy="17" r="4.5" fill="#d9a05b" />
      <circle cx="40" cy="21" r="4" stroke="#f4efe8" strokeWidth="2" />
      <line x1="14" y1="48" x2="50" y2="48" stroke="#d9a05b" strokeWidth="2" />
    </svg>
  );
}

export default function App() {
  const [game, setGame] = useState<GameState>(() =>
    createInitialGameState('title'),
  );
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('wall');
  const [dockOpen, setDockOpen] = useState(true);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [chronicleOpen, setChronicleOpen] = useState(false);
  const [chronicleTab, setChronicleTab] = useState<'chronicle' | 'runs'>('chronicle');
  const [hoveredCitizenId, setHoveredCitizenId] = useState<string | null>(null);
  const [lastEndingTitle, setLastEndingTitle] = useState<string | null>(() =>
    loadBestEnding(),
  );
  const [savedRun, setSavedRun] = useState<GameState | null>(() =>
    loadActiveRun(),
  );
  const [runArchive, setRunArchive] = useState<SavedRunRecord[]>(() =>
    loadRunArchive(),
  );
  const [debatingCitizenId, setDebatingCitizenId] = useState<string | null>(null);
  const [speakingCitizenId, setSpeakingCitizenId] = useState<string | null>(null);
  const [debateError, setDebateError] = useState<string | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);
  const [lang, setLang] = useState<LangCode>(() => detectInitialLang());
  const [dynTrans, setDynTrans] = useState<Record<string, string>>({});
  const [translating, setTranslating] = useState(false);
  const [shareStatus, setShareStatus] = useState<'idle' | 'copied' | 'shared'>(
    'idle',
  );

  const MAX_DEBATES_PER_CYCLE = 2;

  const ui = UI_TRANSLATIONS[lang] ?? UI_TRANSLATIONS.en;
  const langMeta = getLangMeta(lang);

  useEffect(() => {
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      // ignore storage errors
    }
    document.documentElement.lang = lang;
    document.documentElement.dir = langMeta.dir;
    document.title = `${ui.title}: ${ui.subtitle}`;
  }, [lang, langMeta.dir, ui.title, ui.subtitle]);

  const handleShare = useCallback(async () => {
    const url = window.location.href;
    const data = {
      title: `${ui.title}: ${ui.subtitle}`,
      text: ui.tagline,
      url,
    };

    try {
      if (navigator.share) {
        await navigator.share(data);
        setShareStatus('shared');
      } else {
        await navigator.clipboard.writeText(url);
        setShareStatus('copied');
      }
      window.setTimeout(() => setShareStatus('idle'), 2200);
    } catch (error) {
      if ((error as DOMException).name !== 'AbortError') {
        setShareStatus('idle');
      }
    }
  }, [ui.subtitle, ui.tagline, ui.title]);

  const tr = useCallback(
    (key: string, fallback: string) => {
      if (lang === 'en') return fallback;
      return dynTrans[`${lang}:${key}`] ?? fallback;
    },
    [lang, dynTrans],
  );

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<WallOfFacesScene | null>(null);
  const voteTimerRef = useRef<number | null>(null);
  const speakingTimerRef = useRef<number | null>(null);
  const archivedEndingKeyRef = useRef<string | null>(null);

  const activeProposal: Proposal | null = useMemo(() => {
    return (
      game.proposalPool.find((p) => p.id === game.selectedProposalId) ??
      game.proposalPool[0] ??
      null
    );
  }, [game.proposalPool, game.selectedProposalId]);

  const predictedVotes = useMemo(() => {
    const out: Record<string, VoteChoice> = {};
    for (const c of game.citizens) {
      out[c.id] = getPredictedVote(
        c,
        activeProposal,
        game.economy,
        game.ubiTarget,
        game.promisedFactions,
      );
    }
    return out;
  }, [game.citizens, activeProposal, game.economy, game.ubiTarget, game.promisedFactions]);

  const yesPreview = useMemo(() => {
    let yes = 1; // citizen #13 (the player)
    for (const c of game.citizens) {
      if (predictedVotes[c.id] === 'yes') yes++;
    }
    return yes;
  }, [game.citizens, predictedVotes]);

  const selectedCitizen: Citizen | null = useMemo(() => {
    return (
      game.citizens.find((c) => c.id === game.selectedCitizenId) ?? null
    );
  }, [game.citizens, game.selectedCitizenId]);

  const hoveredCitizen: Citizen | null = useMemo(() => {
    return game.citizens.find((c) => c.id === hoveredCitizenId) ?? null;
  }, [game.citizens, hoveredCitizenId]);

  // Automatic live narrative localization via /api/translate when lang !== 'en'
  const requestedKeysRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (lang === 'en') return;
    const payload: Record<string, string> = {};

    const add = (k: string, v?: string) => {
      if (!v) return;
      const fullKey = `${lang}:${k}`;
      if (dynTrans[fullKey] || requestedKeysRef.current.has(fullKey)) return;
      payload[k] = v;
    };

    if (game.activeDilemma && game.phase === 'dilemma') {
      const d = game.activeDilemma;
      add(`dil_t_${d.id}`, d.title);
      add(`dil_sub_${d.id}`, d.subtitle);
      add(`dil_b_${d.id}`, d.body);
      for (const ch of d.choices) {
        add(`dil_c_${d.id}_${ch.id}_l`, ch.label);
        add(`dil_c_${d.id}_${ch.id}_d`, ch.description);
      }
    }

    for (const p of game.proposalPool) {
      add(`prop_t_${p.id}`, p.title);
      add(`prop_s_${p.id}`, p.summary);
    }

    if (selectedCitizen) {
      const c = selectedCitizen;
      add(`arch_${c.id}`, c.archetype);
      add(`fac_${c.faction}`, c.faction);
      add(`bio_${c.id}`, c.bio);
      add(`prio_${c.id}`, c.priority);
      add(`hint_${c.id}`, c.quotes.priorityHint);
      add(`react_${c.id}_${c.reactionPulse}`, c.lastReaction);
    }

    if (hoveredCitizen) {
      add(`arch_${hoveredCitizen.id}`, hoveredCitizen.archetype);
    }

    if (game.resolutionMessage && game.phase === 'resolution') {
      add(`res_${game.cycle}_${game.passedLawsCount}`, game.resolutionMessage);
    }

    if (game.ending && game.screen === 'ending') {
      add(`end_sum_${game.ending.id}`, game.ending.summary);
    }

    if (chronicleOpen && chronicleTab === 'chronicle') {
      game.chronicle.slice(0, 15).forEach((entry, idx) => {
        const keyBase = `chr_${entry.cycle}_${entry.kind}_${game.chronicle.length - idx}`;
        add(`${keyBase}_t`, entry.title);
        add(`${keyBase}_o`, entry.outcome);
      });
    }

    const keys = Object.keys(payload);
    if (keys.length === 0) return;

    for (const k of keys) {
      requestedKeysRef.current.add(`${lang}:${k}`);
    }

    let cancelled = false;
    setTranslating(true);
    fetch('/api/translate', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({targetLang: lang, items: payload}),
    })
      .then((r) => r.json())
      .then((json) => {
        if (cancelled || !json?.translations) return;
        setDynTrans((prev) => {
          const next = {...prev};
          for (const [k, val] of Object.entries(
            json.translations as Record<string, string>,
          )) {
            if (typeof val === 'string') {
              next[`${lang}:${k}`] = val;
            }
          }
          return next;
        });
      })
      .catch(() => {
        for (const k of keys) {
          requestedKeysRef.current.delete(`${lang}:${k}`);
        }
      })
      .finally(() => {
        if (!cancelled) setTranslating(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    lang,
    game.phase,
    game.screen,
    game.cycle,
    game.activeDilemma,
    game.proposalPool,
    game.resolutionMessage,
    game.passedLawsCount,
    game.ending,
    game.chronicle,
    chronicleOpen,
    chronicleTab,
    selectedCitizen,
    hoveredCitizen,
    dynTrans,
  ]);

  // Ref-bridged callbacks so Three.js scene mounts strictly once
  const clickCallbackRef = useRef<(id: string) => void>(() => {});
  clickCallbackRef.current = (citizenId: string) => {
    setGame((prev) => {
      if (prev.screen !== 'playing') return prev;
      const target = prev.citizens.find((c) => c.id === citizenId);
      if (target) {
        rbuiAudio.playCitizenVoice(target.appearance.voiceFreq, target.mood);
      }
      return {...prev, selectedCitizenId: citizenId};
    });
    setCameraPreset('citizen');
    setArchiveOpen(false);
    setChronicleOpen(false);
  };

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    try {
      const scene = new WallOfFacesScene(
        mount,
        {
          screen: game.screen,
          citizens: game.citizens,
          economy: game.economy,
          selectedCitizenId: game.selectedCitizenId,
          speakingCitizenId,
          thinkingCitizenId: debatingCitizenId,
          cameraPreset,
          predictedVotes,
          showVoteColors: game.phase === 'deliberation' || game.phase === 'voting',
          inspectorOpen: Boolean(game.selectedCitizenId),
        },
        {
          onCitizenClick: (id) => clickCallbackRef.current(id),
          onCitizenHover: (id) => setHoveredCitizenId(id),
        },
      );
      sceneRef.current = scene;
      return () => {
        scene.dispose();
        sceneRef.current = null;
      };
    } catch (err) {
      console.error('WebGL initialization failed, switching to 2D wall fallback:', err);
      setWebglUnavailable(true);
      return undefined;
    }
    // Mount WebGL canvas once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push lightweight state snapshots to Three.js without re-creating canvas
  useEffect(() => {
    sceneRef.current?.applySnapshot({
      screen: game.screen,
      citizens: game.citizens,
      economy: game.economy,
      selectedCitizenId: game.selectedCitizenId,
      speakingCitizenId,
      thinkingCitizenId: debatingCitizenId,
      cameraPreset,
      predictedVotes,
      showVoteColors:
        game.screen === 'playing' &&
        (game.phase === 'deliberation' || game.phase === 'voting'),
      inspectorOpen: Boolean(game.selectedCitizenId && !archiveOpen),
    });
  }, [game, cameraPreset, predictedVotes, archiveOpen, speakingCitizenId, debatingCitizenId]);

  useEffect(() => {
    rbuiAudio.setMuted(game.muted);
  }, [game.muted]);

  // Local auto-save during active runs & automatic archive on endings
  useEffect(() => {
    if (game.screen === 'playing' || game.screen === 'paused') {
      saveActiveRun(game);
      setSavedRun(game);
    } else if (game.screen === 'ending' && game.ending) {
      const endingKey = `${game.ending.id}:${game.cycle}:${game.passedLawsCount}:${game.chronicle.length}`;
      if (archivedEndingKeyRef.current !== endingKey) {
        archivedEndingKeyRef.current = endingKey;
        clearActiveRun();
        setSavedRun(null);
        setRunArchive(appendRunArchive(game));
      }
    }
  }, [game]);

  const startGame = useCallback(() => {
    rbuiAudio.playSelect();
    if (voteTimerRef.current) {
      window.clearInterval(voteTimerRef.current);
      voteTimerRef.current = null;
    }
    if (speakingTimerRef.current) {
      window.clearTimeout(speakingTimerRef.current);
      speakingTimerRef.current = null;
    }
    archivedEndingKeyRef.current = null;
    clearActiveRun();
    const fresh = createInitialGameState('playing');
    fresh.muted = game.muted;
    setGame(fresh);
    setSavedRun(fresh);
    setDebatingCitizenId(null);
    setSpeakingCitizenId(null);
    setDebateError(null);
    setCameraPreset('wall');
    setDockOpen(true);
    setArchiveOpen(false);
    setChronicleOpen(false);
  }, [game.muted]);

  const continueGame = useCallback(() => {
    const resumeTarget = savedRun ?? loadActiveRun();
    if (!resumeTarget) {
      startGame();
      return;
    }
    rbuiAudio.playSelect();
    archivedEndingKeyRef.current = null;
    setGame({
      ...resumeTarget,
      screen: 'playing',
      muted: game.muted,
      selectedCitizenId: null,
    });
    setDebatingCitizenId(null);
    setSpeakingCitizenId(null);
    setDebateError(null);
    setCameraPreset('wall');
    setDockOpen(true);
    setArchiveOpen(false);
    setChronicleOpen(false);
  }, [savedRun, game.muted, startGame]);

  const togglePause = useCallback(() => {
    setGame((prev) => {
      if (prev.screen === 'playing') return {...prev, screen: 'paused'};
      if (prev.screen === 'paused') return {...prev, screen: 'playing'};
      return prev;
    });
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (game.screen === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        startGame();
        return;
      }
      if (e.code === 'Escape') {
        if (archiveOpen) {
          setArchiveOpen(false);
        } else if (chronicleOpen) {
          setChronicleOpen(false);
        } else if (game.selectedCitizenId) {
          setGame((p) => ({...p, selectedCitizenId: null}));
          setCameraPreset('wall');
        } else if (game.screen === 'playing' || game.screen === 'paused') {
          togglePause();
        }
        return;
      }
      if (e.code === 'KeyH' && game.screen === 'playing') {
        setDockOpen((d) => !d);
      } else if (e.code === 'KeyM') {
        setGame((p) => ({...p, muted: !p.muted}));
      } else if (game.screen === 'playing') {
        if (e.code === 'Digit1') {
          setCameraPreset('wall');
          setGame((p) => ({...p, selectedCitizenId: null}));
        } else if (e.code === 'Digit2') {
          setCameraPreset('walk');
          setGame((p) => ({...p, selectedCitizenId: null}));
        } else if (e.code === 'Digit3') {
          setCameraPreset('overview');
          setGame((p) => ({...p, selectedCitizenId: null}));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [game.screen, game.selectedCitizenId, archiveOpen, chronicleOpen, startGame, togglePause]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (voteTimerRef.current) window.clearInterval(voteTimerRef.current);
      if (speakingTimerRef.current) window.clearTimeout(speakingTimerRef.current);
    };
  }, []);

  const handleDilemmaChoice = (choice: DilemmaChoice) => {
    rbuiAudio.playSelect();
    sceneRef.current?.triggerCameraImpulse(0.14);

    setGame((prev) => {
      if (!prev.activeDilemma) return prev;
      const {economy, citizens} = applyEffects(
        prev.economy,
        prev.citizens,
        choice.effects,
        choice.factionMood,
      );
      const nextBailouts = prev.corporateBailouts + (choice.corporateDelta ?? 0);
      const entry = {
        cycle: prev.cycle,
        year: prev.year,
        kind: 'dilemma' as const,
        title: prev.activeDilemma.title,
        outcome: `${choice.label} — ${choice.reactionNote}`,
        impactTone:
          (choice.effects.dignityDelta ?? 0) >= 4
            ? ('positive' as const)
            : (choice.effects.corporatePowerDelta ?? 0) >= 12 ||
                (choice.effects.cohesionDelta ?? 0) <= -6
              ? ('warning' as const)
              : ('neutral' as const),
      };

      const ending = checkEnding({
        cycle: prev.cycle,
        maxCycles: prev.maxCycles,
        economy,
        citizens,
        corporateBailouts: nextBailouts,
      });
      if (ending) {
        rbuiAudio.playEnding(ending.tone);
        saveBestEnding(ending.title);
        setLastEndingTitle(ending.title);
        return {
          ...prev,
          prevEconomy: prev.economy,
          economy,
          citizens,
          corporateBailouts: nextBailouts,
          chronicle: [entry, ...prev.chronicle],
          ending,
          screen: 'ending',
        };
      }

      return {
        ...prev,
        prevEconomy: prev.economy,
        economy,
        citizens,
        corporateBailouts: nextBailouts,
        phase: 'deliberation',
        resolutionMessage: choice.reactionNote,
        chronicle: [entry, ...prev.chronicle],
      };
    });
  };

  const handleListen = (citizenId: string) => {
    setGame((prev) => {
      const nextCitizens = prev.citizens.map((c) => {
        if (c.id !== citizenId || c.listenedThisCycle) return c;
        rbuiAudio.playCitizenVoice(c.appearance.voiceFreq, c.mood);
        return {
          ...c,
          listenedThisCycle: true,
          trust: Math.min(100, c.trust + 4),
          mood: Math.min(100, c.mood + 2),
          lastReaction: c.quotes.priorityHint,
          reactionPulse: Date.now(),
          reactionKind: 'nod' as const,
        };
      });
      return {...prev, citizens: nextCitizens};
    });
  };

  const handlePersuade = (citizenId: string) => {
    setGame((prev) => {
      if (prev.influence < 1) return prev;
      const target = prev.citizens.find((c) => c.id === citizenId);
      if (!target || target.persuadedThisCycle) return prev;

      const successChance = 0.62 + target.trust * 0.0032;
      const success = Math.random() <= successChance || target.trust >= 58;
      if (success) {
        rbuiAudio.playPersuadeSuccess();
      } else {
        rbuiAudio.playPersuadeResist();
      }

      const nextCitizens = prev.citizens.map((c) => {
        if (c.id !== citizenId) return c;
        return {
          ...c,
          persuadedThisCycle: success,
          trust: Math.max(8, Math.min(100, c.trust + (success ? 6 : -2))),
          mood: Math.max(5, Math.min(100, c.mood + (success ? 4 : -1))),
          lastReaction: success ? c.quotes.persuaded : c.quotes.resisted,
          reactionPulse: Date.now(),
          reactionKind: success ? ('nod' as const) : ('shake' as const),
        };
      });

      return {
        ...prev,
        influence: prev.influence - 1,
        citizens: nextCitizens,
        chronicle: [
          {
            cycle: prev.cycle,
            year: prev.year,
            kind: 'persuasion',
            title: `Spoke with ${target.name}`,
            outcome: success
              ? 'Won their support for the current motion.'
              : 'Remains skeptical for now.',
            impactTone: success ? 'positive' : 'neutral',
          },
          ...prev.chronicle,
        ],
      };
    });
  };

  const handleConcede = (citizenId: string) => {
    setGame((prev) => {
      if (prev.influence < 1) return prev;
      const target = prev.citizens.find((c) => c.id === citizenId);
      if (!target || target.concededThisCycle) return prev;
      rbuiAudio.playPersuadeSuccess();
      const promised = prev.promisedFactions.includes(target.faction)
        ? prev.promisedFactions
        : [...prev.promisedFactions, target.faction];
      const nextCitizens = prev.citizens.map((c) => {
        if (c.faction !== target.faction) return c;
        return {
          ...c,
          concededThisCycle: c.id === citizenId || c.concededThisCycle,
          trust: Math.min(100, c.trust + 7),
          mood: Math.min(100, c.mood + 5),
          lastReaction: c.quotes.relieved,
          reactionPulse: Date.now(),
          reactionKind: 'cheer' as const,
        };
      });
      return {
        ...prev,
        influence: prev.influence - 1,
        promisedFactions: promised,
        citizens: nextCitizens,
        economy: {
          ...prev.economy,
          dignity: Math.min(100, prev.economy.dignity + 2),
          cohesion: Math.min(100, prev.economy.cohesion + 2),
        },
      };
    });
  };

  const clearDebateError = useCallback(() => setDebateError(null), []);

  const handleSendDebate = useCallback(
    async (citizenId: string, argument: string): Promise<boolean> => {
      const target = game.citizens.find((c) => c.id === citizenId);
      if (!target || !activeProposal || debatingCitizenId) return false;
      const cyclePlayerTurns = (game.debateHistory[citizenId] ?? []).filter(
        (t) => t.cycle === game.cycle && t.speaker === 'player',
      ).length;
      if (cyclePlayerTurns >= MAX_DEBATES_PER_CYCLE) {
        setDebateError(ui.debateCapReached);
        return false;
      }
      setDebatingCitizenId(citizenId);
      setDebateError(null);

      const priorHistory = (game.debateHistory[citizenId] ?? []).slice(-6);
      const predicted = predictedVotes[citizenId] ?? 'abstain';

      try {
        const res = await fetch('/api/citizen-debate', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            citizen: {
              id: target.id,
              name: target.name,
              age: target.age,
              archetype: target.archetype,
              faction: target.faction,
              bio: target.bio,
              priority: target.priority,
              mood: target.mood,
              trust: target.trust,
              ubiWeight: target.ubiWeight,
              taxWeight: target.taxWeight,
              fiscalWeight: target.fiscalWeight,
              communityWeight: target.communityWeight,
              techWeight: target.techWeight,
              predictedVote: predicted,
            },
            proposal: {
              title: activeProposal.title,
              summary: activeProposal.summary,
              isUbiSlider: activeProposal.isUbiSlider,
            },
            economy: game.economy,
            ubiTarget: game.ubiTarget,
            argument,
            history: priorHistory.map((m) => ({
              speaker: m.speaker,
              text: m.text,
            })),
            language: lang,
            recentDilemma: game.activeDilemma
              ? `${game.activeDilemma.title}: ${game.activeDilemma.subtitle}`
              : '',
          }),
        });

        const data = (await res.json()) as {
          error?: string;
          reply?: string;
          trustDelta?: number;
          moodDelta?: number;
          persuaded?: boolean;
          reactionKind?: 'nod' | 'shake' | 'cheer' | 'sigh';
          shiftNote?: string;
        };

        if (!res.ok || !data.reply) {
          setDebateError(
            data.error || 'Could not reach the citizen. Please try again.',
          );
          return false;
        }

        const trustDelta = data.trustDelta ?? 0;
        const moodDelta = data.moodDelta ?? 0;
        const won = Boolean(data.persuaded);
        const reactionKind =
          data.reactionKind ??
          (won ? 'nod' : trustDelta < 0 ? 'shake' : 'nod');

        if (won || trustDelta > 0) {
          rbuiAudio.playPersuadeSuccess();
        } else if (trustDelta < 0) {
          rbuiAudio.playPersuadeResist();
        } else {
          rbuiAudio.playCitizenVoice(target.appearance.voiceFreq, target.mood);
        }

        const playerTurn: DebateTurn = {
          speaker: 'player',
          text: argument,
          cycle: game.cycle,
        };
        const citizenTurn: DebateTurn = {
          speaker: 'citizen',
          text: data.reply,
          cycle: game.cycle,
          trustDelta,
          moodDelta,
          persuaded: won,
          shiftNote: data.shiftNote,
        };

        setSpeakingCitizenId(citizenId);
        if (speakingTimerRef.current) {
          window.clearTimeout(speakingTimerRef.current);
        }
        speakingTimerRef.current = window.setTimeout(() => {
          setSpeakingCitizenId((cur) => (cur === citizenId ? null : cur));
        }, 3200);

        setGame((prev) => {
          const prevTurns = prev.debateHistory[citizenId] ?? [];
          const nextCitizens = prev.citizens.map((c) => {
            if (c.id !== citizenId) return c;
            return {
              ...c,
              trust: Math.max(8, Math.min(100, c.trust + trustDelta)),
              mood: Math.max(5, Math.min(100, c.mood + moodDelta)),
              persuadedThisCycle: won || c.persuadedThisCycle,
              lastReaction: data.reply!,
              reactionPulse: Date.now(),
              reactionKind,
            };
          });
          return {
            ...prev,
            citizens: nextCitizens,
            debateHistory: {
              ...prev.debateHistory,
              [citizenId]: [...prevTurns, playerTurn, citizenTurn].slice(-24),
            },
            debatesHeld: (prev.debatesHeld ?? 0) + 1,
            chronicle: [
              {
                cycle: prev.cycle,
                year: prev.year,
                kind: 'persuasion',
                title: `Debated with ${target.name}`,
                outcome: data.shiftNote || data.reply!,
                impactTone: won || trustDelta > 0
                  ? 'positive'
                  : trustDelta < 0
                    ? 'warning'
                    : 'neutral',
              },
              ...prev.chronicle,
            ],
          };
        });
        return true;
      } catch (err) {
        setDebateError(
          err instanceof Error
            ? err.message
            : 'Network error during debate. Please try again.',
        );
        return false;
      } finally {
        setDebatingCitizenId(null);
      }
    },
    [
      game.citizens,
      game.debateHistory,
      game.economy,
      game.ubiTarget,
      game.activeDilemma,
      game.cycle,
      activeProposal,
      debatingCitizenId,
      predictedVotes,
      lang,
    ],
  );

  const handleCallVote = () => {
    if (!activeProposal || game.phase !== 'deliberation') return;
    rbuiAudio.playSelect();
    setCameraPreset('wall');

    const result = resolveVote(
      game.citizens,
      activeProposal,
      game.economy,
      game.ubiTarget,
      'yes',
      game.promisedFactions,
    );

    setGame((prev) => ({
      ...prev,
      phase: 'voting',
      selectedCitizenId: null,
      voteResult: result,
      votingRevealCount: 0,
      citizens: prev.citizens.map((c) => ({...c, lastVote: null})),
    }));

    // Sequential theatrical ballot reveal across the 12 faces on the 3D wall
    let idx = 0;
    if (voteTimerRef.current) window.clearInterval(voteTimerRef.current);
    voteTimerRef.current = window.setInterval(() => {
      idx += 1;
      setGame((prev) => {
        if (!prev.voteResult) return prev;
        const citizen = prev.citizens[idx - 1];
        if (!citizen) return prev;
        const ballot = prev.voteResult.ballots[citizen.id];
        rbuiAudio.playBallotTick(ballot, idx);

        const nextCitizens = prev.citizens.map((c) =>
          c.id === citizen.id
            ? {
                ...c,
                lastVote: ballot,
                reactionPulse: Date.now(),
                reactionKind:
                  ballot === 'yes'
                    ? ('nod' as const)
                    : ballot === 'no'
                      ? ('shake' as const)
                      : ('none' as const),
              }
            : c,
        );
        return {
          ...prev,
          votingRevealCount: idx,
          citizens: nextCitizens,
        };
      });

      if (idx >= game.citizens.length) {
        if (voteTimerRef.current) {
          window.clearInterval(voteTimerRef.current);
          voteTimerRef.current = null;
        }
        window.setTimeout(() => {
          finalizeVote(activeProposal, result);
        }, 520);
      }
    }, 150);
  };

  const finalizeVote = (
    proposal: Proposal,
    result: NonNullable<GameState['voteResult']>,
  ) => {
    setGame((prev) => {
      let economy = prev.economy;
      let citizens = prev.citizens;
      let message = '';
      let passedCount = prev.passedLawsCount;

      if (result.passed) {
        passedCount += 1;
        rbuiAudio.playVotePassed();
        sceneRef.current?.triggerCameraImpulse(0.2);

        if (proposal.isUbiSlider) {
          const delta = prev.ubiTarget - economy.ubiMonthly;
          const up = delta > 0;
          const applied = applyEffects(economy, citizens, {
            ubiDelta: delta,
            inflationDelta: up ? Math.min(3.5, delta / 140) : Math.max(-2.6, delta / 160),
            treasuryDelta: up ? -Math.round(delta * 0.08) : Math.round(Math.abs(delta) * 0.08),
            dignityDelta: up ? Math.round(delta / 36) : Math.round(delta / 42),
            cohesionDelta: up ? Math.round(delta / 55) : Math.round(delta / 48),
            moodDelta: up ? Math.round(delta / 38) : Math.round(delta / 32),
          });
          economy = applied.economy;
          citizens = applied.citizens;
          message = `Passed (${result.yesCount}–${result.noCount}): Basic income set to $${prev.ubiTarget.toLocaleString()}/month.`;
        } else {
          const applied = applyEffects(economy, citizens, proposal.effects);
          economy = applied.economy;
          citizens = applied.citizens;
          message = `Passed (${result.yesCount}–${result.noCount}): ${proposal.title} enacted across the community.`;
        }
      } else {
        rbuiAudio.playVoteFailed();
        sceneRef.current?.triggerCameraImpulse(0.12);
        citizens = citizens.map((c) => ({
          ...c,
          mood: Math.max(5, c.mood - 2),
          lastReaction: getMoodQuote(c),
          reactionPulse: Date.now(),
          reactionKind: 'sigh',
        }));
        message = `Defeated (${result.yesCount}–${result.noCount}): The wall could not reach majority on ${proposal.title}.`;
      }

      const entry = {
        cycle: prev.cycle,
        year: prev.year,
        kind: 'vote' as const,
        title: result.proposalTitle,
        outcome: message,
        impactTone: result.passed ? ('positive' as const) : ('warning' as const),
      };

      const ending = checkEnding({
        cycle: prev.cycle,
        maxCycles: prev.maxCycles,
        economy,
        citizens,
        corporateBailouts: prev.corporateBailouts,
      });
      if (ending) {
        rbuiAudio.playEnding(ending.tone);
        saveBestEnding(ending.title);
        setLastEndingTitle(ending.title);
        return {
          ...prev,
          prevEconomy: prev.economy,
          economy,
          citizens,
          passedLawsCount: passedCount,
          resolutionMessage: message,
          chronicle: [entry, ...prev.chronicle],
          ending,
          screen: 'ending',
        };
      }

      return {
        ...prev,
        prevEconomy: prev.economy,
        economy,
        citizens,
        passedLawsCount: passedCount,
        phase: 'resolution',
        resolutionMessage: message,
        chronicle: [entry, ...prev.chronicle],
      };
    });
  };

  const handleNextCycle = () => {
    rbuiAudio.playSelect();
    setGame((prev) => {
      const nextCycle = prev.cycle + 1;
      const nextYear = 2031 + Math.floor((nextCycle - 1) / 3);
      const ticked = computeMacroTick(prev.economy, prev.citizens);
      const ending = checkEnding({
        cycle: nextCycle,
        maxCycles: prev.maxCycles,
        economy: ticked.economy,
        citizens: ticked.citizens,
        corporateBailouts: prev.corporateBailouts,
      });
      if (ending) {
        rbuiAudio.playEnding(ending.tone);
        saveBestEnding(ending.title);
        setLastEndingTitle(ending.title);
        return {
          ...prev,
          cycle: nextCycle,
          year: nextYear,
          prevEconomy: prev.economy,
          economy: ticked.economy,
          citizens: ticked.citizens,
          ending,
          screen: 'ending',
        };
      }

      const nextDilemma = pickNextDilemma(prev.usedDilemmaIds);
      const nextPool = pickProposalPool(nextCycle);
      const maxInf = computeMaxInfluence(ticked.economy);

      return {
        ...prev,
        cycle: nextCycle,
        year: nextYear,
        phase: 'dilemma',
        influence: maxInf,
        maxInfluence: maxInf,
        prevEconomy: prev.economy,
        economy: ticked.economy,
        citizens: ticked.citizens.map((c) => ({...c, lastVote: null})),
        activeDilemma: nextDilemma,
        usedDilemmaIds: [...prev.usedDilemmaIds, nextDilemma.id],
        proposalPool: nextPool,
        selectedProposalId: nextPool[0].id,
        ubiTarget: ticked.economy.ubiMonthly,
        voteResult: null,
        votingRevealCount: 0,
        promisedFactions: [],
        resolutionMessage: '',
      };
    });
  };

  const eco = game.economy;
  const prevEco = game.prevEconomy;

  return (
    <div className="relative w-screen h-screen overflow-hidden select-none bg-[#1c1916]">
      {/* Isolated Three.js WebGL Viewport (or playable 2D fallback if WebGL fails) */}
      <div
        ref={canvasMountRef}
        className={`absolute inset-0 w-full h-full z-0 ${webglUnavailable ? 'hidden' : ''}`}
      />
      {webglUnavailable && (
        <div
          dir={langMeta.dir}
          className="absolute inset-0 z-0 bg-gradient-to-b from-[#2c251f] via-[#211c17] to-[#171411] overflow-y-auto rbui-scroll pt-28 pb-36 px-4 md:px-8"
        >
          <p className="text-center text-xs text-[#cbbda9] mb-4 max-w-lg mx-auto">
            {ui.webglFallbackNotice}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 max-w-4xl mx-auto">
            {game.citizens.map((c) => {
              const stance = predictedVotes[c.id] ?? 'abstain';
              const isSel = game.selectedCitizenId === c.id;
              return (
                <button
                  key={c.id}
                  onClick={() => clickCallbackRef.current(c.id)}
                  className={`text-start p-3 rounded-xl border transition-colors cursor-pointer bg-[#25201b]/90 ${
                    isSel
                      ? 'border-[#d9a05b]'
                      : 'border-[#f4efe8]/14 hover:border-[#d9a05b]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{backgroundColor: c.appearance.outfitColor}}
                    />
                    <span
                      className={`text-[10px] font-medium ${
                        stance === 'yes'
                          ? 'text-[#6ad0a0]'
                          : stance === 'no'
                            ? 'text-[#ef897a]'
                            : 'text-[#ecc078]'
                      }`}
                    >
                      {stance === 'yes' ? ui.yes : stance === 'no' ? ui.no : ui.undecided}
                    </span>
                  </div>
                  <p className="font-display text-sm text-[#f4efe8] mt-1.5 truncate">
                    {c.name}
                  </p>
                  <p className="text-[11px] text-[#cbbda9] truncate">
                    {tr(`arch_${c.id}`, c.archetype)}
                  </p>
                  <p className="text-[10px] font-mono-num text-[#a89b89] mt-1">
                    {ui.mood} {c.mood} · {ui.trust} {c.trust}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* TITLE SCREEN — Floating editorial lockup over calm negative space */}
      {game.screen === 'title' && (
        <div
          dir={langMeta.dir}
          className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-8 md:p-12"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="max-w-lg pointer-events-auto bg-[#1b1814]/82 border border-[#f4efe8]/14 rounded-2xl p-7 shadow-2xl">
              <div className="flex items-center gap-3.5 mb-3">
                <RbuiEmblem className="w-11 h-11 shrink-0" />
                <div>
                  <h1 className="font-display text-5xl font-semibold tracking-tight leading-none text-[#f6f1e8]">
                    {ui.title}
                  </h1>
                  <p className="font-display italic text-lg text-[#e0b270] leading-tight mt-0.5">
                    {ui.subtitle}
                  </p>
                </div>
              </div>
              <p className="text-sm text-[#e6ddd0] leading-relaxed mt-3 max-w-md">
                {ui.tagline}
              </p>
              <div className="flex flex-wrap items-center gap-3 mt-6">
                {savedRun && (
                  <button
                    onClick={continueGame}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#d9a05b] text-[#1c1916] font-semibold text-sm hover:bg-[#e7b476] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Play className="w-4 h-4" />
                    {ui.continueAssembly}
                  </button>
                )}
                <button
                  onClick={startGame}
                  className={
                    savedRun
                      ? 'inline-flex items-center gap-2 px-4 py-3 rounded-lg border border-[#d9a05b]/45 text-[#e6ddd0] text-sm font-medium hover:bg-[#d9a05b]/12 transition-colors cursor-pointer whitespace-nowrap'
                      : 'inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#d9a05b] text-[#1c1916] font-semibold text-sm hover:bg-[#e7b476] transition-colors cursor-pointer whitespace-nowrap'
                  }
                >
                  {savedRun ? ui.newAssembly : ui.startGame}
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setArchiveOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-lg border border-[#f4efe8]/22 text-[#f4efe8] text-sm font-medium hover:bg-[#f4efe8]/10 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileText className="w-4 h-4" />
                  {ui.policyArchive}
                </button>
                <button
                  onClick={handleShare}
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-lg border border-[#f4efe8]/22 text-[#f4efe8] text-sm font-medium hover:bg-[#f4efe8]/10 transition-colors cursor-pointer whitespace-nowrap"
                  aria-label="Share RBUI"
                >
                  {shareStatus === 'copied' ? (
                    <Check className="w-4 h-4 text-[#6ad0a0]" />
                  ) : (
                    <Share2 className="w-4 h-4" />
                  )}
                  {shareStatus === 'copied'
                    ? 'Link copied'
                    : shareStatus === 'shared'
                      ? 'Shared'
                      : 'Share'}
                </button>
              </div>
              {savedRun && (
                <p className="text-xs text-[#cbbda9] mt-3 font-mono-num">
                  {ui.savedAutoNote} · {ui.cycle} {savedRun.cycle}/{savedRun.maxCycles} · {savedRun.year}
                </p>
              )}
              {lastEndingTitle && (
                <div className="flex items-center justify-between gap-3 text-xs text-[#cbbda9] mt-3 pt-3 border-t border-[#f4efe8]/12">
                  <span>
                    {ui.previousOutcome}:{' '}
                    <span className="text-[#e6ddd0]">{lastEndingTitle}</span>
                  </span>
                  {runArchive.length > 0 && (
                    <button
                      onClick={() => {
                        setChronicleTab('runs');
                        setArchiveOpen(false);
                        setChronicleOpen(true);
                      }}
                      className="font-mono-num text-[#d9a05b] hover:text-[#ecc078] underline underline-offset-2 cursor-pointer"
                    >
                      {runArchive.length} {ui.viewRuns}
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="pointer-events-auto">
              <LanguageSelector lang={lang} onChange={setLang} />
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-[#1f1a15] bg-[#f4efe8]/84 px-4 py-2 rounded-lg max-w-fit">
            <span>{ui.controlsHint}</span>
          </div>
        </div>
      )}

      {/* ACTIVE GAME HUD — Perimeter strips leaving >= 80% center unobstructed */}
      {game.screen === 'playing' && (
        <>
          {/* Top Perimeter Strip */}
          <header
            dir={langMeta.dir}
            className="pointer-events-none fixed top-0 left-0 right-0 z-20 flex items-start justify-between gap-3 p-3.5"
          >
            {/* Cycle & Identity */}
            <div className="pointer-events-auto flex items-center gap-3 bg-[#1c1916]/90 border border-[#f4efe8]/14 rounded-xl px-3.5 py-2 shadow-lg">
              <RbuiEmblem className="w-6 h-6 shrink-0" />
              <div className="leading-tight">
                <div className="flex items-center gap-2 text-xs text-[#f4efe8] font-semibold">
                  <span className="font-display text-sm tracking-tight">
                    {ui.title}
                  </span>
                  <span className="text-[#a89b89]" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono-num">
                    {ui.cycle} {game.cycle}/{game.maxCycles}
                  </span>
                  <span className="text-[#a89b89]" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono-num text-[#d9a05b]">
                    {game.year}
                  </span>
                </div>
              </div>
            </div>

            {/* Compact Economic Strip (tabular numerals, unboxed separators) */}
            <div className="pointer-events-auto hidden lg:flex items-center gap-4 bg-[#1c1916]/90 border border-[#f4efe8]/14 rounded-xl px-4 py-2 text-xs shadow-lg">
              <div>
                <span className="text-[#a89b89] me-1.5">{ui.treasury}</span>
                <span className="font-mono-num text-[#f4efe8] font-medium">
                  ${eco.treasury}M
                </span>
                <DeltaMark cur={eco.treasury} prev={prevEco.treasury} />
              </div>
              <span className="text-[#f4efe8]/18">|</span>
              <div>
                <span className="text-[#a89b89] me-1.5">{ui.ubi}</span>
                <span className="font-mono-num text-[#e0b270] font-medium">
                  ${eco.ubiMonthly}
                </span>
              </div>
              <span className="text-[#f4efe8]/18">|</span>
              <div>
                <span className="text-[#a89b89] me-1.5">{ui.inflation}</span>
                <span
                  className={`font-mono-num font-medium ${eco.inflation >= 10 ? 'text-[#ef897a]' : 'text-[#f4efe8]'}`}
                >
                  {eco.inflation.toFixed(1)}%
                </span>
                <DeltaMark cur={eco.inflation} prev={prevEco.inflation} invert />
              </div>
              <span className="text-[#f4efe8]/18">|</span>
              <div>
                <span className="text-[#a89b89] me-1.5">{ui.debt}</span>
                <span
                  className={`font-mono-num font-medium ${eco.debt >= 82 ? 'text-[#ef897a]' : 'text-[#f4efe8]'}`}
                >
                  {eco.debt.toFixed(0)}%
                </span>
                <DeltaMark cur={eco.debt} prev={prevEco.debt} invert />
              </div>
              <span className="text-[#f4efe8]/18">|</span>
              <div>
                <span className="text-[#a89b89] me-1.5">{ui.auto}</span>
                <span className="font-mono-num text-[#f4efe8] font-medium">
                  {eco.automation.toFixed(0)}%
                </span>
              </div>
              <span className="text-[#f4efe8]/18">|</span>
              <div>
                <span className="text-[#a89b89] me-1.5">{ui.cohesion}</span>
                <span
                  className={`font-mono-num font-medium ${eco.cohesion <= 34 ? 'text-[#ef897a]' : eco.cohesion >= 68 ? 'text-[#6ad0a0]' : 'text-[#f4efe8]'}`}
                >
                  {eco.cohesion}
                </span>
                <DeltaMark cur={eco.cohesion} prev={prevEco.cohesion} />
              </div>
              <span className="text-[#f4efe8]/18">|</span>
              <div>
                <span className="text-[#a89b89] me-1.5">{ui.dignity}</span>
                <span
                  className={`font-mono-num font-medium ${eco.dignity >= 70 ? 'text-[#6ad0a0]' : 'text-[#f4efe8]'}`}
                >
                  {eco.dignity}
                </span>
                <DeltaMark cur={eco.dignity} prev={prevEco.dignity} />
              </div>
            </div>

            {/* Utility Controls */}
            <div className="pointer-events-auto flex items-center gap-1.5">
              <LanguageSelector lang={lang} onChange={setLang} compact />
              <button
                onClick={() => {
                  setChronicleOpen((o) => !o);
                  setArchiveOpen(false);
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1c1916]/90 border border-[#f4efe8]/14 text-xs text-[#e6ddd0] hover:bg-[#2a2520] transition-colors cursor-pointer whitespace-nowrap"
                title={ui.chronicleTitle}
              >
                <ScrollText className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{ui.log}</span>
              </button>
              <button
                onClick={() => {
                  setArchiveOpen((o) => !o);
                  setChronicleOpen(false);
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1c1916]/90 border border-[#f4efe8]/14 text-xs text-[#e6ddd0] hover:bg-[#2a2520] transition-colors cursor-pointer whitespace-nowrap"
                title={ui.policyArchive}
              >
                <FileText className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{ui.docs}</span>
              </button>
              <button
                onClick={() => setGame((p) => ({...p, muted: !p.muted}))}
                className="p-2 rounded-xl bg-[#1c1916]/90 border border-[#f4efe8]/14 text-[#e6ddd0] hover:bg-[#2a2520] transition-colors cursor-pointer"
                aria-label={game.muted ? 'Unmute audio' : 'Mute audio'}
              >
                {game.muted ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <button
                onClick={togglePause}
                className="p-2 rounded-xl bg-[#1c1916]/90 border border-[#f4efe8]/14 text-[#e6ddd0] hover:bg-[#2a2520] transition-colors cursor-pointer"
                aria-label={ui.paused}
              >
                <Pause className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* Compact Mobile / Tablet Economic Strip */}
          <div
            dir={langMeta.dir}
            className="flex lg:hidden fixed top-[58px] left-3 right-3 z-20 items-center gap-3 overflow-x-auto bg-[#1c1916]/90 border border-[#f4efe8]/14 rounded-xl px-3 py-1.5 text-[11px] shadow-lg whitespace-nowrap"
          >
            <span>
              <span className="text-[#a89b89] me-1">{ui.treasury}</span>
              <span className="font-mono-num text-[#f4efe8]">${eco.treasury}M</span>
            </span>
            <span className="text-[#f4efe8]/18">|</span>
            <span>
              <span className="text-[#a89b89] me-1">{ui.ubi}</span>
              <span className="font-mono-num text-[#e0b270]">${eco.ubiMonthly}</span>
            </span>
            <span className="text-[#f4efe8]/18">|</span>
            <span>
              <span className="text-[#a89b89] me-1">{ui.inflation}</span>
              <span className={`font-mono-num ${eco.inflation >= 10 ? 'text-[#ef897a]' : 'text-[#f4efe8]'}`}>
                {eco.inflation.toFixed(1)}%
              </span>
            </span>
            <span className="text-[#f4efe8]/18">|</span>
            <span>
              <span className="text-[#a89b89] me-1">{ui.debt}</span>
              <span className={`font-mono-num ${eco.debt >= 82 ? 'text-[#ef897a]' : 'text-[#f4efe8]'}`}>
                {eco.debt.toFixed(0)}%
              </span>
            </span>
            <span className="text-[#f4efe8]/18">|</span>
            <span>
              <span className="text-[#a89b89] me-1">{ui.auto}</span>
              <span className="font-mono-num text-[#f4efe8]">{eco.automation.toFixed(0)}%</span>
            </span>
            <span className="text-[#f4efe8]/18">|</span>
            <span>
              <span className="text-[#a89b89] me-1">{ui.cohesion}</span>
              <span className={`font-mono-num ${eco.cohesion <= 34 ? 'text-[#ef897a]' : eco.cohesion >= 68 ? 'text-[#6ad0a0]' : 'text-[#f4efe8]'}`}>
                {eco.cohesion}
              </span>
            </span>
            <span className="text-[#f4efe8]/18">|</span>
            <span>
              <span className="text-[#a89b89] me-1">{ui.dignity}</span>
              <span className={`font-mono-num ${eco.dignity >= 70 ? 'text-[#6ad0a0]' : 'text-[#f4efe8]'}`}>
                {eco.dignity}
              </span>
            </span>
          </div>

          {/* Subtle Hover Name Tooltip (top center under strip) */}
          {hoveredCitizen && !selectedCitizen && (
            <div className="pointer-events-none fixed top-[62px] left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 rounded-lg bg-[#1c1916]/88 border border-[#d9a05b]/40 text-xs text-[#f4efe8] whitespace-nowrap">
              <span className="font-semibold">{hoveredCitizen.name}</span>
              <span className="mx-1.5 text-[#a89b89]">·</span>
              <span className="text-[#cbbda9]">
                {tr(`arch_${hoveredCitizen.id}`, hoveredCitizen.archetype)}
              </span>
              {game.phase === 'deliberation' && (
                <>
                  <span className="mx-1.5 text-[#a89b89]">·</span>
                  <span
                    className={
                      predictedVotes[hoveredCitizen.id] === 'yes'
                        ? 'text-[#6ad0a0]'
                        : predictedVotes[hoveredCitizen.id] === 'no'
                          ? 'text-[#ef897a]'
                          : 'text-[#ecc078]'
                    }
                  >
                    {predictedVotes[hoveredCitizen.id] === 'yes'
                      ? ui.yes
                      : predictedVotes[hoveredCitizen.id] === 'no'
                        ? ui.no
                        : ui.undecided}
                  </span>
                </>
              )}
            </div>
          )}

          {/* Citizen Inspector Slide-Over (Profile + Live Debate) */}
          <CitizenInspector
            citizen={archiveOpen ? null : selectedCitizen}
            proposal={activeProposal}
            predictedVote={
              selectedCitizen
                ? predictedVotes[selectedCitizen.id]
                : 'abstain'
            }
            influence={game.influence}
            canAct={game.phase === 'deliberation'}
            cycle={game.cycle}
            maxDebatesPerCycle={MAX_DEBATES_PER_CYCLE}
            debateTurns={
              selectedCitizen ? game.debateHistory[selectedCitizen.id] ?? [] : []
            }
            debating={
              Boolean(selectedCitizen && debatingCitizenId === selectedCitizen.id)
            }
            debateError={debateError}
            ui={ui}
            tr={tr}
            onClose={() => {
              setGame((p) => ({...p, selectedCitizenId: null}));
              setCameraPreset('wall');
            }}
            onListen={handleListen}
            onPersuade={handlePersuade}
            onConcede={handleConcede}
            onSendDebate={handleSendDebate}
            onClearDebateError={clearDebateError}
          />

          {/* DILEMMA SHEET (Positioned low so citizens remain visible above!) */}
          {game.phase === 'dilemma' && game.activeDilemma && (
            <div
              dir={langMeta.dir}
              className="fixed left-1/2 -translate-x-1/2 bottom-5 z-30 w-[min(780px,94vw)] bg-[#1e1a16]/95 border border-[#f4efe8]/16 rounded-2xl p-5 md:p-6 shadow-2xl"
            >
              <div className="flex items-baseline justify-between gap-4 mb-1.5">
                <h2 className="font-display text-xl md:text-2xl font-medium text-[#f6f1e8]">
                  {tr(`dil_t_${game.activeDilemma.id}`, game.activeDilemma.title)}
                </h2>
                <span className="text-xs text-[#d9a05b] shrink-0">
                  {translating ? ui.translating : ui.moralDilemma}
                </span>
              </div>
              <p className="text-xs text-[#cbbda9] mb-2">
                {tr(`dil_sub_${game.activeDilemma.id}`, game.activeDilemma.subtitle)}
              </p>
              <p className="text-sm text-[#e8dfd2] leading-relaxed mb-4">
                {tr(`dil_b_${game.activeDilemma.id}`, game.activeDilemma.body)}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {game.activeDilemma.choices.map((ch) => (
                  <button
                    key={ch.id}
                    onClick={() => handleDilemmaChoice(ch)}
                    className="text-start p-3.5 rounded-xl border border-[#f4efe8]/16 bg-[#27221d] hover:border-[#d9a05b] hover:bg-[#2f2922] transition-colors cursor-pointer flex flex-col justify-between gap-1.5"
                  >
                    <span className="text-xs font-semibold text-[#f4efe8] leading-snug">
                      {tr(`dil_c_${game.activeDilemma!.id}_${ch.id}_l`, ch.label)}
                    </span>
                    <span className="text-[11px] text-[#bfb2a0] leading-snug">
                      {tr(`dil_c_${game.activeDilemma!.id}_${ch.id}_d`, ch.description)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* COLLAPSIBLE BOTTOM CONTROL DOCK (Deliberation / Voting / Resolution) */}
          {game.phase !== 'dilemma' && (
            <div
              className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center max-w-[94vw] transition-transform duration-200 ease-out"
              style={{
                transform: dockOpen
                  ? 'translate(-50%, 0)'
                  : 'translate(-50%, calc(100% - 30px))',
              }}
            >
              <button
                onClick={() => setDockOpen((d) => !d)}
                className="flex items-center gap-1 px-3 py-1 rounded-t-lg bg-[#1c1916]/92 border border-b-0 border-[#f4efe8]/15 text-[11px] text-[#cbbda9] hover:text-[#f4efe8] transition-colors cursor-pointer"
              >
                {dockOpen ? (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    {ui.hideControls}
                  </>
                ) : (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" />
                    {ui.showControls}
                  </>
                )}
              </button>

              <div
                dir={langMeta.dir}
                className="w-[min(940px,94vw)] bg-[#1c1916]/94 border border-[#f4efe8]/16 rounded-2xl px-4 py-3 shadow-2xl"
              >
                {game.phase === 'deliberation' && (
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {/* Proposal selector tabs */}
                      <div className="flex items-center gap-1 overflow-x-auto max-w-full">
                        {game.proposalPool.map((p) => {
                          const active = p.id === activeProposal?.id;
                          return (
                            <button
                              key={p.id}
                              onClick={() => {
                                rbuiAudio.playSelect();
                                setGame((prev) => ({
                                  ...prev,
                                  selectedProposalId: p.id,
                                }));
                              }}
                              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#d9a05b] text-[#1c1916]'
                                  : 'text-[#cbbda9] hover:bg-[#f4efe8]/10 hover:text-[#f4efe8]'
                              }`}
                            >
                              {p.isUbiSlider
                                ? ui.ubiDividendTab
                                : tr(`prop_t_${p.id}`, p.title)}
                            </button>
                          );
                        })}
                      </div>

                      {/* Camera Presets */}
                      <div className="flex items-center gap-1 bg-[#14110f] p-1 rounded-lg">
                        <button
                          onClick={() => {
                            setCameraPreset('wall');
                            setGame((p) => ({...p, selectedCitizenId: null}));
                          }}
                          className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                            cameraPreset === 'wall'
                              ? 'bg-[#2c2620] text-[#f4efe8]'
                              : 'text-[#a89b89] hover:text-[#f4efe8]'
                          }`}
                        >
                          <Users className="w-3 h-3" />
                          {ui.wall}
                        </button>
                        <button
                          onClick={() => {
                            setCameraPreset('walk');
                            setGame((p) => ({...p, selectedCitizenId: null}));
                          }}
                          className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                            cameraPreset === 'walk'
                              ? 'bg-[#2c2620] text-[#f4efe8]'
                              : 'text-[#a89b89] hover:text-[#f4efe8]'
                          }`}
                        >
                          <Compass className="w-3 h-3" />
                          {ui.walk}
                        </button>
                        <button
                          onClick={() => {
                            setCameraPreset('overview');
                            setGame((p) => ({...p, selectedCitizenId: null}));
                          }}
                          className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                            cameraPreset === 'overview'
                              ? 'bg-[#2c2620] text-[#f4efe8]'
                              : 'text-[#a89b89] hover:text-[#f4efe8]'
                          }`}
                        >
                          <Eye className="w-3 h-3" />
                          {ui.view}
                        </button>
                      </div>
                    </div>

                    {/* Active Motion Details + UBI Slider + Vote CTA */}
                    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#f4efe8]/10 pt-2.5">
                      <div className="flex-1 min-w-[240px]">
                        {activeProposal?.isUbiSlider ? (
                          <div className="flex items-center gap-4">
                            <span className="text-xs text-[#cbbda9] whitespace-nowrap">
                              {ui.monthlyUbi}
                            </span>
                            <input
                              type="range"
                              min={500}
                              max={1800}
                              step={50}
                              value={game.ubiTarget}
                              onChange={(e) =>
                                setGame((p) => ({
                                  ...p,
                                  ubiTarget: Number(e.target.value),
                                }))
                              }
                              className="rbui-slider max-w-[260px]"
                            />
                            <span className="font-mono-num text-sm font-semibold text-[#e0b270] w-16">
                              ${game.ubiTarget}
                            </span>
                          </div>
                        ) : (
                          <p className="text-xs text-[#ddd3c4] leading-snug">
                            {activeProposal
                              ? tr(
                                  `prop_s_${activeProposal.id}`,
                                  activeProposal.summary,
                                )
                              : ''}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        <div className="text-xs text-[#cbbda9] font-mono-num">
                          <span>{ui.influence} </span>
                          <span className="text-[#f4efe8] font-semibold">
                            {game.influence}/{game.maxInfluence}
                          </span>
                          <span className="mx-2 text-[#f4efe8]/25">·</span>
                          <span>{ui.projectedYes} </span>
                          <span
                            className={`font-semibold ${yesPreview >= 6 ? 'text-[#6ad0a0]' : 'text-[#ef897a]'}`}
                          >
                            {yesPreview}/13
                          </span>
                        </div>
                        <button
                          onClick={handleCallVote}
                          className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#d9a05b] text-[#1c1916] font-semibold text-xs hover:bg-[#e7b476] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" />
                          {ui.callVote}
                        </button>
                      </div>
                    </div>
                    {cameraPreset === 'walk' && (
                      <p className="text-[11px] text-[#a89b89]">{ui.walkHint}</p>
                    )}
                  </div>
                )}

                {game.phase === 'voting' && game.voteResult && (
                  <div className="flex items-center justify-between gap-4 py-1 text-sm">
                    <span className="font-display text-[#f4efe8]">
                      {ui.countingBallots}
                    </span>
                    <span className="font-mono-num text-xs text-[#d9a05b]">
                      {game.votingRevealCount}/{game.citizens.length} {ui.cast}
                    </span>
                  </div>
                )}

                {game.phase === 'resolution' && (
                  <div className="flex flex-wrap items-center justify-between gap-4 py-1">
                    <p className="text-sm text-[#f4efe8] flex-1 min-w-[220px]">
                      {tr(
                        `res_${game.cycle}_${game.passedLawsCount}`,
                        game.resolutionMessage,
                      )}
                    </p>
                    <button
                      onClick={handleNextCycle}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#d9a05b] text-[#1c1916] font-semibold text-xs hover:bg-[#e7b476] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {game.cycle >= game.maxCycles
                        ? ui.seeFinalOutcome
                        : `${ui.nextCycle} (${game.cycle + 1}/${game.maxCycles})`}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* PAUSE MODAL */}
      {game.screen === 'paused' && (
        <div
          dir={langMeta.dir}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-6"
        >
          <div className="w-full max-w-sm bg-[#1e1a16] border border-[#f4efe8]/16 rounded-2xl p-6 text-center space-y-4 shadow-2xl">
            <h2 className="font-display text-2xl font-medium text-[#f4efe8]">
              {ui.paused}
            </h2>
            <p className="text-xs text-[#cbbda9]">
              {ui.cycle} {game.cycle}/{game.maxCycles} · {game.year}
            </p>
            <div className="flex flex-col gap-2 pt-2">
              <button
                onClick={togglePause}
                className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#d9a05b] text-[#1c1916] font-semibold text-sm hover:bg-[#e7b476] cursor-pointer"
              >
                <Play className="w-4 h-4" />
                {ui.resume}
              </button>
              <button
                onClick={startGame}
                className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-[#f4efe8]/20 text-[#f4efe8] text-sm font-medium hover:bg-[#f4efe8]/10 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                {ui.restartAssembly}
              </button>
              <button
                onClick={() => setGame(createInitialGameState('title'))}
                className="py-2 text-xs text-[#cbbda9] hover:text-[#f4efe8] cursor-pointer"
              >
                {ui.returnToTitle}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ENDING MODAL */}
      {game.screen === 'ending' && game.ending && (
        <div
          dir={langMeta.dir}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/62 p-6"
        >
          <div className="w-full max-w-xl bg-[#1e1a16] border border-[#f4efe8]/18 rounded-2xl p-7 shadow-2xl space-y-5">
            <div>
              <p className="text-xs text-[#d9a05b]">
                {ui.cycle} {game.cycle} · {game.year}
              </p>
              <h2 className="font-display text-3xl md:text-4xl font-semibold text-[#f6f1e8] mt-1">
                {ui.endings[game.ending.id]?.title ?? game.ending.title}
              </h2>
              <p className="font-display italic text-base text-[#cbbda9] mt-0.5">
                {game.ending.spanishSubtitle}
              </p>
            </div>

            <p className="font-display italic text-base text-[#f0e7d8] leading-relaxed border-y border-[#f4efe8]/12 py-4">
              “{ui.endings[game.ending.id]?.epitaph ?? game.ending.epitaph}”
            </p>

            <p className="text-sm text-[#d9cfc0] leading-relaxed">
              {tr(`end_sum_${game.ending.id}`, game.ending.summary)}
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-1 text-center">
              <div className="p-2.5 rounded-lg bg-[#27221d]">
                <p className="text-[11px] text-[#a89b89]">{ui.dignity}</p>
                <p className="font-mono-num text-lg font-semibold text-[#f4efe8]">
                  {eco.dignity}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-[#27221d]">
                <p className="text-[11px] text-[#a89b89]">{ui.cohesion}</p>
                <p className="font-mono-num text-lg font-semibold text-[#f4efe8]">
                  {eco.cohesion}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-[#27221d]">
                <p className="text-[11px] text-[#a89b89]">{ui.inflation}</p>
                <p className="font-mono-num text-lg font-semibold text-[#f4efe8]">
                  {eco.inflation.toFixed(1)}%
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-[#27221d]">
                <p className="text-[11px] text-[#a89b89]">{ui.lawsPassed}</p>
                <p className="font-mono-num text-lg font-semibold text-[#f4efe8]">
                  {game.passedLawsCount}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-[#27221d] col-span-2 sm:col-span-1">
                <p className="text-[11px] text-[#a89b89]">{ui.debatesHeld}</p>
                <p className="font-mono-num text-lg font-semibold text-[#e0b270]">
                  {game.debatesHeld}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setGame(createInitialGameState('title'))}
                className="px-4 py-2.5 rounded-lg border border-[#f4efe8]/20 text-xs font-medium text-[#f4efe8] hover:bg-[#f4efe8]/10 cursor-pointer"
              >
                {ui.titleScreen}
              </button>
              <button
                onClick={startGame}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#d9a05b] text-[#1c1916] font-semibold text-xs hover:bg-[#e7b476] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {ui.playAgain}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Chronicle & Past Runs Archive Slide-Over */}
      {chronicleOpen && !archiveOpen && (
        <aside
          dir={langMeta.dir}
          className="fixed top-[72px] end-4 bottom-[106px] z-30 w-[356px] max-w-[92vw] flex flex-col bg-[#1e1a16]/95 border border-[#f4efe8]/16 rounded-xl text-[#f4efe8] shadow-2xl overflow-hidden"
        >
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#f4efe8]/12">
            <h3 className="font-display text-base font-medium">
              {chronicleTab === 'chronicle' ? ui.chronicleTitle : ui.pastRunsTab}
            </h3>
            <button
              onClick={() => setChronicleOpen(false)}
              className="text-xs text-[#cbbda9] hover:text-[#f4efe8] cursor-pointer"
            >
              {ui.close}
            </button>
          </div>
          <div className="flex border-b border-[#f4efe8]/10 bg-[#171411] px-2 pt-2 gap-1">
            <button
              onClick={() => setChronicleTab('chronicle')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-t-lg cursor-pointer transition-colors ${
                chronicleTab === 'chronicle'
                  ? 'bg-[#1e1a16] text-[#f4efe8] border-x border-t border-[#f4efe8]/12'
                  : 'text-[#a89b89] hover:text-[#e6ddd0]'
              }`}
            >
              {ui.chronicleTab}
            </button>
            <button
              onClick={() => setChronicleTab('runs')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-t-lg cursor-pointer transition-colors ${
                chronicleTab === 'runs'
                  ? 'bg-[#1e1a16] text-[#e0b270] border-x border-t border-[#f4efe8]/12'
                  : 'text-[#a89b89] hover:text-[#e6ddd0]'
              }`}
            >
              {ui.pastRunsTab} ({runArchive.length})
            </button>
          </div>

          {chronicleTab === 'chronicle' ? (
            <div className="flex-1 overflow-y-auto rbui-scroll p-4 space-y-3">
              {game.chronicle.length === 0 ? (
                <p className="text-xs text-[#a89b89]">{ui.chronicleEmpty}</p>
              ) : (
                game.chronicle.map((item, i) => {
                  const keyBase = `chr_${item.cycle}_${item.kind}_${game.chronicle.length - i}`;
                  return (
                    <div
                      key={i}
                      className="pb-3 border-b border-[#f4efe8]/10 text-xs space-y-0.5"
                    >
                      <div className="flex items-center justify-between text-[#a89b89]">
                        <span>
                          {ui.cycle} {item.cycle} · {item.year}
                        </span>
                        <span
                          className={
                            item.impactTone === 'positive'
                              ? 'text-[#6ad0a0]'
                              : item.impactTone === 'warning'
                                ? 'text-[#ef897a]'
                                : 'text-[#cbbda9]'
                          }
                        >
                          {item.kind}
                        </span>
                      </div>
                      <p className="font-medium text-[#f4efe8]">
                        {tr(`${keyBase}_t`, item.title)}
                      </p>
                      <p className="text-[#cbbda9] leading-relaxed">
                        {tr(`${keyBase}_o`, item.outcome)}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto rbui-scroll p-4 space-y-3">
              {runArchive.length === 0 ? (
                <p className="text-xs text-[#a89b89] leading-relaxed">
                  {ui.pastRunsEmpty}
                </p>
              ) : (
                <>
                  {runArchive.map((run) => {
                    const isExpanded = expandedRunId === run.id;
                    return (
                      <div
                        key={run.id}
                        className="pb-3 border-b border-[#f4efe8]/10 text-xs space-y-1.5"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="font-display text-sm text-[#f4efe8]">
                            {ui.endings[run.endingId]?.title ?? run.endingTitle}
                          </p>
                          <span className="font-mono-num text-[10px] text-[#a89b89]">
                            {run.year}
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-1.5 text-[10px] font-mono-num text-[#cbbda9]">
                          <span>
                            {ui.dignity} {run.dignity}
                          </span>
                          <span>
                            {ui.cohesion} {run.cohesion}
                          </span>
                          <span>
                            {ui.inflation} {run.inflation.toFixed(1)}%
                          </span>
                          <span>
                            {ui.debatesHeld} {run.debatesHeld ?? 0}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="text-[#9b8e7c]">
                            {ui.cycle} {run.cyclesPlayed} · {ui.lawsPassed}: {run.lawsPassed}
                          </span>
                          {run.chronicle && run.chronicle.length > 0 && (
                            <button
                              onClick={() =>
                                setExpandedRunId(isExpanded ? null : run.id)
                              }
                              className="text-[#d9a05b] hover:text-[#ecc078] cursor-pointer"
                            >
                              {isExpanded ? ui.hideChronicle : ui.viewChronicle}
                            </button>
                          )}
                        </div>
                        {isExpanded && run.chronicle && (
                          <div className="mt-2 pt-2 border-t border-[#f4efe8]/8 space-y-2 max-h-48 overflow-y-auto rbui-scroll pe-1">
                            {run.chronicle.map((cItem, ci) => (
                              <div key={ci} className="text-[11px] space-y-0.5">
                                <p className="text-[#a89b89]">
                                  {ui.cycle} {cItem.cycle} · {cItem.title}
                                </p>
                                <p className="text-[#d6cbb9] leading-snug">
                                  {cItem.outcome}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <button
                    onClick={() => {
                      clearRunArchive();
                      setRunArchive([]);
                      setExpandedRunId(null);
                    }}
                    className="w-full py-2 text-[11px] text-[#cbbda9] hover:text-[#ef897a] transition-colors cursor-pointer"
                  >
                    {ui.clearArchive}
                  </button>
                </>
              )}
            </div>
          )}
        </aside>
      )}

      {/* Grounded Policy Archive Slide-Over Drawer (Gemini Helium) */}
      <PolicyArchiveDrawer
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        lang={lang}
        ui={ui}
      />
    </div>
  );
}
