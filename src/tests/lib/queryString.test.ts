/**
 * Unit tests for lib/queryString.ts (toQueryString).
 * Type: unit — pure function, no mocks.
 * Oracle: cursor-pagination-migration-plan.md §Phase 2 step 2.1 ("skips undefined/empty") + the function's JSDoc
 * ("?key=value&...", "" when no param has a value, values URL-encoded).
 * Covers: empty input → ""; undefined and empty-string values left out; all-skipped → ""; numbers sent as their
 * decimal string; values URL-encoded (spaces, &, =) so they round-trip through URLSearchParams.
 * Not yet covered: none.
 */
import { toQueryString } from "@/lib/queryString";

/** Parses a "?a=1&b=2" string back into params, so assertions don't depend on encoding details or order. */
function parse(queryString: string): URLSearchParams {
  return new URLSearchParams(queryString.replace(/^\?/, ""));
}

describe("toQueryString", () => {
  it("returns an empty string when there are no params", () => {
    expect(toQueryString({})).toBe("");
  });

  it("returns an empty string when every value is undefined or empty", () => {
    expect(toQueryString({ cursor: undefined, search: "" })).toBe("");
  });

  it("leaves out undefined and empty-string values but keeps the rest", () => {
    const result = toQueryString({ view: "upcoming", cursor: undefined, search: "", limit: 50 });

    expect(result.startsWith("?")).toBe(true);
    const params = parse(result);
    expect([...params.keys()].sort()).toEqual(["limit", "view"]);
    expect(params.get("view")).toBe("upcoming");
  });

  it("sends numbers as their decimal string", () => {
    expect(parse(toQueryString({ limit: 24 })).get("limit")).toBe("24");
  });

  it("URL-encodes values so they survive spaces and reserved characters", () => {
    const search = "john smi&role=owner";
    const cursor = "eyJpZCI6IjEifQ==";

    const params = parse(toQueryString({ search, cursor }));

    expect(params.get("search")).toBe(search);
    expect(params.get("cursor")).toBe(cursor);
    expect([...params.keys()].sort()).toEqual(["cursor", "search"]);
  });
});
