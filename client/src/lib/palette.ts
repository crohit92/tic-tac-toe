// Colours used by the room screen, in one place so the WCAG AA contrast rules can be tested (build spec 8.5, NFR-04).
// Text needs a 4.5:1 ratio against its background. Borders and focus rings need 3:1 (WCAG 1.4.11).

export const INK = "#18181b";
export const PAPER = "#ffffff";
// The active player's border and "Your turn" label.
export const ACCENT = "#2563eb";
// The idle player's border. Darker than a light grey so the panel edge stays visible.
export const IDLE_BORDER = "#71717a";
// Board cell outline.
export const CELL_BORDER = "#52525b";
// Winning cell fill and outline.
export const WIN_FILL = "#dcfce7";
export const WIN_BORDER = "#15803d";
// Keyboard focus ring, drawn outside each control against the page background.
export const FOCUS_RING = "#1d4ed8";
