import type { ReactElement, ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * Creates an isolated QueryClient for a single hook test.
 * Default retries are off so a rejected queryFn/mutationFn settles to the error state immediately
 * instead of backing off. A hook's own `retry` option still overrides this default.
 *
 * @returns {QueryClient} A fresh client with an empty cache.
 */
export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

/**
 * Builds a `renderHook` wrapper that provides the given QueryClient.
 * The test keeps its own reference to the client to seed and inspect the cache.
 *
 * @param {QueryClient} queryClient - The client the hook under test should use.
 * @returns {(props: { children: ReactNode }) => ReactElement} Wrapper component for `renderHook`.
 */
export function createQueryWrapper(
  queryClient: QueryClient
): (props: { children: ReactNode }) => ReactElement {
  return function QueryWrapper({ children }: { children: ReactNode }): ReactElement {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}
