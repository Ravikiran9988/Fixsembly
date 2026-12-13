import { createContext, useContext, useState, useEffect } from 'react';

const ThemeContext = createContext(null);
const THEME_STORAGE_KEY = 'fixsembly_theme';
const THEME_VERSION_STORAGE_KEY = 'fixsembly_theme_version';
const THEME_VERSION = '2';

function getInitialTheme() {
  try {
    const storedVersion = localStorage.getItem(THEME_VERSION_STORAGE_KEY);

    // Migrate browsers from the previous dark default exactly once.
    if (storedVersion !== THEME_VERSION) {
      localStorage.setItem(THEME_STORAGE_KEY, 'light');
      localStorage.setItem(THEME_VERSION_STORAGE_KEY, THEME_VERSION);
      return 'light';
    }

    return localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    const queryTheme = new URLSearchParams(window.location.search).get('theme');
    if (queryTheme === 'light' || queryTheme === 'dark') return queryTheme;
    return getInitialTheme();
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.classList.toggle('light', theme !== 'dark');
    root.style.colorScheme = theme === 'dark' ? 'dark' : 'light';

    const queryTheme = new URLSearchParams(window.location.search).get('theme');
    if (!queryTheme) {
      try {
        localStorage.setItem(THEME_STORAGE_KEY, theme);
        localStorage.setItem(THEME_VERSION_STORAGE_KEY, THEME_VERSION);
      } catch {
        // Theme still works for this session when storage is unavailable.
      }
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  return (
    <ThemeContext.Provider value={{ theme, isDark: theme === 'dark', toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
