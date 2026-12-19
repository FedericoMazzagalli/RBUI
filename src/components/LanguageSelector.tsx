import React from 'react';
import {Globe} from 'lucide-react';
import {SUPPORTED_LANGUAGES, type LangCode} from '../i18n/translations';

interface LanguageSelectorProps {
  lang: LangCode;
  onChange: (lang: LangCode) => void;
  compact?: boolean;
}

export function LanguageSelector({
  lang,
  onChange,
  compact = false,
}: LanguageSelectorProps) {
  return (
    <label className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#1c1916]/90 border border-[#f4efe8]/16 text-xs text-[#e6ddd0] hover:bg-[#2a2520] transition-colors cursor-pointer shrink-0">
      <Globe className="w-3.5 h-3.5 text-[#d9a05b] shrink-0" />
      <select
        aria-label="Language"
        value={lang}
        onChange={(e) => onChange(e.target.value as LangCode)}
        className="bg-transparent text-xs text-[#f4efe8] focus:outline-none cursor-pointer pr-1"
      >
        {SUPPORTED_LANGUAGES.map((item) => (
          <option
            key={item.code}
            value={item.code}
            className="bg-[#1e1a16] text-[#f4efe8]"
          >
            {compact ? item.code.toUpperCase() : item.nativeName}
          </option>
        ))}
      </select>
    </label>
  );
}
