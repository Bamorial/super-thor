// Color themes after popular VS Code themes.
// bg: page · surf: raised · line: borders · text · muted · accent (buttons, links)
// good / warn / bad: signals · p / c / f: protein, carbs, fat
export const THEMES = {
  "dark-plus": { name: "Dark+", bg: "#1e1e1e", surf: "#252526", line: "#3c3c3c", text: "#d4d4d4", muted: "#858585", accent: "#569cd6", good: "#4ec9b0", warn: "#dcdcaa", bad: "#f48771", p: "#c586c0", c: "#ce9178", f: "#9cdcfe" },
  "light-plus": { name: "Light+", bg: "#ffffff", surf: "#f3f3f3", line: "#e2e2e2", text: "#1f1f1f", muted: "#6e6e6e", accent: "#0066b8", good: "#098658", warn: "#a76b00", bad: "#cd3131", p: "#af00db", c: "#a31515", f: "#0070c1" },
  "github-dark": { name: "GitHub Dark", bg: "#0d1117", surf: "#161b22", line: "#30363d", text: "#e6edf3", muted: "#7d8590", accent: "#2f81f7", good: "#3fb950", warn: "#d29922", bad: "#f85149", p: "#bc8cff", c: "#ffa657", f: "#79c0ff" },
  "one-dark": { name: "One Dark Pro", bg: "#282c34", surf: "#2c313a", line: "#3e4451", text: "#abb2bf", muted: "#5c6370", accent: "#61afef", good: "#98c379", warn: "#e5c07b", bad: "#e06c75", p: "#c678dd", c: "#d19a66", f: "#56b6c2" },
  dracula: { name: "Dracula", bg: "#282a36", surf: "#303241", line: "#44475a", text: "#f8f8f2", muted: "#6272a4", accent: "#bd93f9", good: "#50fa7b", warn: "#f1fa8c", bad: "#ff5555", p: "#ff79c6", c: "#ffb86c", f: "#8be9fd" },
  monokai: { name: "Monokai", bg: "#272822", surf: "#2f302a", line: "#3e3d32", text: "#f8f8f2", muted: "#75715e", accent: "#66d9ef", good: "#a6e22e", warn: "#e6db74", bad: "#f92672", p: "#ae81ff", c: "#fd971f", f: "#66d9ef" },
  "tokyo-night": { name: "Tokyo Night", bg: "#1a1b26", surf: "#1f2335", line: "#292e42", text: "#c0caf5", muted: "#565f89", accent: "#7aa2f7", good: "#9ece6a", warn: "#e0af68", bad: "#f7768e", p: "#bb9af7", c: "#ff9e64", f: "#7dcfff" },
  catppuccin: { name: "Catppuccin Mocha", bg: "#1e1e2e", surf: "#24243a", line: "#313244", text: "#cdd6f4", muted: "#7f849c", accent: "#89b4fa", good: "#a6e3a1", warn: "#f9e2af", bad: "#f38ba8", p: "#cba6f7", c: "#fab387", f: "#94e2d5" },
  nord: { name: "Nord", bg: "#2e3440", surf: "#3b4252", line: "#434c5e", text: "#eceff4", muted: "#7b88a1", accent: "#88c0d0", good: "#a3be8c", warn: "#ebcb8b", bad: "#bf616a", p: "#b48ead", c: "#d08770", f: "#81a1c1" },
  gruvbox: { name: "Gruvbox Dark", bg: "#282828", surf: "#32302f", line: "#3c3836", text: "#ebdbb2", muted: "#928374", accent: "#83a598", good: "#b8bb26", warn: "#fabd2f", bad: "#fb4934", p: "#d3869b", c: "#fe8019", f: "#8ec07c" },
  "solarized-dark": { name: "Solarized Dark", bg: "#002b36", surf: "#073642", line: "#0d4a58", text: "#93a1a1", muted: "#657b83", accent: "#268bd2", good: "#859900", warn: "#b58900", bad: "#dc322f", p: "#d33682", c: "#cb4b16", f: "#2aa198" },
  "solarized-light": { name: "Solarized Light", bg: "#fdf6e3", surf: "#eee8d5", line: "#e0d9c3", text: "#586e75", muted: "#93a1a1", accent: "#268bd2", good: "#859900", warn: "#b58900", bad: "#dc322f", p: "#d33682", c: "#cb4b16", f: "#2aa198" },
};

export function applyTheme(key) {
  const t = THEMES[key] || THEMES["dark-plus"];
  const r = document.documentElement.style;
  for (const k of ["bg", "surf", "line", "text", "muted", "accent", "good", "warn", "bad", "p", "c", "f"]) r.setProperty(`--${k}`, t[k]);
  const light = parseInt(t.bg.slice(1, 3), 16) > 128;
  r.setProperty("color-scheme", light ? "light" : "dark");
  document.documentElement.style.colorScheme = light ? "light" : "dark";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t.bg);
}
