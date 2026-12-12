/** React's "rendered more/fewer hooks" errors, minified (#300/#310) or not. */
export function isTransientHookOrderError(error: Error | undefined): boolean {
  const message = error?.message ?? "";
  return /Minified React error #(300|310)\b/.test(message) || /Rendered (more|fewer) hooks than/.test(message);
}
