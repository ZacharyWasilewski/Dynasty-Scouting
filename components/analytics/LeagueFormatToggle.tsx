"use client";

import { useLeagueFormat } from "@/components/analytics/LeagueFormatContext";
import { ToggleGroup, ToggleButton } from "@/components/ui/ToggleGroup";

export function LeagueFormatToggle() {
  const { qbFormat, tepFormat, setQbFormat, setTepFormat } = useLeagueFormat();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <ToggleGroup
        options={[
          { value: "1QB", label: "1 QB" },
          { value: "SF", label: "Superflex" },
        ]}
        value={qbFormat}
        onChange={setQbFormat}
      />
      <ToggleButton pressed={tepFormat === "TEP"} onClick={() => setTepFormat(tepFormat === "TEP" ? "STANDARD" : "TEP")}>
        TEP
      </ToggleButton>
    </div>
  );
}
