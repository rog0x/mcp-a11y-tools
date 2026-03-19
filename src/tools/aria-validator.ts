import * as cheerio from "cheerio";

export interface AriaIssue {
  type:
    | "invalid_role"
    | "missing_required_prop"
    | "redundant_aria"
    | "aria_on_non_interactive"
    | "invalid_aria_attribute"
    | "aria_hidden_focusable";
  severity: "error" | "warning";
  message: string;
  element: string;
}

export interface AriaValidationResult {
  issues: AriaIssue[];
  elementsChecked: number;
  summary: string;
}

// Valid WAI-ARIA roles (subset covering common usage)
const VALID_ROLES = new Set([
  // Landmark
  "banner", "complementary", "contentinfo", "form", "main", "navigation",
  "region", "search",
  // Widget
  "alert", "alertdialog", "button", "checkbox", "combobox", "dialog",
  "grid", "gridcell", "link", "listbox", "log", "marquee", "menu",
  "menubar", "menuitem", "menuitemcheckbox", "menuitemradio", "option",
  "progressbar", "radio", "radiogroup", "scrollbar", "searchbox",
  "separator", "slider", "spinbutton", "status", "switch", "tab",
  "tablist", "tabpanel", "textbox", "timer", "toolbar", "tooltip",
  "tree", "treegrid", "treeitem",
  // Document structure
  "application", "article", "cell", "columnheader", "definition",
  "directory", "document", "feed", "figure", "group", "heading", "img",
  "list", "listitem", "math", "none", "note", "presentation", "row",
  "rowgroup", "rowheader", "table", "term",
]);

// Required ARIA properties for specific roles
const REQUIRED_PROPS: Record<string, string[]> = {
  checkbox: ["aria-checked"],
  combobox: ["aria-expanded"],
  heading: ["aria-level"],
  meter: ["aria-valuenow"],
  option: ["aria-selected"],
  radio: ["aria-checked"],
  scrollbar: ["aria-controls", "aria-valuenow"],
  separator: [], // interactive separator needs aria-valuenow
  slider: ["aria-valuenow"],
  spinbutton: ["aria-valuenow"],
  switch: ["aria-checked"],
};

// Roles where aria-label/aria-labelledby are redundant because the native
// element already provides a label mechanism
const REDUNDANT_ARIA_LABEL: Record<string, string[]> = {
  a: ["aria-label"],
  button: ["aria-label"],
  h1: ["aria-label"],
  h2: ["aria-label"],
  h3: ["aria-label"],
  h4: ["aria-label"],
  h5: ["aria-label"],
  h6: ["aria-label"],
};

// Non-interactive elements where aria-label is generally inappropriate
const NON_INTERACTIVE_ELEMENTS = new Set([
  "div", "span", "p", "section", "article", "header", "footer", "main",
  "aside", "li", "ul", "ol", "dl", "dt", "dd", "blockquote", "figure",
  "figcaption", "address", "pre", "code", "em", "strong", "small", "b", "i",
]);

// Elements that have an implicit role making an explicit role redundant
const IMPLICIT_ROLES: Record<string, string> = {
  a: "link",
  button: "button",
  h1: "heading",
  h2: "heading",
  h3: "heading",
  h4: "heading",
  h5: "heading",
  h6: "heading",
  input: "textbox",
  nav: "navigation",
  main: "main",
  header: "banner",
  footer: "contentinfo",
  aside: "complementary",
  form: "form",
  table: "table",
  ul: "list",
  ol: "list",
  li: "listitem",
  select: "combobox",
  textarea: "textbox",
  img: "img",
  article: "article",
  section: "region",
};

function truncate(str: string, max: number): string {
  if (str.length <= max) return str;
  return str.slice(0, max) + "...";
}

export function validateAria(html: string): AriaValidationResult {
  const $ = cheerio.load(html);
  const issues: AriaIssue[] = [];
  let elementsChecked = 0;

  // Check all elements with role attribute
  $("[role]").each((_i, el) => {
    elementsChecked++;
    const $el = $(el);
    const role = ($el.attr("role") || "").trim().toLowerCase();
    const context = truncate($.html(el) || "", 120);
    const tag = $el.prop("tagName")?.toLowerCase() || "";

    // Invalid role
    if (role && !VALID_ROLES.has(role)) {
      issues.push({
        type: "invalid_role",
        severity: "error",
        message: `Invalid ARIA role "${role}" on <${tag}>.`,
        element: context,
      });
    }

    // Redundant role (matches implicit role)
    if (IMPLICIT_ROLES[tag] === role) {
      issues.push({
        type: "redundant_aria",
        severity: "warning",
        message: `Redundant role="${role}" on <${tag}>. The element already has this implicit role.`,
        element: context,
      });
    }

    // Missing required ARIA properties
    if (REQUIRED_PROPS[role]) {
      for (const prop of REQUIRED_PROPS[role]) {
        if ($el.attr(prop) === undefined) {
          issues.push({
            type: "missing_required_prop",
            severity: "error",
            message: `Role "${role}" on <${tag}> requires ${prop} but it is missing.`,
            element: context,
          });
        }
      }
    }
  });

  // Check all elements with any aria-* attribute
  $("*").each((_i, el) => {
    const $el = $(el);
    const tag = $el.prop("tagName")?.toLowerCase() || "";
    const attrs = (el as unknown as { attribs: Record<string, string> }).attribs || {};

    const ariaAttrs = Object.keys(attrs).filter((a) => a.startsWith("aria-"));
    if (ariaAttrs.length === 0) return;

    elementsChecked++;
    const context = truncate($.html(el) || "", 120);

    // Check aria-label on non-interactive elements (without a valid role)
    const role = ($el.attr("role") || "").trim();
    if (
      ariaAttrs.includes("aria-label") &&
      NON_INTERACTIVE_ELEMENTS.has(tag) &&
      !role
    ) {
      issues.push({
        type: "aria_on_non_interactive",
        severity: "warning",
        message: `aria-label on non-interactive <${tag}> without a role. Screen readers may ignore this label.`,
        element: context,
      });
    }

    // Check aria-hidden on focusable elements
    if ($el.attr("aria-hidden") === "true") {
      const tabindex = $el.attr("tabindex");
      const isFocusableTag = ["a", "button", "input", "select", "textarea"].includes(tag);
      const isFocusableTabindex = tabindex !== undefined && tabindex !== "-1";

      if (isFocusableTag || isFocusableTabindex) {
        issues.push({
          type: "aria_hidden_focusable",
          severity: "error",
          message: `aria-hidden="true" on focusable <${tag}>. This hides the element from assistive tech but it can still receive focus.`,
          element: context,
        });
      }
    }

    // Redundant aria-label on native labeling elements
    if (REDUNDANT_ARIA_LABEL[tag]) {
      for (const attr of REDUNDANT_ARIA_LABEL[tag]) {
        if (ariaAttrs.includes(attr)) {
          const hasContent = $el.text().trim().length > 0;
          if (hasContent && !role) {
            issues.push({
              type: "redundant_aria",
              severity: "warning",
              message: `<${tag}> already has visible text content. ${attr} may be redundant.`,
              element: context,
            });
          }
        }
      }
    }
  });

  const errorCount = issues.filter((i) => i.severity === "error").length;
  const warningCount = issues.filter((i) => i.severity === "warning").length;

  const summary =
    issues.length === 0
      ? `Checked ${elementsChecked} elements with ARIA attributes. No issues found.`
      : `Checked ${elementsChecked} elements. Found ${errorCount} error(s) and ${warningCount} warning(s).`;

  return { issues, elementsChecked, summary };
}
