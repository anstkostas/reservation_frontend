import { useEffect, useState } from "react";

/**
 * Returns `value`, but only after it has stopped changing for `delayMs`.
 * Each change restarts the timer, so typing "john" fast yields one update ("john"), not four.
 * The first render returns the initial value immediately (no delay before the first query).
 *
 * @template T
 * @param {T} value - The fast-changing value (e.g. an input's text).
 * @param {number} delayMs - How long the value must stay unchanged before it is passed on.
 * @returns {T} The last value that stayed unchanged for `delayMs`.
 */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    const timeoutId = setTimeout(() => setDebouncedValue(value), delayMs);
    return () => clearTimeout(timeoutId);
  }, [value, delayMs]);

  return debouncedValue;
}
