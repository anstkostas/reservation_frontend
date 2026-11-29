import "@testing-library/jest-dom/vitest";
import "@/lib/i18n";

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver = ResizeObserverMock;

/**
 * Controllable IntersectionObserver fake — jsdom has none, and `InfiniteScrollSentinel` creates one on mount
 * (any page test rendering a sentinel would crash without it).
 * Tests reach the instances through `globalThis.IntersectionObserver` (use a type-only import of this class)
 * and call `trigger(isIntersecting)` to simulate the observed element entering or leaving the viewport.
 * Like a real observer, a disconnected instance never calls its callback again.
 */
export class IntersectionObserverMock implements IntersectionObserver {
  static instances: IntersectionObserverMock[] = [];

  readonly root: Element | Document | null = null;
  readonly rootMargin: string;
  readonly scrollMargin: string = "0px";
  readonly thresholds: readonly number[] = [0];
  observedElements: Element[] = [];
  isDisconnected = false;
  private readonly callback: IntersectionObserverCallback;

  constructor(callback: IntersectionObserverCallback, options: IntersectionObserverInit = {}) {
    this.callback = callback;
    this.rootMargin = options.rootMargin ?? "0px";
    IntersectionObserverMock.instances.push(this);
  }

  observe(target: Element): void {
    this.observedElements.push(target);
  }

  unobserve(target: Element): void {
    this.observedElements = this.observedElements.filter((element) => element !== target);
  }

  disconnect(): void {
    this.isDisconnected = true;
    this.observedElements = [];
  }

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }

  /** Fires the callback once for every observed element, as if each one crossed the viewport edge. */
  trigger(isIntersecting: boolean): void {
    if (this.isDisconnected || this.observedElements.length === 0) return;
    const entries: IntersectionObserverEntry[] = this.observedElements.map((target) => {
      const rect = target.getBoundingClientRect();
      return {
        target,
        isIntersecting,
        intersectionRatio: isIntersecting ? 1 : 0,
        boundingClientRect: rect,
        intersectionRect: rect,
        rootBounds: null,
        time: 0,
      };
    });
    this.callback(entries, this);
  }
}

globalThis.IntersectionObserver = IntersectionObserverMock;

afterEach(() => {
  IntersectionObserverMock.instances = [];
});
