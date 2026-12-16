import { useEffect, useState } from "react";

const themes = ["Light", "Dark", "System"] as const;
type Theme = typeof themes[number];
const key = "spending-ledger.theme";

function initialTheme(): Theme {
  try {
    const saved = localStorage.getItem(key);
    if (saved === "Dark" || saved === "Light") return saved;
  } catch {
    // Storage can be disabled in private browsing.
  }
  return "System";
}

const preference = window.matchMedia("(prefers-color-scheme: dark)");

function applyTheme(theme: Theme) {
  const dark = theme === "Dark" || (theme === "System" && preference.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

const initial = initialTheme();
applyTheme(initial);

const icons = {
  Light: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0Z",
  Dark: "M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z",
  System: "M2 4h20v13H2zM12 17v4m-5 0h10",
};

export function ThemeSwitch() {
  const [theme, setTheme] = useState<Theme>(initial);

  useEffect(() => {
    if (theme !== "System") return;
    const sync = () => applyTheme("System");
    sync();
    preference.addEventListener("change", sync);
    return () => preference.removeEventListener("change", sync);
  }, [theme]);

  function choose(next: Theme) {
    applyTheme(next);
    setTheme(next);
    try {
      localStorage.setItem(key, next);
    } catch {
      // Keep the selected theme active for this session.
    }
  }

  return <div className="segmented theme-switch" role="group" aria-label="Appearance">
    {themes.map(option => <button key={option} type="button"
      aria-pressed={theme === option} onClick={() => choose(option)}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d={icons[option]} />
      </svg>
      {option}
    </button>)}
  </div>;
}
