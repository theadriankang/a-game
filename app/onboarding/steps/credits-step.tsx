"use client";

import { H3Guidance, SuggestionList } from "../exemption-suggestions";
import { ModuleCodeInput } from "../module-code-input";
import type { OnboardingState } from "../use-onboarding-state";

export function CreditsStep({ s }: { s: OnboardingState }) {
  const polyReady = s.hasDiploma && s.polytechnic && s.diploma;
  const olympiadReady = s.isOlympiad && s.olympiadCategory;

  return (
    <div className="flex flex-col gap-4">
      {polyReady && (
        <SuggestionList
          title="Suggested exemptions for your diploma"
          data={s.polySuggestions.data}
          loading={s.polySuggestions.loading}
          error={s.polySuggestions.error}
          picked={s.picked}
          onToggle={s.toggleSuggestion}
          emptyHint="You can still add exemptions from your Transfer Credit Report below."
        />
      )}

      {olympiadReady && (
        <SuggestionList
          title="Olympiad exemptions"
          data={s.olympiadSuggestions.data}
          loading={s.olympiadSuggestions.loading}
          error={s.olympiadSuggestions.error}
          picked={s.picked}
          onToggle={s.toggleSuggestion}
          emptyHint=""
        />
      )}
      {s.isOlympiad && !s.olympiadCategory && s.categories.length > 0 && (
        <p className="text-[12px] text-text3">Choose your medal category on the previous step to see suggested exemptions.</p>
      )}

      {s.tookH3 && <H3Guidance />}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="confirmed-modules" className="text-[13px] font-medium text-text1">
          Confirmed exemptions{s.confirmed.length > 0 ? ` (${s.confirmed.length})` : " (optional)"}
        </label>
        <ModuleCodeInput
          id="confirmed-modules"
          value={s.confirmed}
          onChange={s.changeConfirmed}
          placeholder={s.confirmed.length > 0 ? "Add another module, e.g. MA1301" : "e.g. MA1301 or CS1010"}
        />
        <span className="text-[12px] text-text3">
          Everything you tick above is listed here. Add any others from your Transfer Credit Report by module code, or
          paste a whole list. Leave blank if you don&apos;t have any yet — you can add these later.
        </span>
      </div>
    </div>
  );
}
