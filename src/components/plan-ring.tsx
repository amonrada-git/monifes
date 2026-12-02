"use client";

import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { BUCKETS, type Budget } from "@/lib/types";
import { totalOf, wealthOf, type PlanPart, type PlanKind } from "@/lib/plan";

/**
 * Income as one ring — a tactile dial. The track is a groove pressed into the
 * surface; each bucket is a rounded, raised piece set into it, clockwise from
 * 12 o'clock, shaded by what it does:
 *   stone    — Necessities
 *   graphite — Guilt-free
 *   ink      — Investments  } wealth: the darkest, glossiest pieces, so what
 *   soft ink — Savings goals}  you build is what the eye finds first
 * Whatever no bucket covers stays as the empty groove. The centre is a raised
 * disc for the number. The ring sweeps open on first show and glides when the
 * plan changes.
 */

const TAU = Math.PI * 2;

/** Each piece's clay: top-lit gradient stops (light → shade). */
const TONE: Record<PlanKind, [string, string]> = {
  necessities: ["#c9c5bc", "#a9a59c"],
  "guilt-free": ["#8f8c86", "#6b6964"],
  investments: ["#3b3a37", "#0d0d0c"],
  savings: ["#64625e", "#3f3e3b"],
};

/** An arc along radius r from angle a0 to a1, clockwise (drawn as a stroke). */
function arcPath(c: number, r: number, a0: number, a1: number): string {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const p = (a: number) => `${(c + r * Math.cos(a)).toFixed(2)} ${(c + r * Math.sin(a)).toFixed(2)}`;
  return `M ${p(a0)} A ${r} ${r} 0 ${large} 1 ${p(a1)}`;
}

const SIZES = {
  lg: { size: 232, groove: 30, piece: 19, gap: 6 },
  sm: { size: 136, groove: 18, piece: 11, gap: 4 },
};

export function PlanRing({
  parts,
  size = "lg",
  label,
  focus,
  className,
  children,
}: {
  parts: PlanPart[]; // shares 0..1, in bucket order
  size?: "lg" | "sm";
  label: string;
  /** Light up one piece; the others step back. */
  focus?: PlanKind;
  className?: string;
  children?: React.ReactNode; // shown on the centre disc
}) {
  const { size: px, groove, piece, gap } = SIZES[size];
  const id = useId().replace(/:/g, "");
  const c = px / 2;
  const rm = c - 2 - groove / 2; // the groove's (and pieces') centre line
  const hole = rm - groove / 2; // inner edge of the groove
  const tweened = useTweened(parts.map((p) => p.share));
  // Parts can change length (e.g. empty → a plan) a frame before the tween does.
  const shares = parts.map((_, i) => tweened[i] ?? 0);

  // Round caps reach half a piece past each end; leave room for them and a gap.
  const capA = piece / 2 / rm;
  const gapA = gap / rm;
  const drawn = shares.filter((s) => s > 0.002).length;

  // Each piece starts where the ones before it end, from 12 o'clock.
  const starts = shares.map((_, i) => -Math.PI / 2 + shares.slice(0, i).reduce((t, s) => t + s, 0) * TAU);
  const pieces = parts.map((p, i) => {
    if (shares[i] <= 0.002) return null;
    const span = shares[i] * TAU;
    const common = {
      fill: "none",
      stroke: `url(#${id}-${p.kind})`,
      strokeWidth: piece,
      strokeLinecap: "round" as const,
      opacity: focus && focus !== p.kind ? 0.1 : 1,
      style: { transition: "opacity 300ms ease" },
    };
    if (drawn === 1 && shares[i] >= 0.999) {
      return <circle key={p.kind} cx={c} cy={c} r={rm} {...common} />;
    }
    const inset = drawn === 1 ? capA : capA + gapA / 2;
    const a0 = starts[i] + inset;
    const a1 = Math.max(a0 + 0.0001, starts[i] + span - inset); // a tiny share is a dot
    return <path key={p.kind} d={arcPath(c, rm, a0, a1)} {...common} />;
  });

  return (
    <div
      className={cn("relative mx-auto", className)}
      style={{ width: px, height: px }}
      role="img"
      aria-label={label}
    >
      <svg width={px} height={px} viewBox={`0 0 ${px} ${px}`} aria-hidden className="overflow-visible">
        <defs>
          {/* top-lit clay for each piece: light from above, across the ring */}
          {(Object.keys(TONE) as PlanKind[]).map((k) => (
            <linearGradient key={k} id={`${id}-${k}`} x1="0" y1="0" x2="0" y2={px} gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor={TONE[k][0]} />
              <stop offset="1" stopColor={TONE[k][1]} />
            </linearGradient>
          ))}
          {/* a groove pressed in: shade under its top edge, light along its bottom */}
          <filter id={`${id}-in`} x="-10%" y="-10%" width="120%" height="120%">
            <feComponentTransfer in="SourceAlpha" result="hole">
              <feFuncA type="table" tableValues="1 0" />
            </feComponentTransfer>
            <feGaussianBlur in="hole" stdDeviation={size === "lg" ? 2.2 : 1.4} />
            <feOffset dy={size === "lg" ? 2 : 1.2} result="blur" />
            <feFlood floodColor="rgb(60 52 40)" floodOpacity="0.3" />
            <feComposite in2="blur" operator="in" />
            <feComposite in2="SourceAlpha" operator="in" result="shade" />
            <feMerge>
              <feMergeNode in="SourceGraphic" />
              <feMergeNode in="shade" />
            </feMerge>
          </filter>
          {/* pieces and the centre disc stand slightly proud */}
          <filter id={`${id}-up`} x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy={size === "lg" ? 1.5 : 1} stdDeviation={size === "lg" ? 1.6 : 1} floodColor="rgb(40 34 26)" floodOpacity="0.28" />
          </filter>
          <radialGradient id={`${id}-disc`} cx="50%" cy="35%" r="70%">
            <stop offset="0" stopColor="#fdfcfa" />
            <stop offset="1" stopColor="#f1efea" />
          </radialGradient>
        </defs>

        {/* the groove — income nothing is assigned to shows as its empty channel */}
        <circle
          cx={c}
          cy={c}
          r={rm}
          fill="none"
          stroke="#e7e5df"
          strokeWidth={groove}
          filter={`url(#${id}-in)`}
        />
        {/* a hairline of light on the surface round the groove's lower rim */}
        <circle cx={c} cy={c} r={rm + groove / 2 + 0.5} fill="none" stroke="#fff" strokeOpacity="0.7" strokeWidth={1} />

        <g filter={`url(#${id}-up)`}>{pieces}</g>

        {/* the centre disc */}
        <circle
          cx={c}
          cy={c}
          r={hole - (size === "lg" ? 9 : 6)}
          fill={`url(#${id}-disc)`}
          filter={`url(#${id}-up)`}
        />
      </svg>
      {children && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          {children}
        </div>
      )}
    </div>
  );
}

