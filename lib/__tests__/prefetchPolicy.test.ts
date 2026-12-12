import { expect, it } from "vitest";
import { routePrefetch } from "@/lib/prefetchPolicy";

it("turns off prefetch only for the heavy dataset pages", () => {
  for (const href of ["/players", "/players?tier=Elite", "/players/", "/classes/2027", "/classes/2027?format=1qb", "/positions/rb"]) expect(routePrefetch(href)).toBe(false);
  for (const href of ["/", "/players/jeremiah-smith-2027", "/classes", "/mock-draft", "/compare", "/about", null, undefined]) expect(routePrefetch(href)).toBeUndefined();
});
