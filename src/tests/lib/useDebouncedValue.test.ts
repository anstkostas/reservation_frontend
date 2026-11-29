/**
 * Unit tests for lib/useDebouncedValue.ts.
 * Type: unit (hook) — renderHook + vitest fake timers, no mocks.
 * Oracle: the hook's JSDoc (first render returns the initial value immediately; a change is passed on only after
 * it stayed unchanged for delayMs; each change restarts the timer) + cursor-pagination-migration-plan.md §Phase 2
 * step 2.7 (owner search debounced).
 * Covers: initial value without delay; new value withheld until the delay elapses; value passed on once the delay
 * elapses; rapid changes collapse into the last value, timed from the last change.
 * Not yet covered: delayMs changing between renders.
 */
import { act, renderHook, type RenderHookResult } from "@testing-library/react";
import { vi } from "vitest";
import { useDebouncedValue } from "@/lib/useDebouncedValue";

const DELAY_MS = 300;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** Renders the hook with a controllable input value. */
function renderDebounced(initialValue: string): RenderHookResult<string, { value: string }> {
  return renderHook(({ value }: { value: string }) => useDebouncedValue(value, DELAY_MS), {
    initialProps: { value: initialValue },
  });
}

describe("useDebouncedValue", () => {
  it("returns the initial value immediately, without waiting for the delay", () => {
    const { result } = renderDebounced("john");

    expect(result.current).toBe("john");
  });

  it("keeps the previous value until the new one has been stable for the full delay", () => {
    const { result, rerender } = renderDebounced("");

    rerender({ value: "john" });
    act(() => {
      vi.advanceTimersByTime(DELAY_MS - 1);
    });

    expect(result.current).toBe("");
  });

  it("passes the new value on once it has been stable for the delay", () => {
    const { result, rerender } = renderDebounced("");

    rerender({ value: "john" });
    act(() => {
      vi.advanceTimersByTime(DELAY_MS);
    });

    expect(result.current).toBe("john");
  });

  it("collapses rapid changes into the last value, timing the delay from the last change", () => {
    const { result, rerender } = renderDebounced("");

    rerender({ value: "j" });
    act(() => {
      vi.advanceTimersByTime(DELAY_MS - 100);
    });
    rerender({ value: "jo" });
    act(() => {
      vi.advanceTimersByTime(DELAY_MS - 100);
    });
    rerender({ value: "john" });

    // 400ms have passed since the first keystroke, but none of the intermediate values ever stood still for 300ms.
    expect(result.current).toBe("");

    act(() => {
      vi.advanceTimersByTime(DELAY_MS);
    });
    expect(result.current).toBe("john");
  });
});