/** The key beside each bucket — a tiny piece of its clay. */
export function Swatch({ kind }: { kind: PlanKind }) {
  const [light, shade] = TONE[kind];
  return (
    <span
      aria-hidden
      className="h-3 w-3 shrink-0 rounded-full shadow-[0_1px_1.5px_rgb(40_34_26/0.3),inset_0_1px_0_rgb(255_255_255/0.25)]"
      style={{ background: `linear-gradient(180deg, ${light}, ${shade})` }}
    />
  );
}

/** The share of pay that builds wealth — the number the hole is for. */
export function WealthShare({ budget, income }: { budget: Budget; income: number }) {
  const pct = Math.round((wealthOf(budget) / Math.max(income, totalOf(budget), 1)) * 100);
  return (
    <>
      <span className="tnum text-lg font-medium">{pct}%</span>
      <span className="text-[11px] leading-tight text-muted">builds wealth</span>
    </>
  );
}

/** A compact key for rings shown without their bucket list. */
export function RingKey({ className }: { className?: string }) {
  return (
    <ul className={cn("grid grid-cols-2 gap-x-4 gap-y-2", className)}>
      {BUCKETS.map((b) => (
        <li key={b.key} className="flex items-center gap-2 text-xs text-muted">
          <Swatch kind={b.key} />
          {b.label}
        </li>
      ))}
    </ul>
  );
}

const reduceMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const ease = (t: number) => 1 - Math.pow(1 - t, 3);

/** Numbers that glide to new values together (easeOutCubic). Starts from 0. */
function useTweened(targets: number[], duration = 700): number[] {
  const [shown, setShown] = useState(() => targets.map(() => 0));
  const from = useRef(shown);
  const key = targets.join(",");

  useEffect(() => {
    const goal = key.split(",").map(Number);
    const origin = goal.map((_, i) => from.current[i] ?? 0);
    const start = performance.now();
    const reduce = reduceMotion();
    let id = 0;
    const tick = (now: number) => {
      const t = reduce ? 1 : Math.min(1, (now - start) / duration);
      const v = goal.map((g, i) => origin[i] + (g - origin[i]) * ease(t));
      from.current = v;
      setShown(v);
      if (t < 1) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [key, duration]);

  return shown;
}

/** A number that glides to its new value (easeOutCubic, ~0.7s). */
export function useCountUp(target: number, duration = 700): number {
  const [shown, setShown] = useState(0);
  const from = useRef(0);

  useEffect(() => {
    const start = performance.now();
    const origin = from.current;
    const reduce = reduceMotion();
    let id = 0;
    const tick = (now: number) => {
      const t = reduce ? 1 : Math.min(1, (now - start) / duration);
      const v = origin + (target - origin) * ease(t);
      from.current = v;
      setShown(v);
      if (t < 1) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [target, duration]);

  return shown;
}
