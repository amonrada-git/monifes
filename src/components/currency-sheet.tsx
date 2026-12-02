"use client";

import { useMemo, useState } from "react";
import { Check, Search, X } from "lucide-react";
import {
  COUNTRIES,
  POPULAR,
  currencyLabel,
  currencyOf,
  flagForCurrency,
  searchCountries,
  type Country,
} from "@/lib/currencies";
import { cn } from "@/lib/utils";

/**
 * Pick your currency: a sheet from the bottom with the one you have now, a
 * search, and every country with its currency — searchable by country or
 * currency, in English, Japanese or Thai, or by code.
 */
export function CurrencySheet({
  value,
  onPick,
  onClose,
}: {
  value: string;
  onPick: (code: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const all = COUNTRIES();
  const current = currencyOf(value);

  const q = query.trim().toLowerCase();
  const matches = useMemo(() => searchCountries(q), [q]);
  const popular = POPULAR.map((r) => all.find((c) => c.region === r)!).filter(Boolean);

  const pick = (c: Country) => {
    onPick(c.currency);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center" role="dialog" aria-label="Choose currency">
      <button aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/25 backdrop-blur-[2px]" />
      <div className="rise relative flex h-[85%] w-full max-w-[390px] flex-col rounded-t-[28px] bg-background pt-4">
        <div className="mx-auto h-1.5 w-10 rounded-full bg-border" />
        <button
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 rounded-full p-1.5 text-muted hover:bg-card"
        >
          <X size={20} />
        </button>

        <div className="px-5">
          <h2 className="mt-3 text-2xl font-medium">Currency</h2>

          {/* What you have now */}
          <div className="raised mt-4 flex items-center gap-3 rounded-2xl px-4 py-3">
            <span className="text-2xl leading-none" aria-hidden>
              {flagForCurrency(current.code)}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[13px] text-muted">Selected</span>
              <span className="truncate text-[15px] font-medium">{current.name}</span>
            </span>
            <span className="tnum text-[15px] font-medium">{currencyLabel(current)}</span>
          </div>

          <label className="well mt-4 flex h-12 items-center gap-2.5 rounded-2xl px-4">
            <Search size={17} className="shrink-0 text-muted" aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search country or currency"
              aria-label="Search country or currency"
              className="min-w-0 flex-1 bg-transparent text-[15px] placeholder:text-muted-2 focus:outline-none"
            />
            {query && (
              <button onClick={() => setQuery("")} aria-label="Clear search" className="text-muted">
                <X size={16} />
              </button>
            )}
          </label>
        </div>

        <div className="no-scrollbar mt-3 flex-1 overflow-y-auto px-5 pb-8">
          {!q && (
            <>
              <Heading>Popular</Heading>
              {popular.map((c) => (
                <Row key={c.region} country={c} on={c.currency === value} onPick={pick} />
              ))}
              <Heading>All countries</Heading>
            </>
          )}
          {matches.map((c) => (
            <Row key={c.region} country={c} on={c.currency === value} onPick={pick} />
          ))}
          {q && matches.length === 0 && (
            <p className="py-10 text-center text-sm text-muted">No country or currency matches “{query.trim()}”.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return <p className="mb-1 mt-4 text-[13px] text-muted first:mt-1">{children}</p>;
}

function Row({ country, on, onPick }: { country: Country; on: boolean; onPick: (c: Country) => void }) {
  const c = currencyOf(country.currency);
  return (
    <button
      onClick={() => onPick(country)}
      aria-pressed={on}
      className={cn(
        "flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left transition active:bg-card",
        on && "bg-card",
      )}
    >
      <span className="text-2xl leading-none" aria-hidden>
        {country.flag}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[15px]">{country.name}</span>
        <span className="truncate text-xs text-muted">{c.name}</span>
      </span>
      <span className="tnum shrink-0 text-sm text-muted">{currencyLabel(c)}</span>
      <span className="flex w-5 shrink-0 justify-center">{on && <Check size={16} strokeWidth={3} />}</span>
    </button>
  );
}
