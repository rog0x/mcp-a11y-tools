import * as cheerio from "cheerio";

export interface HeadingInfo {
  level: number;
  text: string;
  tag: string;
  context: string;
}

export interface HeadingIssue {
  type:
    | "skipped_level"
    | "multiple_h1"
    | "missing_h1"
    | "empty_heading"
    | "too_long"
    | "too_short"
    | "starts_with_number_only";
  message: string;
  heading?: HeadingInfo;
}

export interface HeadingHierarchyResult {
  headings: HeadingInfo[];
  issues: HeadingIssue[];
  tree: string;
  summary: string;
}

function truncate(str: string, max: number): string {
  if (str.length <= max) return str;
  return str.slice(0, max) + "...";
}

export function checkHeadingHierarchy(html: string): HeadingHierarchyResult {
  const $ = cheerio.load(html);
  const headings: HeadingInfo[] = [];
  const issues: HeadingIssue[] = [];

  $("h1, h2, h3, h4, h5, h6").each((_i, el) => {
    const $el = $(el);
    const tag = $el.prop("tagName")?.toLowerCase() || "h1";
    const level = parseInt(tag.replace("h", ""), 10);
    const text = $el.text().trim();
    const context = truncate($.html(el) || "", 120);

    headings.push({ level, text, tag, context });
  });

  // Also detect elements with role="heading"
  $('[role="heading"]').each((_i, el) => {
    const $el = $(el);
    const tag = $el.prop("tagName")?.toLowerCase() || "div";
    // Skip actual heading elements (already captured)
    if (/^h[1-6]$/.test(tag)) return;
    const ariaLevel = parseInt($el.attr("aria-level") || "2", 10);
    const text = $el.text().trim();
    const context = truncate($.html(el) || "", 120);

    headings.push({ level: ariaLevel, text, tag: `${tag}[role=heading]`, context });
  });

  if (headings.length === 0) {
    return {
      headings,
      issues: [{ type: "missing_h1", message: "No headings found on the page." }],
      tree: "(empty)",
      summary: "No headings found on the page.",
    };
  }

  // Check for missing h1
  const h1Count = headings.filter((h) => h.level === 1).length;
  if (h1Count === 0) {
    issues.push({
      type: "missing_h1",
      message: "Page has no h1 element. Every page should have exactly one h1.",
    });
  }

  // Check for multiple h1
  if (h1Count > 1) {
    const h1s = headings.filter((h) => h.level === 1);
    for (const h of h1s) {
      issues.push({
        type: "multiple_h1",
        message: `Multiple h1 found: "${truncate(h.text, 50)}". A page should have a single h1.`,
        heading: h,
      });
    }
  }

  // Check for skipped levels
  for (let i = 1; i < headings.length; i++) {
    const prev = headings[i - 1];
    const curr = headings[i];
    if (curr.level > prev.level + 1) {
      issues.push({
        type: "skipped_level",
        message: `Skipped from ${prev.tag} to ${curr.tag}: "${truncate(curr.text, 40)}". Heading levels should not skip (e.g., h2 to h4).`,
        heading: curr,
      });
    }
  }

  // Check heading content quality
  for (const h of headings) {
    if (h.text === "") {
      issues.push({
        type: "empty_heading",
        message: `Empty ${h.tag} found. Headings must have visible text content.`,
        heading: h,
      });
    } else if (h.text.length > 100) {
      issues.push({
        type: "too_long",
        message: `${h.tag} is very long (${h.text.length} chars): "${truncate(h.text, 50)}". Headings should be concise.`,
        heading: h,
      });
    } else if (h.text.length < 2) {
      issues.push({
        type: "too_short",
        message: `${h.tag} is very short: "${h.text}". Headings should be descriptive.`,
        heading: h,
      });
    }

    if (/^\d+$/.test(h.text)) {
      issues.push({
        type: "starts_with_number_only",
        message: `${h.tag} contains only a number: "${h.text}". Headings should be descriptive.`,
        heading: h,
      });
    }
  }

  // Build visual tree
  const treeLines: string[] = [];
  for (const h of headings) {
    const indent = "  ".repeat(h.level - 1);
    treeLines.push(`${indent}${h.tag}: ${truncate(h.text, 60)}`);
  }
  const tree = treeLines.join("\n");

  const summary =
    issues.length === 0
      ? `Heading structure is valid. ${headings.length} headings found with proper hierarchy.`
      : `Found ${issues.length} heading issue(s) across ${headings.length} headings.`;

  return { headings, issues, tree, summary };
}
