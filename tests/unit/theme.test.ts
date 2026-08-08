import { describe, expect, it, vi } from "vitest";

import {
  THEME_STORAGE_KEY,
  persistTheme,
  readStoredTheme,
} from "../../src/state/theme";

describe("theme preference", () => {
  it("defaults to dark unless a valid light preference exists", () => {
    expect(readStoredTheme(null)).toBe("dark");
    expect(readStoredTheme({ getItem: () => null, setItem: () => undefined })).toBe(
      "dark",
    );
    expect(
      readStoredTheme({ getItem: () => "light", setItem: () => undefined }),
    ).toBe("light");
    expect(
      readStoredTheme({ getItem: () => "sepia", setItem: () => undefined }),
    ).toBe("dark");
  });

  it("persists under the versioned key and tolerates storage failures", () => {
    const setItem = vi.fn();
    persistTheme("light", { getItem: () => null, setItem });
    expect(setItem).toHaveBeenCalledWith(THEME_STORAGE_KEY, "light");

    expect(() =>
      persistTheme("dark", {
        getItem: () => null,
        setItem: () => {
          throw new Error("blocked");
        },
      }),
    ).not.toThrow();
  });
});
