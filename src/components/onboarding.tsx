"use client";

import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, ChevronLeft, Lock } from "lucide-react";
import { useStore } from "@/lib/store";
import { BUCKETS, Budget, Bucket, DIFFICULTIES, Difficulty, difficultyOf } from "@/lib/types";
import { currencyOf, flagForCurrency, formatMoney } from "@/lib/currencies";
import { planParts, roundForPay, suggestPlan, wealthOf } from "@/lib/plan";
import { cn } from "@/lib/utils";
import { AmountDisplay, Keypad, useAmountInput } from "./keypad";
import { PlanRing, Swatch, useCountUp } from "./plan-ring";
import { WelcomeScenes } from "./welcome-scenes";
import { CurrencySheet } from "./currency-sheet";
import { CharacterBuilder } from "./character-builder";
import { loadMe, saveMe, type Look } from "@/lib/character";

type Step = "hello" | "look" | "welcome" | "income" | "healthy" | "check" | "plan";
const STEPS: Step[] = ["income", "healthy", "check", "plan"];

/** How close are you? From far off to doing better than a healthy month. */
const SCALE = ["Far off", "A bit off", "Close", "Right there", "Doing better"] as const;

/** One question per bucket, against a healthy month's amount. */
const CHECKS: Record<Bucket, { ask: (amount: string) => string; better: string }> = {
  necessities: {
    ask: (a) => `Do rent, food and bills come to about ${a}?`,
    better: "Better means they cost you less.",
  },
  "guilt-free": {
    ask: (a) => `Does your fun spending stay around ${a}?`,
    better: "Better means you spend less on it.",
  },
  investments: {
    ask: (a) => `Do you invest about ${a} a month?`,
    better: "Better means you invest more.",
  },
  savings: {
    ask: (a) => `Do you set aside about ${a} for goals?`,
    better: "Better means you save more.",
  },
};

// A rough "today" from the answers, as a share of the healthy amount, so
// Becoming can show where you started. Spending: off means more. Wealth: off
// means less (far off is nothing at all).
const SPEND_FROM = [1.4, 1.2, 1.05, 1, 0.85];
const WEALTH_FROM = [0, 0.4, 0.8, 1, 1.3];

/** What the answers suggest: a long way off starts gently; already there is ready for more. */
function suggestFrom(answers: number[]): Difficulty {
  const avg = answers.reduce((t, a) => t + a, 0) / answers.length; // 0..4
  return avg < 1.6 ? "easy" : avg >= 3 ? "hard" : "recommended";
}

const WHY: Record<Difficulty, string> = {
  easy: "You’re a way from a healthy month, so let’s start gently — a plan you can keep.",
  recommended: "You’re close already. This is where real change shows.",
  hard: "You’re already doing well. Ready for a challenge?",
};

const SEEN_KEY = "monifes:onboarding:seen";

/** Whether this device has already been through (or skipped) onboarding. */
export function onboardingSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return true; // storage blocked — don't trap anyone in a loop
  }
}

function markSeen() {
  try {
    localStorage.setItem(SEEN_KEY, "1");
  } catch {}
}

/**
 * The first run: you name and make a little clay you; then one number —
 * take-home pay — shows what a healthy month looks like, four quick questions
 * ask how close you are, and the answers suggest a plan (gentle if you're a
 * way off, a challenge if you're already there) that you can still change.
 */
