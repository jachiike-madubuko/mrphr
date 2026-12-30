"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui";

const STORAGE_KEY = "resume-morpher-theme";

type Theme = "light" | "dark";

function readTheme(): Theme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Private mode can block storage. The in-page theme still applies.
  }
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("light");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setTheme(readTheme());
    setReady(true);
  }, []);

  const next = theme === "dark" ? "light" : "dark";

  return (
    <Button
      variant="secondary"
      aria-pressed={theme === "dark"}
      aria-label={ready ? `Switch to ${next} mode` : "Switch color theme"}
      onClick={() => {
        applyTheme(next);
        setTheme(next);
      }}
    >
      {ready ? (theme === "dark" ? "Light mode" : "Dark mode") : "Theme"}
    </Button>
  );
}
