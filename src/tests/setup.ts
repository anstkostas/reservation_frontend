import "@testing-library/jest-dom/vitest";
import "@/lib/i18n";

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver = ResizeObserverMock;