export function Onboarding({
  startAt = "hello",
  onDone,
}: {
  startAt?: Step;
  onDone: () => void;
}) {
  const { data, setBudget, setFinances, updateSettings } = useStore();

  const [step, setStep] = useState<Step>(startAt);
  // The footer steps aside while you scroll down to reach the options, and
  // comes back when you scroll up or reach the end. Remembered per step, so a
  // new step always starts with its button showing.
  const [footerAwayOn, setFooterAwayOn] = useState<Step | null>(null);
  const lastTop = useRef(0);

  function onScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    const delta = el.scrollTop - lastTop.current;
    if (Math.abs(delta) < 6) return;
    lastTop.current = el.scrollTop;
    const atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 8;
    setFooterAwayOn(delta > 0 && !atEnd ? step : null);
  }
  const [me] = useState(loadMe);
  const [name, setName] = useState(me.name);
  const [look, setLook] = useState<Look>(me.look);
  // Pay that changes month to month: ask for a typical month instead.
  const [varies, setVaries] = useState(false);
  // Typed per month or per year (a year is split into twelve; the plan is monthly).
  const [period, setPeriod] = useState<"month" | "year">("month");
  const [picking, setPicking] = useState(false);
  const [currencyCode, setCurrencyCode] = useState(data.settings.currency);
  const [difficulty, setDifficulty] = useState<Difficulty>(data.settings.difficulty);
  const currency = currencyOf(currencyCode);
  const pay = useAmountInput(currency.decimals, data.income ? String(data.income) : "");
  // The four "how close are you?" answers (index into SCALE).
  const [answers, setAnswers] = useState<Partial<Record<Bucket, number>>>({});
  const [suggested, setSuggested] = useState<Difficulty | null>(null);

  const perMonth = (n: number) => {
    const f = 10 ** currency.decimals;
    return Math.round((n / 12) * f) / f;
  };
  const income = period === "year" ? perMonth(pay.amount) : pay.amount;
  const plan = useMemo(
    () => suggestPlan(income, difficulty),
    [income, difficulty],
  );
  // A healthy month for this pay: what the questions measure against.
  const healthy = useMemo(() => suggestPlan(income, "recommended"), [income]);

  function answer(bucket: Bucket, a: number) {
    setAnswers((prev) => ({ ...prev, [bucket]: a }));
  }

  function showSuggestion() {
    const picked = BUCKETS.map((b) => answers[b.key] ?? 2);
    const d = suggestFrom(picked);
    setSuggested(d);
    setDifficulty(d);
    setStep("plan");
  }

  function meet() {
    saveMe({ name: name.trim(), look });
    setStep("look");
  }

  function finish() {
    markSeen();
    onDone();
  }

  function acceptPlan() {
    updateSettings({ currency: currencyCode, difficulty });
    setBudget(plan);
    // where you started, roughly, from the answers — only if all four were given
    const all = BUCKETS.every((b) => answers[b.key] !== undefined);
    const baseline = all
      ? (Object.fromEntries(
          BUCKETS.map((b) => {
            const from = b.side === "wealth" ? WEALTH_FROM : SPEND_FROM;
            return [b.key, roundForPay(healthy[b.key] * from[answers[b.key]!], income)];
          }),
        ) as unknown as Budget)
      : undefined;
    setFinances(baseline ? { income, baseline } : { income });
    finish();
  }

  const back: Partial<Record<Step, Step>> = {
    look: "hello",
    income: startAt === "hello" ? "welcome" : undefined,
    healthy: "income",
    plan: "check",
  };

  function goBack() {
    if (step === "check") return setStep("healthy");
    const prev = back[step];
    if (prev) setStep(prev);
  }

  const screen = (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      {step !== "welcome" && step !== "hello" && (
        <header className="flex items-center justify-between px-3 pb-1 pt-4">
          <button
            onClick={goBack}
            aria-label="Back"
            className={cn("rounded-full p-2 text-muted", !back[step] && step !== "check" && "invisible")}
          >
            <ChevronLeft size={22} />
          </button>
          <div className={cn("flex gap-1.5", !STEPS.includes(step) && "invisible")} aria-hidden>
            {STEPS.map((s) => (
              <span
                key={s}
                className={cn(
                  "h-1.5 w-1.5 rounded-full transition-colors",
                  STEPS.indexOf(s) <= STEPS.indexOf(step) ? "bg-foreground" : "bg-muted-2/60",
                )}
              />
            ))}
          </div>
          <button
            onClick={finish}
            className="px-2 py-2 text-sm text-muted"
          >
            Skip
          </button>
        </header>
      )}

      <div
        onScroll={onScroll}
        data-footer={footerAwayOn === step ? "away" : "shown"}
        className="group/steps no-scrollbar flex flex-1 flex-col overflow-y-auto px-6"
      >
        {step === "hello" && (
          <div key="hello" className="rise flex flex-1 flex-col pt-14">
            <h1 className="text-[32px] font-medium leading-[1.15]">Welcome to monifes</h1>
            <p className="mt-2 text-[17px] text-muted">What should we call you?</p>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 24))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && name.trim()) meet();
              }}
              placeholder="Your name"
              autoComplete="given-name"
              aria-label="Your name"
              className="well mt-8 h-14 rounded-2xl px-5 text-xl placeholder:text-muted-2 focus:outline-none"
            />
            <p className="mt-3 text-sm text-muted">A first name or nickname. Only you see it.</p>
            <Footer below={<TextButton onClick={finish}>Skip for now</TextButton>}>
              <PrimaryButton disabled={!name.trim()} onClick={meet}>
                Continue
              </PrimaryButton>
            </Footer>
          </div>
        )}

        {step === "look" && (
          <div key="look" className="rise flex flex-1 flex-col pt-2">
            <h1 className="text-[28px] font-medium leading-tight">
              {name.trim() ? `Which one feels like you, ${name.trim()}?` : "Which one feels like you?"}
            </h1>
            <p className="mt-2 text-sm text-muted">
              Pick a little you for the journey. You can change it any time.
            </p>
            <div className="mt-5">
              <CharacterBuilder look={look} onChange={setLook} name={name.trim()} />
            </div>
            <Footer>
              <PrimaryButton
                onClick={() => {
                  saveMe({ name: name.trim(), look });
                  setStep("welcome");
                }}
              >
                That’s me
              </PrimaryButton>
            </Footer>
          </div>
        )}

        {step === "welcome" && (
          <Welcome name={name.trim()} look={look} onBegin={() => setStep("income")} onSkip={finish} />
        )}

        {step === "income" && (
          <div key="income" className="rise flex flex-1 flex-col pt-4">
            <h1 className="text-[28px] font-medium leading-tight">
              {period === "year"
                ? "What do you take home in a year?"
                : varies
                  ? "What lands in a typical month?"
                  : "What lands in your account each month?"}
            </h1>
            <p className="mt-2 text-sm text-muted">
              {period === "year"
                ? "After tax. We’ll split it into months for you."
                : varies
                  ? "Think of an ordinary month — not your best or your worst."
                  : "Your take-home pay, after tax."}
            </p>

            <div className="mt-5 flex items-center justify-between gap-3">
              <div className="tray inline-flex gap-1 rounded-2xl p-1" role="radiogroup" aria-label="Per">
                {(["month", "year"] as const).map((p) => (
                  <button
                    key={p}
                    role="radio"
                    aria-checked={period === p}
                    onClick={() => {
                      if (p === period) return;
                      // carry the number across: a month ×12, a year ÷12
                      if (pay.amount > 0)
                        pay.setValue(String(p === "year" ? pay.amount * 12 : perMonth(pay.amount)));
                      setPeriod(p);
                    }}
                    className={cn(
                      "h-9 rounded-xl px-4 text-[13px] transition",
                      period === p ? "key-on" : "text-muted",
                    )}
                  >
                    {p === "month" ? "Monthly" : "Yearly"}
                  </button>
                ))}
              </div>
              <button
                onClick={() => setPicking(true)}
                aria-label={`Currency: ${currency.name}. Change`}
                className="raised flex h-11 items-center gap-2 rounded-2xl pl-3 pr-2.5 text-[13px] transition active:scale-[0.98]"
              >
                <span className="text-lg leading-none" aria-hidden>
                  {flagForCurrency(currency.code)}
                </span>
                <span className="tnum font-medium">{currency.code}</span>
                <ChevronDown size={15} className="text-muted" />
              </button>
            </div>

            <div className="mt-auto pt-8">
              <AmountDisplay symbol={currency.symbol} value={pay.value} />
              <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-muted">
                <Lock size={12} aria-hidden />
                A rough number is fine. Only you can see it.
              </p>
              <div className="mt-6">
                <Keypad allowDecimal={currency.decimals > 0} onPress={pay.press} />
              </div>
            </div>
            <Footer
              className="mt-0"
              below={
                period === "year" ? (
                  <p className="text-sm text-muted">
                    {income > 0 ? `That’s about ${formatMoney(income, currencyCode)} a month` : ""}
                  </p>
                ) : (
                <button
                  role="checkbox"
                  aria-checked={varies}
                  onClick={() => setVaries((v) => !v)}
                  className="flex items-center gap-2 px-3 py-1.5 text-sm text-muted"
                >
                  <span
                    className={cn(
                      "flex h-[18px] w-[18px] items-center justify-center rounded-[6px] border border-muted-2 transition",
                      varies && "border-foreground bg-foreground text-background",
                    )}
                  >
                    {varies && <Check size={12} strokeWidth={3} />}
                  </span>
                  My pay changes month to month
                </button>
                )
              }
            >
              <PrimaryButton
                disabled={income <= 0}
                onClick={() => setStep("healthy")}
              >
                Show me
              </PrimaryButton>
            </Footer>
          </div>
        )}

        {step === "healthy" && (
          <div key="healthy" className="rise flex flex-1 flex-col pt-4">
            <p className="text-sm text-muted">For {formatMoney(income, currencyCode)} a month</p>
            <h1 className="mt-1 text-[28px] font-medium leading-tight">
              Here’s what a healthy month looks like.
            </h1>
            <PlanRing
              parts={planParts(healthy, income)}
              label={`A healthy month for ${formatMoney(income, currencyCode)}, split into four`}
              className="mt-7"
            >
              <span className="tnum text-xl font-medium">{formatMoney(income, currencyCode)}</span>
              <span className="mt-0.5 text-xs text-muted">take-home</span>
            </PlanRing>
            <ul className="mt-7 flex flex-col gap-3">
              {BUCKETS.map((b) => (
                <PlanRow
                  key={b.key}
                  bucket={b.key}
                  label={b.label}
                  amount={healthy[b.key]}
                  share={healthy[b.key] / income}
                  currency={currencyCode}
                />
              ))}
            </ul>
            <p className="mt-6 text-sm leading-relaxed text-muted">
              Next, four quick questions on how close you are today. There are no wrong answers.
            </p>
            <Footer>
              <PrimaryButton onClick={() => setStep("check")}>See how I compare</PrimaryButton>
            </Footer>
          </div>
        )}

        {step === "check" && (
          <HowClose
            healthy={healthy}
            currency={currencyCode}
            answers={answers}
            onAnswer={answer}
            onDone={showSuggestion}
          />
        )}

        {step === "plan" && (
          <PlanReveal
            income={income}
            plan={plan}
            currency={currencyCode}
            difficulty={difficulty}
            suggested={suggested}
            onDifficulty={setDifficulty}
            onAccept={acceptPlan}
          />
        )}
      </div>
    </div>
  );

  const sheet = picking && (
    <CurrencySheet
      value={currencyCode}
      onPick={(code) => {
        setCurrencyCode(code);
        // keep the number; drop decimals the new currency doesn't use
        const d = currencyOf(code).decimals;
        const [whole, frac] = pay.value.split(".");
        pay.setValue(frac === undefined ? whole : d === 0 ? whole : `${whole}.${frac.slice(0, d)}`);
      }}
      onClose={() => setPicking(false)}
    />
  );

  // Above the whole phone, tab bar included — not just the scrolling page.
  const host = typeof document === "undefined" ? null : document.getElementById("phone");
  const all = (
    <>
      {screen}
      {sheet}
    </>
  );
  return host ? createPortal(all, host) : all;
}

