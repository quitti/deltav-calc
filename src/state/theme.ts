export const THEME_STORAGE_KEY = "delta-v-calculator.theme.v1";

export type Theme = "dark" | "light";

type ThemeStorage = Pick<Storage, "getItem" | "setItem">;

export function readStoredTheme(storage: ThemeStorage | null): Theme {
  if (storage === null) {
    return "dark";
  }

  try {
    return storage.getItem(THEME_STORAGE_KEY) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}
export function persistTheme(
  theme: Theme,
  storage: ThemeStorage | null,
): void {
  if (storage === null) {
    return;
  }

  try {
    storage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // The in-memory theme still works when storage is blocked or full.
  }
}
