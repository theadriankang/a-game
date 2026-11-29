"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion, type Variants } from "motion/react";
import { BackgroundStep } from "./steps/background-step";
import { CreditsStep } from "./steps/credits-step";
import { DegreeStep } from "./steps/degree-step";
import { ResidenceStep } from "./steps/residence-step";
import { ReviewStep } from "./steps/review-step";
import { AutoHeight, EASE } from "./transitions";
import { useOnboardingState, type StepId } from "./use-onboarding-state";

const STEP_META: Record<StepId, { label: string; title: string; description: string }> = {
  degree: {
    label: "Degree",
    title: "Your degree",
    description: "Which programme are you in, and when did you start?",
  },
  background: {
    label: "Background",
    title: "Your background",
    description: "How did you get into NUS? Pick everything that applies. It decides which exemptions we look up.",
  },
  credits: {
    label: "Credits",
    title: "Credits and exemptions",
    description: "Confirm the exemptions that apply to you. Untick anything that isn't on your Transfer Credit Report.",
  },
  residence: {
    label: "College",
    title: "Residential college",
    description: "Colleges have their own course requirements. If you're in one, we'll reserve spots for them in your plan.",
  },
  review: {
    label: "Review",
    title: "Review and save",
    description: "Check everything looks right. Your S/U budget is worked out from your answers.",
  },
};

// Steps slide in from the side they're heading towards and out the other way, so Back feels like Back.
const slide: Variants = {
  enter: (dir: number) => ({ opacity: 0, x: dir * 28 }),
  center: { opacity: 1, x: 0, transition: { duration: 0.3, ease: EASE } },
  exit: (dir: number) => ({ opacity: 0, x: dir * -28, transition: { duration: 0.15, ease: "easeIn" } }),
};

// Long enough for the old step to leave and the new one to arrive; only used to switch the height animation off again.
const SETTLE_MS = 700;
// Ignore a second click on Next/Back that lands while the step is still changing (a double-click would skip one).
const NAV_LOCK_MS = 350;

function Progress({ steps, index, onJump }: { steps: StepId[]; index: number; onJump: (id: StepId) => void }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between text-[12px] text-text3">
        <span>
          Step {index + 1} of {steps.length}
        </span>
        <span className="font-medium text-text2">{STEP_META[steps[index]].label}</span>
      </div>
      <ol className="flex gap-1.5" aria-label="Progress">
        {steps.map((id, i) => (
          <motion.li key={id} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="min-w-0 flex-1">
            {/* Finished steps are buttons that go back to them; the padding makes the thin bar easy to hit. */}
            <button
              type="button"
              disabled={i >= index}
              onClick={() => onJump(id)}
              aria-label={i < index ? `Back to ${STEP_META[id].label}` : STEP_META[id].label}
              aria-current={i === index ? "step" : undefined}
              className="group block w-full py-2 enabled:cursor-pointer disabled:cursor-default"
            >
              <span className="block h-1 overflow-hidden rounded-full bg-seg-bg">
                <motion.span
                  className="block h-full w-full origin-left rounded-full bg-accent"
                  initial={false}
                  animate={{ scaleX: i <= index ? 1 : 0 }}
                  transition={{ duration: 0.4, ease: EASE }}
                />
              </span>
            </button>
          </motion.li>
        ))}
      </ol>
    </div>
  );
}

