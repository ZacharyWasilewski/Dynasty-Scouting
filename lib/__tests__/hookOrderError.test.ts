import { expect, it } from "vitest";
import { isTransientHookOrderError } from "@/lib/hookOrderError";

it("recognises React hook-order errors only", () => {
  expect(isTransientHookOrderError(new Error("Minified React error #310; visit https://reactjs.org/docs/error-decoder.html?invariant=310"))).toBe(true);
  expect(isTransientHookOrderError(new Error("Minified React error #300; visit …"))).toBe(true);
  expect(isTransientHookOrderError(new Error("Rendered more hooks than during the previous render."))).toBe(true);
  expect(isTransientHookOrderError(new Error("Minified React error #3100"))).toBe(false);
  expect(isTransientHookOrderError(new Error("Failed to fetch"))).toBe(false);
  expect(isTransientHookOrderError(undefined)).toBe(false);
});
