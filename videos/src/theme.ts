// The download page's figure-sheet look (docs/index.html): paper, ink rules, a drafting grid, IBM Plex.
import { loadFont as loadSans } from "@remotion/google-fonts/IBMPlexSans";
import { loadFont as loadMono } from "@remotion/google-fonts/IBMPlexMono";

export const sans = loadSans("normal", { weights: ["400", "500", "600"], subsets: ["latin"] }).fontFamily;
export const mono = loadMono("normal", { weights: ["500"], subsets: ["latin"] }).fontFamily;

export const C = {
  paper: "#f7f6f1",
  sheet: "#ffffff",
  ink: "#1c2329",
  muted: "#5d6a75",
  hair: "#d6d9d4",
  grid: "#e9ebe6",
  accent: "#1f4e6d",
  water: "#1f6fa8",
};

// the faint drafting grid behind the title and end cards
export const gridBg = {
  backgroundColor: C.paper,
  backgroundImage: `linear-gradient(${C.grid} 2px, transparent 2px), linear-gradient(90deg, ${C.grid} 2px, transparent 2px)`,
  backgroundSize: "48px 48px",
};