export function OnboardingForm({ userId }: { userId: string }) {
  const s = useOnboardingState(userId);
  const { ready, steps, stepId, setStepId, setReviewReturn, setExtraCreditsStep, blockerFor } = s;

  const index = Math.max(0, steps.indexOf(stepId));
  const isLast = stepId === "review";
  const blocker = blockerFor(stepId);

  const [direction, setDirection] = useState<1 | -1>(1);
  const [moving, setMoving] = useState(false);
  const lastNav = useRef(0);
  const settleTimer = useRef<ReturnType<typeof setTimeout>>();
  const focusPending = useRef(false);

  useEffect(() => () => clearTimeout(settleTimer.current), []);

  // A restored draft can name a step that isn't in the list any more; land on the first one instead.
  useEffect(() => {
    if (ready && !steps.includes(stepId)) setStepId(steps[0]);
  }, [ready, steps, stepId, setStepId]);

  const goTo = useCallback(
    (id: StepId, dir: 1 | -1) => {
      const now = Date.now();
      if (now - lastNav.current < NAV_LOCK_MS) return;
      lastNav.current = now;

      setDirection(dir);
      setMoving(true);
      clearTimeout(settleTimer.current);
      settleTimer.current = setTimeout(() => setMoving(false), SETTLE_MS);

      focusPending.current = true;
      if (id === "review") setReviewReturn(false);
      setStepId(id);
      if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [setStepId, setReviewReturn]
  );

  // Move keyboard focus to the new step's heading once it has mounted, so screen readers announce it.
  const focusHeading = useCallback((el: HTMLElement | null) => {
    if (el && focusPending.current) {
      focusPending.current = false;
      el.focus({ preventScroll: true });
    }
  }, []);

  function next() {
    if (blocker) return;
    const target = steps[index + 1];
    if (target) goTo(target, 1);
  }

  function back() {
    const target = steps[index - 1];
    if (target) goTo(target, -1);
  }

  function edit(target: StepId) {
    setReviewReturn(true);
    if (target === "credits") setExtraCreditsStep(true);
    goTo(target, -1);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isLast) void s.save();
    else next();
  }

  if (!ready) return <div className="min-h-[28rem]" aria-hidden />;

  const primaryLabel = isLast
    ? s.loading
      ? "Saving…"
      : "Save and go to planner"
    : (stepId === "credits" && s.confirmed.length === 0) || (stepId === "residence" && s.inRc === null)
      ? "Skip"
      : "Next";

  return (
    <MotionConfig reducedMotion="user">
      <motion.form
        onSubmit={handleSubmit}
        noValidate
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.2 }}
        className="flex flex-col gap-4"
      >
        <Progress steps={steps} index={index} onJump={(id) => goTo(id, -1)} />

        <AutoHeight animate={moving}>
          <AnimatePresence mode="wait" initial={false} custom={direction}>
            <motion.section
              key={stepId}
              custom={direction}
              variants={slide}
              initial="enter"
              animate="center"
              exit="exit"
              className="pt-3"
            >
              <h2
                ref={focusHeading}
                tabIndex={-1}
                className="text-[17px] font-semibold tracking-tight text-text0 outline-none"
              >
                {STEP_META[stepId].title}
              </h2>
              <p className="mt-1 text-[13px] leading-snug text-text2">{STEP_META[stepId].description}</p>

              <div className="mt-5">
                {stepId === "degree" && <DegreeStep s={s} />}
                {stepId === "background" && <BackgroundStep s={s} />}
                {stepId === "credits" && <CreditsStep s={s} />}
                {stepId === "residence" && <ResidenceStep s={s} />}
                {stepId === "review" && <ReviewStep s={s} onEdit={edit} />}
              </div>
            </motion.section>
          </AnimatePresence>
        </AutoHeight>

        <div className="flex flex-col gap-3 pt-2">
          <div aria-live="polite">
            {blocker && <p className="text-[12.5px] text-text3">{blocker}</p>}
            {isLast && s.error && <p className="text-[13px] text-red">{s.error}</p>}
          </div>

          <div className="flex items-center justify-between gap-3">
            {index > 0 ? (
              <button
                type="button"
                onClick={back}
                className="rounded-lg border border-border px-4 py-2 text-sm font-semibold text-text1 transition-colors duration-150 hover:bg-seg-bg"
              >
                Back
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-4">
              {s.reviewReturn && !isLast && (
                <button
                  type="button"
                  disabled={!!blocker}
                  onClick={() => goTo("review", 1)}
                  className="text-[13px] font-medium text-accent underline disabled:opacity-60"
                >
                  Back to review
                </button>
              )}
              <button
                type="submit"
                disabled={!!blocker || s.loading}
                className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white transition-opacity duration-150 disabled:opacity-60"
              >
                {primaryLabel}
              </button>
            </div>
          </div>
        </div>
      </motion.form>
    </MotionConfig>
  );
}
