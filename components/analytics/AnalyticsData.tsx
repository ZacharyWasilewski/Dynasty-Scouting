"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Prospect } from "@/types/prospect";

// The Research page's charts all read the same prospect list. Handing it to
// each chart as a prop serialized it into the page once per chart (about
// 1 MB compressed); a single provider sends it once.
const AnalyticsDataContext = createContext<Prospect[] | null>(null);

export function AnalyticsDataProvider({ prospects, children }: { prospects: Prospect[]; children: ReactNode }) {
  return <AnalyticsDataContext.Provider value={prospects}>{children}</AnalyticsDataContext.Provider>;
}

/** The page's prospects, or `explicit` when a caller passes its own list. */
export function useAnalyticsProspects(explicit?: Prospect[]): Prospect[] {
  const value = useContext(AnalyticsDataContext);
  const prospects = explicit ?? value;
  if (!prospects) throw new Error("useAnalyticsProspects needs an AnalyticsDataProvider or a prospects prop");
  return prospects;
}
