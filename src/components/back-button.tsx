import Link from "next/link";

// The one back button every page header uses, so it looks the same everywhere: a bordered button at the top-right of
// the header (the header is `flex items-start justify-between gap-6 px-6 py-4`, so it always lands in the same spot).
// shrink-0 keeps a long title or description from squeezing it onto two lines. Goes back to the planner unless a page
// says otherwise (a programme's page goes back to Pathways).
export function BackButton({ href = "/planner", label = "Back to planner" }: { href?: string; label?: string }) {
  return (
    <Link
      href={href}
      className="shrink-0 rounded-lg border border-border px-3 py-1.5 text-[13px] font-semibold text-text1 transition-colors duration-150 hover:bg-seg-bg"
    >
      {label}
    </Link>
  );
}
