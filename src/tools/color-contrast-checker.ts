export interface ContrastResult {
  foreground: string;
  background: string;
  contrastRatio: number;
  aa: {
    normalText: boolean;
    largeText: boolean;
  };
  aaa: {
    normalText: boolean;
    largeText: boolean;
  };
  summary: string;
}

export interface ColorParseError {
  error: string;
  input: string;
}

interface RGB {
  r: number;
  g: number;
  b: number;
}

function hexToRgb(hex: string): RGB | null {
  let cleaned = hex.replace(/^#/, "");

  // Expand shorthand (e.g. "abc" -> "aabbcc")
  if (cleaned.length === 3) {
    cleaned = cleaned
      .split("")
      .map((c) => c + c)
      .join("");
  }

  if (cleaned.length !== 6) return null;

  const num = parseInt(cleaned, 16);
  if (isNaN(num)) return null;

  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function parseRgbString(str: string): RGB | null {
  const match = str.match(
    /rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/
  );
  if (!match) return null;
  return {
    r: parseInt(match[1], 10),
    g: parseInt(match[2], 10),
    b: parseInt(match[3], 10),
  };
}

const NAMED_COLORS: Record<string, string> = {
  black: "#000000",
  white: "#ffffff",
  red: "#ff0000",
  green: "#008000",
  blue: "#0000ff",
  yellow: "#ffff00",
  cyan: "#00ffff",
  magenta: "#ff00ff",
  gray: "#808080",
  grey: "#808080",
  orange: "#ffa500",
  purple: "#800080",
  pink: "#ffc0cb",
  brown: "#a52a2a",
  navy: "#000080",
  teal: "#008080",
  maroon: "#800000",
  olive: "#808000",
  lime: "#00ff00",
  aqua: "#00ffff",
  silver: "#c0c0c0",
  fuchsia: "#ff00ff",
};

function parseColor(color: string): RGB | null {
  const trimmed = color.trim().toLowerCase();

  // Named color
  if (NAMED_COLORS[trimmed]) {
    return hexToRgb(NAMED_COLORS[trimmed]);
  }

  // Hex
  if (trimmed.startsWith("#")) {
    return hexToRgb(trimmed);
  }

  // rgb() / rgba()
  if (trimmed.startsWith("rgb")) {
    return parseRgbString(trimmed);
  }

  // Try as bare hex
  return hexToRgb(trimmed);
}

/**
 * Convert an sRGB channel (0-255) to its relative luminance component.
 */
function srgbToLinear(channel: number): number {
  const s = channel / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/**
 * Calculate relative luminance per WCAG 2.x definition.
 */
function relativeLuminance(rgb: RGB): number {
  const r = srgbToLinear(rgb.r);
  const g = srgbToLinear(rgb.g);
  const b = srgbToLinear(rgb.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Calculate contrast ratio between two colors.
 */
function contrastRatio(fg: RGB, bg: RGB): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function checkColorContrast(
  foreground: string,
  background: string
): ContrastResult | ColorParseError {
  const fg = parseColor(foreground);
  if (!fg) {
    return {
      error: `Could not parse foreground color: "${foreground}". Accepted formats: hex (#fff, #ffffff), rgb(r,g,b), named colors.`,
      input: foreground,
    };
  }

  const bg = parseColor(background);
  if (!bg) {
    return {
      error: `Could not parse background color: "${background}". Accepted formats: hex (#fff, #ffffff), rgb(r,g,b), named colors.`,
      input: background,
    };
  }

  const ratio = contrastRatio(fg, bg);
  const rounded = Math.round(ratio * 100) / 100;

  // WCAG 2.x thresholds
  // AA: normal text >= 4.5, large text >= 3.0
  // AAA: normal text >= 7.0, large text >= 4.5
  const aa = {
    normalText: ratio >= 4.5,
    largeText: ratio >= 3.0,
  };

  const aaa = {
    normalText: ratio >= 7.0,
    largeText: ratio >= 4.5,
  };

  const parts: string[] = [`Contrast ratio: ${rounded}:1.`];

  if (aa.normalText && aaa.normalText) {
    parts.push("Passes WCAG AAA for all text sizes.");
  } else if (aa.normalText) {
    parts.push(
      "Passes WCAG AA for all text sizes. Passes AAA for large text only."
    );
  } else if (aa.largeText) {
    parts.push(
      "Passes WCAG AA for large text only (18pt+ or 14pt+ bold). Fails AA for normal text."
    );
  } else {
    parts.push("Fails WCAG AA and AAA for all text sizes.");
  }

  return {
    foreground,
    background,
    contrastRatio: rounded,
    aa,
    aaa,
    summary: parts.join(" "),
  };
}
