import React from 'react';
import {X, MessageCircle, Handshake, Ear} from 'lucide-react';
import {getMoodLabel} from '../game/simulation';
import type {Citizen, Proposal, VoteChoice} from '../game/types';
import type {UiStrings} from '../i18n/translations';

interface CitizenInspectorProps {
  citizen: Citizen | null;
  proposal: Proposal | null;
  predictedVote: VoteChoice;
  influence: number;
  canAct: boolean;
  ui: UiStrings;
  tr: (key: string, fallback: string) => string;
  onClose: () => void;
  onListen: (id: string) => void;
  onPersuade: (id: string) => void;
  onConcede: (id: string) => void;
}

export function CitizenInspector({
  citizen,
  proposal,
  predictedVote,
  influence,
  canAct,
  ui,
  tr,
  onClose,
  onListen,
  onPersuade,
  onConcede,
}: CitizenInspectorProps) {
  if (!citizen) return null;
  const moodLabel = ui.moods[getMoodLabel(citizen.mood)];
  const voteMeta =
    predictedVote === 'yes'
      ? {text: ui.leaningYes, color: 'text-[#6ad0a0]'}
      : predictedVote === 'no'
        ? {text: ui.leaningNo, color: 'text-[#ef897a]'}
        : {text: ui.undecided, color: 'text-[#ecc078]'};

  return (
    <aside
      aria-label={citizen.name}
      className="fixed top-[72px] end-4 bottom-[106px] z-30 w-[332px] max-w-[90vw] flex flex-col bg-[#1e1a16]/94 border border-[#f4efe8]/16 rounded-xl text-[#f4efe8] shadow-2xl overflow-hidden"
    >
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

      <div className="flex-1 overflow-y-auto rbui-scroll px-5 py-4 space-y-4">
        <div className="grid grid-cols-3 gap-3 text-xs border-b border-[#f4efe8]/10 pb-3.5">
          <div>
            <p className="text-[#a89b89]">{ui.mood}</p>
            <p className="font-mono-num text-sm text-[#f4efe8] mt-0.5">
              {citizen.mood}
            </p>
            <p className="text-[11px] text-[#cbbda9]">{moodLabel}</p>
          </div>
          <div>
            <p className="text-[#a89b89]">{ui.trust}</p>
            <p className="font-mono-num text-sm text-[#f4efe8] mt-0.5">
              {citizen.trust}
            </p>
            <p className="text-[11px] text-[#cbbda9]">{ui.inAssembly}</p>
          </div>
          <div>
            <p className="text-[#a89b89]">{ui.stance}</p>
            <p className={`text-xs font-semibold mt-1 ${voteMeta.color}`}>
              {voteMeta.text}
            </p>
          </div>
        </div>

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

      <div className="p-4 border-t border-[#f4efe8]/12 bg-[#171411] space-y-2">
        <div className="flex gap-2">
          <button
            onClick={() => onListen(citizen.id)}
            disabled={!canAct || citizen.listenedThisCycle}
            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-medium border border-[#f4efe8]/20 text-[#f4efe8] hover:bg-[#f4efe8]/10 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Ear className="w-3.5 h-3.5" />
            {citizen.listenedThisCycle ? ui.listened : ui.listenFree}
          </button>
          <button
            onClick={() => onPersuade(citizen.id)}
            disabled={!canAct || citizen.persuadedThisCycle || influence < 1}
            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-semibold bg-[#d9a05b] text-[#1c1916] hover:bg-[#e5b272] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            {citizen.persuadedThisCycle ? ui.persuaded : ui.persuade}
          </button>
        </div>
        <button
          onClick={() => onConcede(citizen.id)}
          disabled={!canAct || citizen.concededThisCycle || influence < 1}
          className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-medium border border-[#d9a05b]/35 text-[#ecc078] hover:bg-[#d9a05b]/12 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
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
