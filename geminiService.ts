@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap');
@import "tailwindcss";

@theme {
  --font-sans: "Inter", ui-sans-serif, system-ui, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, monospace;
}

.terminal-font {
  font-family: var(--font-mono);
}

.grid-bg {
  background-image: radial-gradient(#1E293B 1px, transparent 1px);
  background-size: 20px 20px;
}
