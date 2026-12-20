import React, {useEffect, useRef, useState} from 'react';
import {
  X,
  MessageCircle,
  Handshake,
  Ear,
  Send,
  User,
  MessagesSquare,
  AlertCircle,
} from 'lucide-react';
import {getMoodLabel} from '../game/simulation';
import type {Citizen, DebateTurn, Proposal, VoteChoice} from '../game/types';
import type {UiStrings} from '../i18n/translations';

interface CitizenInspectorProps {
  citizen: Citizen | null;
  proposal: Proposal | null;
  predictedVote: VoteChoice;
  influence: number;
  canAct: boolean;
  cycle: number;
  maxDebatesPerCycle: number;
  debateTurns: DebateTurn[];
  debating: boolean;
  debateError: string | null;
  ui: UiStrings;
  tr: (key: string, fallback: string) => string;
  onClose: () => void;
  onListen: (id: string) => void;
  onPersuade: (id: string) => void;
  onConcede: (id: string) => void;
  onSendDebate: (id: string, argument: string) => Promise<boolean>;
  onClearDebateError: () => void;
}

export function CitizenInspector({
  citizen,
  proposal,
  predictedVote,
  influence,
  canAct,
  cycle,
  maxDebatesPerCycle,
  debateTurns,
  debating,
  debateError,
  ui,
  tr,
  onClose,
  onListen,
  onPersuade,
  onConcede,
  onSendDebate,
  onClearDebateError,
}: CitizenInspectorProps) {
  const [tab, setTab] = useState<'profile' | 'debate'>('profile');
  const [draft, setDraft] = useState('');
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraft('');
    onClearDebateError();
  }, [citizen?.id, onClearDebateError]);

  useEffect(() => {
    if (tab === 'debate') {
      transcriptEndRef.current?.scrollIntoView({behavior: 'smooth'});
    }
  }, [debateTurns.length, debating, tab]);

  if (!citizen) return null;
  const moodLabel = ui.moods[getMoodLabel(citizen.mood)];
  const voteMeta =
    predictedVote === 'yes'
      ? {text: ui.leaningYes, color: 'text-[#6ad0a0]'}
      : predictedVote === 'no'
        ? {text: ui.leaningNo, color: 'text-[#ef897a]'}
        : {text: ui.undecided, color: 'text-[#ecc078]'};

  const currentCycleTurns = debateTurns.filter((t) => t.cycle === cycle);
  const currentCyclePlayerTurns = currentCycleTurns.filter(
    (t) => t.speaker === 'player',
  ).length;
  const debatesRemaining = Math.max(0, maxDebatesPerCycle - currentCyclePlayerTurns);
  const debateCapped = debatesRemaining <= 0;
  const olderCount = debateTurns.length - currentCycleTurns.length;

  const submitArgument = async (text: string) => {
    const clean = text.trim();
    if (!clean || debating || !canAct || debateCapped) return;
    const ok = await onSendDebate(citizen.id, clean);
    if (ok) {
      setDraft('');
    }
  };

  return (
    <aside
      aria-label={citizen.name}
      className="fixed top-[72px] end-4 bottom-[106px] z-30 w-[356px] max-w-[92vw] flex flex-col bg-[#1e1a16]/94 border border-[#f4efe8]/16 rounded-xl text-[#f4efe8] shadow-2xl overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-start justify-between px-5 pt-4 pb-3 border-b border-[#f4efe8]/10">
        <div>
          <h3 className="font-display text-xl font-medium leading-tight text-[#f4efe8]">
            {citizen.name}
          </h3>
          <p className="text-xs text-[#cbbda9] mt-1">
            {tr(`arch_${citizen.id}`, citizen.archetype)}
            <span className="mx-1.5" aria-hidden="true">
              ·
            </span>
            {ui.age} {citizen.age}
            <span className="mx-1.5" aria-hidden="true">
              ·
            </span>
            {tr(`fac_${citizen.faction}`, citizen.faction)}
          </p>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-md text-[#cbbda9] hover:text-[#f4efe8] hover:bg-[#f4efe8]/10 transition-colors cursor-pointer"
          aria-label={ui.close}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Compact Metrics Row */}
      <div className="grid grid-cols-3 gap-3 px-5 py-2.5 text-xs border-b border-[#f4efe8]/10 bg-[#181511]/70">
        <div>
          <p className="text-[#a89b89]">{ui.mood}</p>
          <p className="font-mono-num text-sm text-[#f4efe8]">
            {citizen.mood}
            <span className="text-[11px] font-sans text-[#cbbda9] ms-1.5">
              {moodLabel}
            </span>
          </p>
        </div>
        <div>
          <p className="text-[#a89b89]">{ui.trust}</p>
          <p className="font-mono-num text-sm text-[#f4efe8]">{citizen.trust}</p>
        </div>
        <div>
          <p className="text-[#a89b89]">{ui.stance}</p>
          <p className={`text-xs font-semibold mt-0.5 ${voteMeta.color}`}>
            {voteMeta.text}
          </p>
        </div>
      </div>

      {/* Mode Switcher: Profile vs Live Debate */}
      <div className="flex border-b border-[#f4efe8]/12 bg-[#161310] px-2 pt-2 gap-1">
        <button
          onClick={() => setTab('profile')}
          className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-t-lg transition-colors cursor-pointer ${
            tab === 'profile'
              ? 'bg-[#1e1a16] text-[#f4efe8] border-x border-t border-[#f4efe8]/12'
              : 'text-[#a89b89] hover:text-[#e6ddd0]'
          }`}
        >
          <User className="w-3.5 h-3.5" />
          {ui.profileTab}
        </button>
        <button
          onClick={() => setTab('debate')}
          className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-t-lg transition-colors cursor-pointer ${
            tab === 'debate'
              ? 'bg-[#1e1a16] text-[#e0b270] border-x border-t border-[#f4efe8]/12'
              : 'text-[#a89b89] hover:text-[#e6ddd0]'
          }`}
        >
          <MessagesSquare className="w-3.5 h-3.5" />
          {ui.liveDebateTab}
          {debateTurns.length > 0 && (
            <span className="font-mono-num text-[10px] text-[#d9a05b]">
              ({debateTurns.length})
            </span>
          )}
        </button>
      </div>

      {/* PROFILE TAB */}
      {tab === 'profile' && (
        <div className="flex-1 overflow-y-auto rbui-scroll px-5 py-4 space-y-4">
          <div>
            <p className="text-[11px] text-[#d9a05b] mb-1">{ui.voiceOnWall}</p>
            <p className="font-display italic text-[15px] leading-relaxed text-[#f5efe6]">
              “{tr(`react_${citizen.id}_${citizen.reactionPulse}`, citizen.lastReaction)}”
            </p>
          </div>

          <div>
            <p className="text-[11px] text-[#a89b89] mb-1">{ui.story}</p>
            <p className="text-xs leading-relaxed text-[#ddd3c4]">
              {tr(`bio_${citizen.id}`, citizen.bio)}
            </p>
          </div>

          <div className="pt-2 border-t border-[#f4efe8]/10">
            <p className="text-[11px] text-[#a89b89] mb-1">{ui.corePriority}</p>
            <p className="text-xs text-[#e8dfd2] leading-relaxed">
              {citizen.listenedThisCycle
                ? tr(`hint_${citizen.id}`, citizen.quotes.priorityHint)
                : tr(`prio_${citizen.id}`, citizen.priority)}
            </p>
          </div>

          {proposal && (
            <div className="pt-2 border-t border-[#f4efe8]/10 text-xs">
              <p className="text-[#a89b89]">{ui.activeMotion}</p>
              <p className="text-[#f4efe8] font-medium mt-0.5">
                {tr(`prop_t_${proposal.id}`, proposal.title)}
              </p>
            </div>
          )}
        </div>
      )}

      {/* LIVE DEBATE TAB */}
      {tab === 'debate' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-4 py-2 text-[11px] border-b border-[#f4efe8]/10 bg-[#231e19]/80 text-[#cbbda9] flex items-center justify-between gap-2">
            <span className="truncate">
              {proposal && (
                <>
                  <span className="text-[#a89b89] me-1">{ui.activeMotion}:</span>
                  <span className="text-[#f4efe8]">
                    {tr(`prop_t_${proposal.id}`, proposal.title)}
                  </span>
                </>
              )}
            </span>
            <span
              className={`shrink-0 font-mono-num text-[10px] ${
                debateCapped ? 'text-[#ef897a]' : 'text-[#d9a05b]'
              }`}
            >
              {debatesRemaining}/{maxDebatesPerCycle} {ui.debateTurnsLeft}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto rbui-scroll px-4 py-3 space-y-3">
            {debateTurns.length === 0 ? (
              <div className="space-y-3">
                <p className="text-xs leading-relaxed text-[#cbbda9]">
                  {ui.debateEmptyHint}
                </p>
                <div className="space-y-1.5">
                  {[
                    ui.debateStarterEmpathy,
                    ui.debateStarterFiscal,
                    ui.debateStarterFuture,
                  ].map((starter, idx) => (
                    <button
                      key={idx}
                      disabled={!canAct || debating || debateCapped}
                      onClick={() => submitArgument(starter)}
                      className="w-full text-start text-[11px] leading-snug px-3 py-2 rounded-lg border border-[#f4efe8]/14 bg-[#26211c] text-[#e6ddd0] hover:border-[#d9a05b]/55 hover:bg-[#2f2922] disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      {starter}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {olderCount > 0 && currentCycleTurns.length > 0 && (
                  <p className="text-[10px] text-[#8f8373] text-center">
                    {olderCount} earlier
                  </p>
                )}
                {debateTurns.slice(-10).map((turn, idx) => (
                  <div
                    key={`${turn.cycle}-${idx}`}
                    className={`flex flex-col ${
                      turn.speaker === 'player' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <span className="text-[10px] text-[#9b8e7c] mb-0.5 px-1">
                      {turn.speaker === 'player' ? ui.debateYou : citizen.name}
                    </span>
                    <div
                      className={`max-w-[90%] rounded-xl px-3 py-2 text-xs leading-relaxed ${
                        turn.speaker === 'player'
                          ? 'bg-[#d9a05b]/18 border border-[#d9a05b]/35 text-[#f6eee2]'
                          : 'bg-[#2a241e] border border-[#f4efe8]/12 text-[#f0e8dc]'
                      }`}
                    >
                      <p className={turn.speaker === 'citizen' ? 'font-display italic text-[13px]' : ''}>
                        {turn.text}
                      </p>
                      {turn.speaker === 'citizen' &&
                        (turn.trustDelta !== undefined ||
                          turn.moodDelta !== undefined ||
                          turn.persuaded) && (
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1.5 pt-1.5 border-t border-[#f4efe8]/10 text-[10px] font-mono-num">
                            {typeof turn.trustDelta === 'number' &&
                              turn.trustDelta !== 0 && (
                                <span
                                  className={
                                    turn.trustDelta > 0
                                      ? 'text-[#6ad0a0]'
                                      : 'text-[#ef897a]'
                                  }
                                >
                                  {ui.trust}{' '}
                                  {turn.trustDelta > 0
                                    ? `+${turn.trustDelta}`
                                    : turn.trustDelta}
                                </span>
                              )}
                            {typeof turn.moodDelta === 'number' &&
                              turn.moodDelta !== 0 && (
                                <span
                                  className={
                                    turn.moodDelta > 0
                                      ? 'text-[#6ad0a0]'
                                      : 'text-[#ef897a]'
                                  }
                                >
                                  {ui.mood}{' '}
                                  {turn.moodDelta > 0
                                    ? `+${turn.moodDelta}`
                                    : turn.moodDelta}
                                </span>
                              )}
                            {turn.persuaded && (
                              <span className="font-sans font-semibold text-[#6ad0a0]">
                                {ui.debateWinLabel}
                              </span>
                            )}
                          </div>
                        )}
                      {turn.speaker === 'citizen' && turn.shiftNote && (
                        <p className="text-[10px] text-[#b4a692] mt-0.5">
                          {turn.shiftNote}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </>
            )}

            {debating && (
              <p className="text-[11px] text-[#d9a05b] px-1">
                {citizen.name}: {ui.debateThinking}
              </p>
            )}

            {debateError && (
              <div className="flex items-start gap-2 rounded-lg border border-[#ef897a]/35 bg-[#3b211e]/80 px-3 py-2 text-[11px] text-[#f5b7ad]">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{debateError}</span>
              </div>
            )}

            {debateCapped && canAct && !debating && (
              <p className="text-[11px] text-[#cbbda9] text-center bg-[#231e19] border border-[#f4efe8]/10 rounded-lg px-3 py-2">
                {ui.debateCapReached}
              </p>
            )}

            <div ref={transcriptEndRef} />
          </div>

          {/* Debate Input Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitArgument(draft);
            }}
            className="px-3 py-2.5 border-t border-[#f4efe8]/12 bg-[#171411] flex items-end gap-2"
          >
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void submitArgument(draft);
                }
              }}
              rows={2}
              maxLength={600}
              disabled={!canAct || debating || debateCapped}
              placeholder={debateCapped ? ui.debateCapReached : ui.debatePlaceholder}
              className="flex-1 resize-none rounded-lg bg-[#24201b] border border-[#f4efe8]/16 px-3 py-2 text-xs text-[#f4efe8] placeholder:text-[#8f8373] focus:outline-none focus:border-[#d9a05b] disabled:opacity-45"
            />
            <button
              type="submit"
              disabled={!canAct || debating || debateCapped || !draft.trim()}
              className="shrink-0 h-[38px] px-3 rounded-lg bg-[#d9a05b] text-[#1c1916] font-semibold text-xs inline-flex items-center gap-1 hover:bg-[#e5b272] disabled:opacity-40 transition-colors cursor-pointer"
              aria-label={ui.debateSend}
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Fast One-Click Actions Footer (kept accessible alongside Live Debate) */}
      <div className="p-3.5 border-t border-[#f4efe8]/12 bg-[#171411] space-y-2">
        <div className="flex gap-2">
          <button
            onClick={() => onListen(citizen.id)}
            disabled={!canAct || citizen.listenedThisCycle}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-medium border border-[#f4efe8]/20 text-[#f4efe8] hover:bg-[#f4efe8]/10 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Ear className="w-3.5 h-3.5" />
            {citizen.listenedThisCycle ? ui.listened : ui.listenFree}
          </button>
          <button
            onClick={() => onPersuade(citizen.id)}
            disabled={!canAct || citizen.persuadedThisCycle || influence < 1}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold bg-[#d9a05b] text-[#1c1916] hover:bg-[#e5b272] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            {citizen.persuadedThisCycle ? ui.persuaded : ui.persuade}
          </button>
        </div>
        <button
          onClick={() => onConcede(citizen.id)}
          disabled={!canAct || citizen.concededThisCycle || influence < 1}
          className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-medium border border-[#d9a05b]/35 text-[#ecc078] hover:bg-[#d9a05b]/12 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Handshake className="w-3.5 h-3.5" />
          {citizen.concededThisCycle
            ? `${ui.pledgedTo} ${tr(`fac_${citizen.faction}`, citizen.faction)}`
            : `${ui.pledgePriority} · ${tr(`fac_${citizen.faction}`, citizen.faction)}`}
        </button>
      </div>
    </aside>
  );
}
