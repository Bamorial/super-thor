// Color themes after popular VS Code themes.
// bg: page · surf: raised · line: borders · text · muted · accent (buttons, links)
// good / warn / bad: signals · p / c / f: protein, carbs, fat
// mp / mc / mf: protein, carbs, fat in macro bars and charts: three clearly different colors in every style
export const THEMES = {
  ink: { name: "Ink", bg: "#0e0e0e", surf: "#161616", line: "#262626", text: "#f2f2f2", muted: "#8a8a8a", accent: "#c8f542", good: "#c8f542", warn: "#e8c547", bad: "#ff5c5c", p: "#c8f542", c: "#f2f2f2", f: "#8a8a8a", mp: "#c8f542", mc: "#5ac8fa", mf: "#ffa94d" },
  forge: { name: "Forge", bg: "#171412", surf: "#201c19", line: "#2f2925", text: "#efe6da", muted: "#9a8d7f", accent: "#ff6a2b", good: "#ff6a2b", warn: "#f2b33d", bad: "#ff4d4d", p: "#ff6a2b", c: "#efe6da", f: "#9a8d7f", mp: "#ff6a2b", mc: "#f2c14e", mf: "#8fb8c9" },
  journal: { name: "Journal", bg: "#f3efe6", surf: "#faf7f0", line: "#d8d1c2", text: "#1c1b19", muted: "#6b655a", accent: "#2c46d8", good: "#2c46d8", warn: "#9a6a00", bad: "#c62828", p: "#2c46d8", c: "#1c1b19", f: "#6b655a", mp: "#2c46d8", mc: "#c98200", mf: "#2e8b57" },
  terminal: { name: "Terminal", bg: "#0b0c0b", surf: "#111311", line: "#262a26", text: "#cfd3cc", muted: "#868c85", accent: "#ffb000", good: "#ffb000", warn: "#d9c27a", bad: "#ff5f56", p: "#ffb000", c: "#cfd3cc", f: "#868c85", mp: "#ffb000", mc: "#5fd7ff", mf: "#87d75f" },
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

// Styles: layout, type and shape. Each starts with its own palette, and any theme works with any style.
// Every style except Classic is "calm": one accent plus greys, red only for "over".
export const STYLES = {
  ink: { name: "Ink", theme: "ink", hint: "Bold and quiet" },
  forge: { name: "Forge", theme: "forge", hint: "Warm, Norse, gym" },
  journal: { name: "Journal", theme: "journal", hint: "Paper and serif" },
  terminal: { name: "Terminal", theme: "terminal", hint: "Like thor in the shell" },
  classic: { name: "Classic", theme: "dark-plus", hint: "Every color" },
};

let current = THEMES["dark-plus"];
/** The colors in use right now (charts read these). */
export const palette = () => current;

export function applyTheme(key, style = "classic") {
  const t = THEMES[key] || THEMES["dark-plus"];
  const macros = { mp: t.mp || t.p, mc: t.mc || t.c, mf: t.mf || t.f }; // the VS Code themes use their own p / c / f
  current = style === "classic" ? { ...t, ...macros } : { ...t, ...macros, good: t.accent, p: t.accent, c: t.text, f: t.muted, warn: t.muted };
  const r = document.documentElement.style;
  for (const k of ["bg", "surf", "line", "text", "muted", "accent", "good", "warn", "bad", "p", "c", "f", "mp", "mc", "mf"]) r.setProperty(`--${k}`, current[k]);
  document.documentElement.dataset.style = STYLES[style] ? style : "classic";
  const light = parseInt(t.bg.slice(1, 3), 16) > 128;
  document.documentElement.style.colorScheme = light ? "light" : "dark";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t.bg);
}