function Welcome({
  name,
  look,
  onBegin,
  onSkip,
}: {
  name: string;
  look: Look;
  onBegin: () => void;
  onSkip: () => void;
}) {
  return (
    <div className="rise flex flex-1 flex-col pt-10">
      <p className="text-sm text-muted">{name ? `Hi, ${name}` : "monifes"}</p>
      <h1 className="mt-3 text-[32px] font-medium leading-[1.15]">
        See who you could become.
      </h1>
      <p className="mt-3 text-pretty text-[15px] leading-relaxed text-muted">
        It starts with what you take home each month. Only you can see it.
      </p>

      <WelcomeScenes look={look} className="mt-6" />

      <Footer below={<TextButton onClick={onSkip}>Skip for now</TextButton>}>
        <PrimaryButton onClick={onBegin}>Begin</PrimaryButton>
      </Footer>
    </div>
  );
}

function PlanReveal({
  income,
  plan,
  currency,
  difficulty,
  suggested,
  onDifficulty,
  onAccept,
}: {
  income: number;
  plan: Budget;
  currency: string;
  difficulty: Difficulty;
  /** What the answers pointed to, if they were given. */
  suggested: Difficulty | null;
  onDifficulty: (d: Difficulty) => void;
  onAccept: () => void;
}) {
  const wealth = useCountUp(wealthOf(plan));

  return (
    <div key="plan" className="rise flex flex-1 flex-col pt-4">
      <p className="text-sm text-muted">
        {suggested ? "Suggested for" : "Your plan for"} {formatMoney(income, currency)}
      </p>
      <h1 className="mt-1 text-[28px] font-medium leading-tight">
        Build <span className="tnum">{formatMoney(wealth, currency)}</span> of wealth{" "}
        <span className="block">every month.</span>
      </h1>
      <p className="tnum mt-2 text-sm text-muted">
        {formatMoney(plan.investments, currency)} invested · {formatMoney(plan.savings, currency)} saved
        for goals
      </p>
      {suggested && (
        <p className="mt-4 text-[15px] leading-relaxed">
          {difficulty === suggested
            ? WHY[suggested]
            : `You chose ${difficultyOf(difficulty).label}. Your answers suggested ${difficultyOf(suggested).label} — it’s yours to choose.`}
        </p>
      )}

      <PlanRing
        parts={planParts(plan, income)}
        label={`Your take-home pay of ${formatMoney(income, currency)} split into four buckets`}
        className="mt-7"
      >
        <span className="tnum text-xl font-medium">{formatMoney(income, currency)}</span>
        <span className="mt-0.5 text-xs text-muted">take-home</span>
      </PlanRing>

      <ul className="mt-7 flex flex-col gap-3">
        {BUCKETS.map((b) => (
          <PlanRow
            key={b.key}
            bucket={b.key}
            label={b.label}
            amount={plan[b.key]}
            share={plan[b.key] / income}
            currency={currency}
          />
        ))}
      </ul>

      <div className="mt-7">
        <p className="text-[13px] font-medium text-muted">Need : Want target</p>
        <div className="tray mt-2 grid grid-cols-3 gap-1 rounded-2xl p-1">
          {DIFFICULTIES.map((d) => (
            <button
              key={d.key}
              onClick={() => onDifficulty(d.key)}
              className={cn(
                "flex flex-col items-center rounded-xl py-2.5 transition",
                d.key === difficulty ? "key-on" : "text-foreground",
              )}
            >
              <span className="tnum text-[15px] font-medium">{d.ratio}</span>
              <span className={cn("text-[11px]", d.key === difficulty ? "opacity-70" : "text-muted")}>
                {d.key === suggested ? `${d.label} · suggested` : d.label}
              </span>
            </button>
          ))}
        </div>
      </div>

      <Footer below={<p className="text-xs text-muted">You can change it any time in Becoming.</p>}>
        <PrimaryButton onClick={onAccept}>Use this plan</PrimaryButton>
      </Footer>
    </div>
  );
}

