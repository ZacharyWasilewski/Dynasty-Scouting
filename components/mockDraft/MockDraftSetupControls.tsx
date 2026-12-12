import { Check } from "@/components/ui/SiteIcons";
import { cn } from "@/lib/utils";
import { ToggleGroup } from "@/components/ui/ToggleGroup";

/** Small, self-contained presentational primitives used on the Mock
 *  Draft setup screen — extracted from MockDraftExperience.tsx (which
 *  was 2,200+ lines) alongside AvailablePlayerRow and ResultsScreen.
 *  None of these ever referenced that component's own state, only
 *  their own props. */

export function Segment<T extends string | number>({ label, options, value, onChange, display }: { label: string; options: readonly T[]; value: T; onChange: (v: T) => void; display?: (v: T) => string }) {
  return <div><label className="mb-2 block text-[11px] font-semibold text-ink-tertiary">{label}</label><ToggleGroup fullWidth="mobile" options={options.map((option) => ({ value: option, label: display ? display(option) : option }))} value={value} onChange={onChange} /></div>;
}

export function EngineCard({ active, onClick, title, short, description, unavailable = false }: { active: boolean; onClick: () => void; title: string; short: string; description: string; unavailable?: boolean }) {
  // Unavailable engines stay readable (full-contrast tertiary text on a
  // dashed, muted card) and announce their state, instead of fading to
  // ~2:1 contrast behind pointer-events:none.
  return <button type="button" onClick={unavailable ? undefined : onClick} aria-disabled={unavailable || undefined} className={cn("group flex items-center gap-3 rounded-xl border p-3.5 text-left transition-all", unavailable ? "cursor-not-allowed border-dashed border-border-strong bg-void" : active ? "border-accent bg-accent/5 shadow-[0_12px_28px_-24px_rgba(37,99,235,.8)]" : "border-border-strong bg-surface-raised hover:border-accent/50 hover:bg-surface")}><span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-bold transition-colors", unavailable ? "border-border text-ink-tertiary" : active ? "border-accent bg-accent text-white" : "border-border text-accent group-hover:border-accent/40")}>{short}</span><span className="min-w-0"><span className={cn("block text-sm font-semibold", unavailable ? "text-ink-secondary" : "text-ink")}>{title}</span><span className="mt-1 block text-xs leading-relaxed text-ink-tertiary">{description}</span>{unavailable && <span className="mt-1.5 inline-block rounded-full border border-border-strong px-2 py-0.5 text-[11px] font-medium text-ink-secondary">Not available for this class yet</span>}</span>{active && !unavailable && <span className="ml-auto flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-white"><Check className="h-3.5 w-3.5" /></span>}</button>;
}

export function DraftTypeCard({ active, onClick, title, description }: { active: boolean; onClick: () => void; title: string; description: string }) {
  return <button onClick={onClick} className={cn("group rounded-lg border p-4 text-left transition-colors", active ? "border-accent bg-accent/5 ring-1 ring-accent" : "border-border-strong bg-surface hover:border-accent/50")}><div className="flex items-center justify-between gap-3"><span className="text-sm font-semibold text-ink">{title}</span>{active && <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-white"><Check className="h-3.5 w-3.5" /></span>}</div><p className="mt-1.5 text-xs leading-relaxed text-ink-tertiary">{description}</p></button>;
}

export function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg border border-border bg-surface-raised p-2"><p className="text-[11px] text-ink-tertiary">{label}</p><p className="mt-1 truncate text-xs font-semibold text-ink">{value}</p></div>;
}
