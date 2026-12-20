import {DILEMMAS, ENDINGS, INITIAL_CITIZENS_TEMPLATE, PROPOSALS} from './data';
import type {
  Citizen,
  CitizenMoodLabel,
  DilemmaEvent,
  EconomyState,
  EndingInfo,
  GameState,
  Proposal,
  ProposalEffects,
  VoteChoice,
  VoteResult,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function getMoodLabel(mood: number): CitizenMoodLabel {
  if (mood >= 72) return 'Hopeful';
  if (mood >= 56) return 'Relieved';
  if (mood >= 42) return 'Reflective';
  if (mood >= 28) return 'Anxious';
  return 'Indignant';
}

export function getMoodQuote(citizen: Citizen): string {
  const label = getMoodLabel(citizen.mood);
  switch (label) {
    case 'Hopeful':
      return citizen.quotes.hopeful;
    case 'Relieved':
      return citizen.quotes.relieved;
    case 'Reflective':
      return citizen.quotes.reflective;
    case 'Anxious':
      return citizen.quotes.anxious;
    case 'Indignant':
      return citizen.quotes.indignant;
  }
}

export function pickNextDilemma(usedIds: string[]): DilemmaEvent {
  const available = DILEMMAS.filter((d) => !usedIds.includes(d.id));
  if (available.length === 0) {
    return DILEMMAS[Math.floor(Math.random() * DILEMMAS.length)];
  }
  const idx = Math.floor(Math.random() * available.length);
  return available[idx];
}

export function pickProposalPool(cycle: number): Proposal[] {
  const ubi = PROPOSALS.find((p) => p.id === 'adjust_ubi')!;
  const others = PROPOSALS.filter((p) => p.id !== 'adjust_ubi');
  // Deterministic-feeling rotation mixed with variety
  const rotated: Proposal[] = [];
  const start = ((cycle - 1) * 3) % others.length;
  for (let i = 0; i < 4; i++) {
    rotated.push(others[(start + i * 2) % others.length]);
  }
  // Ensure unique
  const seen = new Set<string>([ubi.id]);
  const pool: Proposal[] = [ubi];
  for (const p of rotated) {
    if (!seen.has(p.id)) {
      seen.add(p.id);
      pool.push(p);
    }
  }
  return pool;
}

export function createInitialEconomy(): EconomyState {
  return {
    treasury: 140,
    ubiMonthly: 1050,
    inflation: 3.4,
    debt: 42,
    automation: 26,
    innovation: 48,
    cohesion: 58,
    dignity: 54,
    corporatePower: 32,
    robotTaxRate: 18,
    careFunding: 44,
  };
}

export function createInitialCitizens(): Citizen[] {
  return INITIAL_CITIZENS_TEMPLATE.map((c) => ({
    ...c,
    listenedThisCycle: false,
    persuadedThisCycle: false,
    concededThisCycle: false,
    lastReaction: getMoodQuote({
      ...c,
      listenedThisCycle: false,
      persuadedThisCycle: false,
      concededThisCycle: false,
      lastReaction: '',
      lastVote: null,
      reactionPulse: 0,
      reactionKind: 'none',
    }),
    lastVote: null,
    reactionPulse: 0,
    reactionKind: 'none',
  }));
}

export function createInitialGameState(
  screen: GameState['screen'] = 'title',
): GameState {
  const economy = createInitialEconomy();
  const dilemma = pickNextDilemma([]);
  const pool = pickProposalPool(1);
  return {
    screen,
    phase: 'dilemma',
    cycle: 1,
    maxCycles: 12,
    year: 2031,
    influence: 3,
    maxInfluence: 3,
    economy,
    prevEconomy: {...economy},
    citizens: createInitialCitizens(),
    selectedCitizenId: null,
    activeDilemma: dilemma,
    usedDilemmaIds: [dilemma.id],
    proposalPool: pool,
    selectedProposalId: pool[0].id,
    ubiTarget: economy.ubiMonthly,
    promisedFactions: [],
    voteResult: null,
    votingRevealCount: 0,
    resolutionMessage: '',
    chronicle: [],
    ending: null,
    corporateBailouts: 0,
    passedLawsCount: 0,
    muted: false,
    debateHistory: {},
    debatesHeld: 0,
  };
}

export function computeCitizenScore(
  citizen: Citizen,
  proposal: Proposal,
  economy: EconomyState,
  ubiTarget: number,
  promisedFactions: Citizen['faction'][],
): number {
  let score = (citizen.trust - 50) * 0.45;
  const w = proposal.stanceWeights;

  if (proposal.isUbiSlider) {
    const delta = ubiTarget - economy.ubiMonthly; // e.g., +200 or -150
    const dir = clamp(delta / 250, -1.6, 1.6);
    score += dir * citizen.ubiWeight * 48;
    // Excessive inflation makes fiscal citizens oppose big hikes
    if (delta > 0 && economy.inflation > 7.5) {
      score -= Math.max(0, citizen.fiscalWeight) * 32;
    }
    if (delta < 0) {
      score += Math.max(0, citizen.fiscalWeight) * 28;
      if (citizen.ubiWeight > 0.6) score -= 24;
    }
    // Near zero change -> mostly reflective/supportive
    if (Math.abs(delta) < 25) {
      score += (citizen.trust - 45) * 0.4;
    }
  } else {
    score += w.ubi * citizen.ubiWeight * 34;
    score += w.tax * citizen.taxWeight * 32;
    score += w.fiscal * citizen.fiscalWeight * 34;
    score += w.community * citizen.communityWeight * 34;
    score += w.tech * citizen.techWeight * 30;
  }

  // Persuasion bonus
  if (citizen.persuadedThisCycle) {
    score += 36;
  }
  // Concede promise bonus
  if (citizen.concededThisCycle || promisedFactions.includes(citizen.faction)) {
    score += 24;
  }

  // Low cohesion/mood makes people more cynical against the current proposal
  if (citizen.mood < 34) {
    score -= 10;
  }

  return score;
}

export function getPredictedVote(
  citizen: Citizen,
  proposal: Proposal | null,
  economy: EconomyState,
  ubiTarget: number,
  promisedFactions: Citizen['faction'][],
): VoteChoice {
  if (!proposal) return 'abstain';
  const score = computeCitizenScore(
    citizen,
    proposal,
    economy,
    ubiTarget,
    promisedFactions,
  );
  if (score >= 12) return 'yes';
  if (score <= -10) return 'no';
  return 'abstain';
}

export function applyEffects(
  economy: EconomyState,
  citizens: Citizen[],
  effects: ProposalEffects,
  factionMood?: Partial<Record<Citizen['faction'], number>>,
): {economy: EconomyState; citizens: Citizen[]} {
  const nextEco: EconomyState = {
    treasury: Math.round(economy.treasury + (effects.treasuryDelta ?? 0)),
    ubiMonthly: Math.round(
      clamp(economy.ubiMonthly + (effects.ubiDelta ?? 0), 400, 2200),
    ),
    inflation: Number(
      clamp(economy.inflation + (effects.inflationDelta ?? 0), 0.5, 32).toFixed(
        1,
      ),
    ),
    debt: Number(clamp(economy.debt + (effects.debtDelta ?? 0), 0, 150).toFixed(1)),
    automation: Number(
      clamp(economy.automation + (effects.automationDelta ?? 0), 10, 85).toFixed(
        1,
      ),
    ),
    innovation: Math.round(
      clamp(economy.innovation + (effects.innovationDelta ?? 0), 5, 100),
    ),
    cohesion: Math.round(
      clamp(economy.cohesion + (effects.cohesionDelta ?? 0), 0, 100),
    ),
    dignity: Math.round(
      clamp(economy.dignity + (effects.dignityDelta ?? 0), 0, 100),
    ),
    corporatePower: Math.round(
      clamp(economy.corporatePower + (effects.corporatePowerDelta ?? 0), 5, 100),
    ),
    robotTaxRate: Math.round(
      clamp(economy.robotTaxRate + (effects.robotTaxDelta ?? 0), 4, 60),
    ),
    careFunding: Math.round(
      clamp(economy.careFunding + (effects.careFundingDelta ?? 0), 10, 100),
    ),
  };

  const now = Date.now();
  const nextCitizens = citizens.map((c) => {
    const fDelta = factionMood?.[c.faction] ?? 0;
    const totalMoodDelta = (effects.moodDelta ?? 0) + fDelta;
    const nextMood = Math.round(clamp(c.mood + totalMoodDelta, 5, 100));
    const trustDelta = totalMoodDelta > 2 ? 3 : totalMoodDelta < -3 ? -4 : 0;
    const nextTrust = Math.round(clamp(c.trust + trustDelta, 8, 100));
    const updated: Citizen = {
      ...c,
      mood: nextMood,
      trust: nextTrust,
      reactionPulse: totalMoodDelta !== 0 ? now : c.reactionPulse,
      reactionKind:
        totalMoodDelta >= 4
          ? 'cheer'
          : totalMoodDelta <= -4
            ? 'sigh'
            : totalMoodDelta > 0
              ? 'nod'
              : c.reactionKind,
    };
    if (Math.abs(totalMoodDelta) >= 3) {
      updated.lastReaction = getMoodQuote(updated);
    }
    return updated;
  });

  return {economy: nextEco, citizens: nextCitizens};
}

export function computeMacroTick(
  economy: EconomyState,
  citizens: Citizen[],
): {economy: EconomyState; citizens: Citizen[]} {
  // Automation naturally creeps forward toward post-work economy
  const automation = Number(
    clamp(economy.automation + 2.1 + economy.innovation * 0.015, 10, 85).toFixed(1),
  );

  // Revenue from automated productivity taxed + baseline civic output
  const autoTaxIncome = 20 + automation * (economy.robotTaxRate * 0.032);
  const innovIncome = economy.innovation * 0.42;
  const debtService = economy.debt * 0.28;
  const ubiCost = (economy.ubiMonthly / 1000) * 52;
  const careCost = economy.careFunding * 0.12;

  const netBudget = autoTaxIncome + innovIncome - ubiCost - careCost - debtService;
  let treasury = Math.round(economy.treasury + netBudget);
  let debt = economy.debt;
  if (treasury < 0) {
    debt = clamp(debt + Math.abs(treasury) * 0.32, 0, 150);
    treasury = 0;
  } else {
    debt = clamp(debt - netBudget * 0.05, 0, 150);
  }

  // Inflation reacts to excessive UBI relative to innovation/automation supply
  const demandPressure = Math.max(0, (economy.ubiMonthly - 1000) / 380);
  const supplyCool = (economy.innovation - 45) * 0.035 + (automation - 28) * 0.025;
  const inflDrift = demandPressure * 1.15 - supplyCool - 0.18;
  const inflation = Number(
    clamp(economy.inflation + inflDrift, 0.8, 32).toFixed(1),
  );

  // Dignity & Cohesion react to real purchasing power (UBI adjusted by inflation) and care
  const realUbi = economy.ubiMonthly / (1 + inflation * 0.045);
  const dignityTarget = clamp(
    36 + (realUbi - 700) * 0.055 + economy.careFunding * 0.26 - automation * 0.18,
    12,
    98,
  );
  const dignity = Math.round(
    clamp(economy.dignity + (dignityTarget - economy.dignity) * 0.32, 5, 100),
  );

  const corporatePower = Math.round(
    clamp(
      economy.corporatePower +
        (economy.automation > 40 ? 2.4 : 0.8) -
        (economy.robotTaxRate > 25 ? 2.2 : 0),
      5,
      100,
    ),
  );

  const now = Date.now();
  const nextCitizens = citizens.map((c) => {
    const inflPain =
      inflation > 6.5 ? -(inflation - 6.5) * (0.9 + Math.max(0, c.fiscalWeight) * 0.6) : 0.8;
    const dignityLift = (dignity - 50) * 0.08 * Math.max(0.2, c.communityWeight + 0.5);
    const autoFear = automation > 38 ? -Math.max(0, -c.techWeight) * 2.2 : 0;
    const nextMood = Math.round(clamp(c.mood + inflPain + dignityLift + autoFear, 5, 100));
    const nextTrust = Math.round(
      clamp(c.trust + (nextMood > c.mood ? 1 : nextMood < c.mood - 2 ? -2 : 0), 8, 100),
    );
    return {
      ...c,
      mood: nextMood,
      trust: nextTrust,
      listenedThisCycle: false,
      persuadedThisCycle: false,
      concededThisCycle: false,
      reactionPulse: now,
      reactionKind: nextMood > c.mood + 1 ? 'nod' : nextMood < c.mood - 2 ? 'sigh' : 'none',
    } as Citizen;
  });

  const avgMood =
    nextCitizens.reduce((acc, c) => acc + c.mood, 0) / nextCitizens.length;
  const cohesion = Math.round(
    clamp(economy.cohesion * 0.55 + avgMood * 0.45, 5, 100),
  );

  return {
    economy: {
      treasury,
      ubiMonthly: economy.ubiMonthly,
      inflation,
      debt: Number(debt.toFixed(1)),
      automation,
      innovation: economy.innovation,
      cohesion,
      dignity,
      corporatePower,
      robotTaxRate: economy.robotTaxRate,
      careFunding: economy.careFunding,
    },
    citizens: nextCitizens,
  };
}

export function resolveVote(
  citizens: Citizen[],
  proposal: Proposal,
  economy: EconomyState,
  ubiTarget: number,
  playerVote: VoteChoice,
  promisedFactions: Citizen['faction'][],
): VoteResult {
  const ballots: Record<string, VoteChoice> = {};
  let yesCount = playerVote === 'yes' ? 1 : 0;
  let noCount = playerVote === 'no' ? 1 : 0;
  let abstainCount = playerVote === 'abstain' ? 1 : 0;

  for (const c of citizens) {
    const vote = getPredictedVote(c, proposal, economy, ubiTarget, promisedFactions);
    ballots[c.id] = vote;
    if (vote === 'yes') yesCount++;
    else if (vote === 'no') noCount++;
    else abstainCount++;
  }

  // Majority of voting citizens passes (ties fail -> requires persuasion!)
  const passed = yesCount > noCount && yesCount >= 6;
  return {
    proposalId: proposal.id,
    proposalTitle: proposal.isUbiSlider
      ? `Set UBI Dividend to $${ubiTarget.toLocaleString()}/mo`
      : proposal.title,
    yesCount,
    noCount,
    abstainCount,
    playerVote,
    passed,
    ballots,
  };
}

export function checkEnding(
  state: Pick<
    GameState,
    'cycle' | 'maxCycles' | 'economy' | 'citizens' | 'corporateBailouts'
  >,
): EndingInfo | null {
  const {economy, citizens, cycle, maxCycles, corporateBailouts} = state;
  const indignantCount = citizens.filter((c) => c.mood < 25).length;

  if (economy.inflation >= 22 || economy.debt >= 120) {
    return ENDINGS.collapse;
  }
  if (economy.cohesion <= 18 || indignantCount >= 8) {
    return ENDINGS.revolt;
  }
  if (
    economy.corporatePower >= 85 ||
    (corporateBailouts >= 3 && economy.corporatePower >= 68)
  ) {
    return ENDINGS.corporate;
  }

  // Completed all 12 cycles -> evaluate legacy!
  if (cycle >= maxCycles) {
    if (economy.corporatePower >= 70) return ENDINGS.corporate;
    if (economy.cohesion < 38) return ENDINGS.revolt;
    if (economy.inflation > 11 || economy.debt > 88) return ENDINGS.collapse;
    return ENDINGS.purpose;
  }

  // Early golden milestone if thriving exceptionally
  if (
    cycle >= 9 &&
    economy.dignity >= 78 &&
    economy.cohesion >= 74 &&
    economy.inflation <= 6.5 &&
    economy.debt <= 58 &&
    economy.corporatePower <= 45
  ) {
    return ENDINGS.purpose;
  }

  return null;
}

export function computeMaxInfluence(economy: EconomyState): number {
  if (economy.cohesion >= 72) return 4;
  if (economy.cohesion <= 34) return 2;
  return 3;
}