function PlanRow({
  bucket,
  label,
  amount,
  share,
  currency,
}: {
  bucket: Bucket;
  label: string;
  amount: number;
  share: number;
  currency: string;
}) {
  const shown = useCountUp(amount);
  return (
    <li className="flex items-center gap-3">
      <Swatch kind={bucket} />
      <span className="flex-1 text-[15px] font-medium">{label}</span>
      <span className="tnum w-10 text-right text-sm text-muted">{Math.round(share * 100)}%</span>
      <span className="tnum w-28 text-right text-[15px] font-medium">
        {formatMoney(shown, currency)}
      </span>
    </li>
  );
}

/**
 * "How close are you today?" — all four buckets on one page, each against a
 * healthy month, on a five-step scale from far off to doing better. Every
 * answer gets a small, kind reaction (stars for doing better), and the page
 * glides on to the next question.
 */
function HowClose({
  healthy,
  currency,
  answers,
  onAnswer,
  onDone,
}: {
  healthy: Budget;
  currency: string;
  answers: Partial<Record<Bucket, number>>;
  onAnswer: (bucket: Bucket, a: number) => void;
  onDone: () => void;
}) {
  const cards = useRef<(HTMLDivElement | null)[]>([]);
  const done = BUCKETS.every((b) => answers[b.key] !== undefined);

  function pick(i: number, a: number) {
    const first = answers[BUCKETS[i].key] === undefined;
    const last = BUCKETS.every((b, j) => j === i || answers[b.key] !== undefined);
    onAnswer(BUCKETS[i].key, a);
    if (!first) return;
    // the first answer to a question carries you on to the next one; the
    // last carries you to the end, which brings the button back
    const behavior = reduceMotion() ? "auto" : "smooth";
    const next = cards.current[i + 1];
    setTimeout(() => {
      if (last) cards.current[i]?.closest("[data-footer]")?.scrollTo({ top: 1e6, behavior });
      else next?.scrollIntoView({ behavior, block: "center" });
    }, 650);
  }

  return (
    <div className="rise flex flex-1 flex-col pt-4">
      <h1 className="text-[28px] font-medium leading-tight">How close are you today?</h1>
      <p className="mt-2 text-sm text-muted">Compared with a healthy month. There are no wrong answers.</p>

      <div className="mt-6 flex flex-col gap-3">
        {BUCKETS.map((b, i) => {
          const value = answers[b.key];
          return (
            <div
              key={b.key}
              ref={(el) => {
                cards.current[i] = el;
              }}
              className="raised rounded-[22px] px-4 pb-3 pt-4"
            >
              <div className="flex items-center gap-2 text-[13px] text-muted">
                <Swatch kind={b.key} />
                <span className="flex-1">{b.label}</span>
                <span className="tnum">{formatMoney(healthy[b.key], currency)}</span>
              </div>
              <p className="mt-2 text-[17px] font-medium leading-snug">
                {CHECKS[b.key].ask(formatMoney(healthy[b.key], currency))}
              </p>
              <p className="mt-1 text-xs text-muted">{CHECKS[b.key].better}</p>
              <Scale label={b.label} value={value} onPick={(a) => pick(i, a)} />
            </div>
          );
        })}
      </div>

      <Footer
        below={
          !done && (
            <p className="text-xs text-muted">
              {BUCKETS.filter((b) => answers[b.key] !== undefined).length} of 4 answered
            </p>
          )
        }
      >
        <PrimaryButton disabled={!done} onClick={onDone}>
          See my plan
        </PrimaryButton>
      </Footer>
    </div>
  );
}

const reduceMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The five steps, as keys that grow from far off to doing better — each answer reacts. */
function Scale({
  label,
  value,
  onPick,
}: {
  label: string;
  value: number | undefined;
  onPick: (a: number) => void;
}) {
  // bumps on every tap, so the same answer tapped again plays again
  const [burst, setBurst] = useState(0);
  return (
    <div className="mt-3">
      <div className="tray grid grid-cols-5 gap-1 rounded-2xl p-1" role="radiogroup" aria-label={`${label}: how close are you?`}>
        {SCALE.map((s, i) => {
          const on = value === i;
          return (
            <button
              key={s}
              role="radio"
              aria-checked={on}
              aria-label={s}
              onClick={() => {
                onPick(i);
                setBurst((n) => n + 1);
              }}
              className={cn(
                "relative flex h-11 items-center justify-center rounded-xl transition",
                on ? "key-on" : "text-muted",
              )}
            >
              <span
                key={on ? burst : "idle"}
                className={cn(
                  "rounded-full",
                  on ? "bg-background" : "bg-muted-2",
                  on && ["react-settle", "react-settle", "react-bounce", "react-bounce", "react-bounce"][i],
                )}
                style={{ width: 6 + i * 3, height: 6 + i * 3 }}
              />
              {on && i === 3 && <span key={`r${burst}`} aria-hidden className="react-ripple" />}
              {on && i === 4 && <Stars key={`s${burst}`} />}
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 flex items-center justify-between px-1 text-xs text-muted">
        <span>Far off</span>
        <span key={value ?? "none"} className="rise text-[13px] font-medium text-foreground">
          {value === undefined ? "" : SCALE[value]}
        </span>
        <span>Better</span>
      </div>
    </div>
  );
}

/** A little burst of gold stars from the key: doing better than a healthy month. */
const STARS = Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2 - Math.PI / 2 + (i % 2 ? 0.25 : -0.1);
  const d = 44 + (i % 3) * 16;
  return { x: Math.cos(a) * d, y: Math.sin(a) * d - 14, size: 13 + (i % 3) * 4, delay: (i % 3) * 50, spin: (i % 2 ? 1 : -1) * 140 };
});

function Stars() {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
      {STARS.map((s, i) => (
        <svg
          key={i}
          viewBox="0 0 24 24"
          width={s.size}
          height={s.size}
          className="react-star absolute"
          style={
            {
              "--x": `${s.x}px`,
              "--y": `${s.y}px`,
              "--spin": `${s.spin}deg`,
              animationDelay: `${s.delay}ms`,
            } as React.CSSProperties
          }
        >
          <path
            d="M12 2.5l2.7 6.2 6.8.6-5.1 4.5 1.5 6.6L12 17l-5.9 3.4 1.5-6.6-5.1-4.5 6.8-.6z"
            fill="#f2c14e"
            stroke="#c98a1e"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        </svg>
      ))}
    </span>
  );
}

/**
 * The bottom of every step: pinned to the screen's foot, one height on every
 * screen — the main button, then a line below it (a quiet link, a note, or
 * nothing) — so the button never moves from step to step. Slides away while
 * you scroll down (see `onScroll`).
 */
function Footer({
  children,
  below,
  className,
}: {
  children: React.ReactNode;
  below?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "sticky bottom-0 z-10 -mx-6 mt-auto bg-linear-to-t from-background from-75% to-transparent px-6 pb-6 pt-6",
        "transition duration-300 ease-out motion-reduce:transition-none",
        "group-data-[footer=away]/steps:pointer-events-none group-data-[footer=away]/steps:translate-y-full group-data-[footer=away]/steps:opacity-0",
        className,
      )}
    >
      {children}
      <div className="mt-2 flex h-8 items-center justify-center text-center">{below}</div>
    </div>
  );
}

function TextButton({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} className="px-3 py-1.5 text-sm text-muted">
      {children}
    </button>
  );
}

function PrimaryButton({
  children,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="h-14 w-full btn-ink rounded-2xl text-lg font-medium transition active:scale-[0.98] disabled:opacity-30"
    >
      {children}
    </button>
  );
}
