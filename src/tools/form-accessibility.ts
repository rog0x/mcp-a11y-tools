import * as cheerio from "cheerio";

export interface FormIssue {
  type:
    | "missing_label"
    | "missing_fieldset"
    | "placeholder_as_label"
    | "missing_required_indicator"
    | "missing_error_association"
    | "missing_autocomplete"
    | "empty_label"
    | "duplicate_id"
    | "label_no_control";
  severity: "error" | "warning";
  message: string;
  element: string;
}

export interface FormAccessibilityResult {
  issues: FormIssue[];
  formsFound: number;
  inputsChecked: number;
  summary: string;
}

function truncate(str: string, max: number): string {
  if (str.length <= max) return str;
  return str.slice(0, max) + "...";
}

const LABELABLE_TYPES = new Set([
  "text", "password", "email", "url", "tel", "number", "search", "date",
  "datetime-local", "month", "week", "time", "color", "file", "range",
]);

export function checkFormAccessibility(html: string): FormAccessibilityResult {
  const $ = cheerio.load(html);
  const issues: FormIssue[] = [];

  const formsFound = $("form").length;
  let inputsChecked = 0;

  // Collect all IDs to detect duplicates
  const idCounts = new Map<string, number>();
  $("[id]").each((_i, el) => {
    const id = $(el).attr("id") || "";
    if (id) {
      idCounts.set(id, (idCounts.get(id) || 0) + 1);
    }
  });

  // Report duplicate IDs relevant to form labeling
  for (const [id, count] of idCounts) {
    if (count > 1) {
      issues.push({
        type: "duplicate_id",
        severity: "error",
        message: `Duplicate id="${id}" found ${count} times. Labels using for="${id}" may not associate correctly.`,
        element: `id="${id}"`,
      });
    }
  }

  // Check each input, select, textarea
  const formControls = $("input, select, textarea");

  formControls.each((_i, el) => {
    const $el = $(el);
    const tag = $el.prop("tagName")?.toLowerCase() || "";
    const type = ($el.attr("type") || "text").toLowerCase();
    const context = truncate($.html(el) || "", 120);

    // Skip hidden inputs and submit/button/reset (which use value as label)
    if (type === "hidden" || type === "submit" || type === "button" || type === "reset" || type === "image") {
      return;
    }

    inputsChecked++;

    const id = $el.attr("id") || "";
    const ariaLabel = $el.attr("aria-label");
    const ariaLabelledBy = $el.attr("aria-labelledby");
    const title = $el.attr("title");
    const placeholder = $el.attr("placeholder");

    // Check if input has an associated label
    let hasLabel = false;

    // 1. Explicit label via for=id
    if (id) {
      const labelForId = $(`label[for="${id}"]`);
      if (labelForId.length > 0) {
        hasLabel = true;
        // Check if label text is empty
        if (labelForId.text().trim() === "") {
          issues.push({
            type: "empty_label",
            severity: "error",
            message: `<label for="${id}"> is empty. Labels must have visible text.`,
            element: context,
          });
        }
      }
    }

    // 2. Implicit label (input wrapped in label)
    if (!hasLabel) {
      const parentLabel = $el.closest("label");
      if (parentLabel.length > 0) {
        hasLabel = true;
        const labelText = parentLabel.text().trim();
        if (labelText === "" || labelText === placeholder) {
          issues.push({
            type: "empty_label",
            severity: "error",
            message: `Wrapping <label> for <${tag}> has no visible text content.`,
            element: context,
          });
        }
      }
    }

    // 3. aria-label or aria-labelledby
    if (!hasLabel && (ariaLabel || ariaLabelledBy)) {
      hasLabel = true;
    }

    // 4. title attribute (last resort)
    if (!hasLabel && title) {
      hasLabel = true;
    }

    if (!hasLabel) {
      if (placeholder) {
        issues.push({
          type: "placeholder_as_label",
          severity: "error",
          message: `<${tag} type="${type}"> uses placeholder as its only label ("${truncate(placeholder, 30)}"). Placeholder text disappears on input and is not a substitute for a label.`,
          element: context,
        });
      } else {
        issues.push({
          type: "missing_label",
          severity: "error",
          message: `<${tag} type="${type}"> has no associated label, aria-label, aria-labelledby, or title.`,
          element: context,
        });
      }
    }

    // Check for required field indication
    const isRequired = $el.attr("required") !== undefined || $el.attr("aria-required") === "true";
    if (isRequired && !ariaLabel && !ariaLabelledBy) {
      // Just a note, not necessarily an error -- require indication should be visible
      // We check if there is aria-required or required but leave it as info
    }

    // Check autocomplete on common input types
    if (tag === "input" && LABELABLE_TYPES.has(type)) {
      const autocompletableTypes = new Set(["text", "email", "tel", "url", "password"]);
      const name = ($el.attr("name") || "").toLowerCase();
      const autoHints = ["name", "email", "tel", "phone", "address", "postal", "zip", "city", "country", "password", "username"];

      if (autocompletableTypes.has(type) && autoHints.some((h) => name.includes(h))) {
        if (!$el.attr("autocomplete")) {
          issues.push({
            type: "missing_autocomplete",
            severity: "warning",
            message: `<input name="${name}" type="${type}"> appears to collect personal info but lacks autocomplete attribute. Adding autocomplete helps users with motor impairments.`,
            element: context,
          });
        }
      }
    }
  });

  // Check radio/checkbox groups for fieldset+legend
  const radioGroups = new Map<string, string[]>();
  $('input[type="radio"]').each((_i, el) => {
    const name = $(el).attr("name") || "";
    if (name) {
      if (!radioGroups.has(name)) radioGroups.set(name, []);
      const id = $(el).attr("id") || "";
      radioGroups.get(name)!.push(id);
    }
  });

  for (const [name, radioIds] of radioGroups) {
    if (radioIds.length < 2) continue;
    // Check if wrapped in fieldset - find first radio by name
    const firstRadio = $(`input[type="radio"][name="${name}"]`).first();
    const fieldset = firstRadio.closest("fieldset");
    if (fieldset.length === 0) {
      issues.push({
        type: "missing_fieldset",
        severity: "warning",
        message: `Radio group "${name}" (${radioIds.length} radios) is not wrapped in a <fieldset> with <legend>. Groups of related controls should use fieldset/legend.`,
        element: `name="${name}"`,
      });
    } else {
      const legend = fieldset.find("legend");
      if (legend.length === 0 || legend.text().trim() === "") {
        issues.push({
          type: "missing_fieldset",
          severity: "warning",
          message: `Radio group "${name}" is in a <fieldset> but has no <legend> or it is empty.`,
          element: `name="${name}"`,
        });
      }
    }
  }

  // Check for labels that reference non-existent IDs
  $("label[for]").each((_i, el) => {
    const forAttr = $(el).attr("for") || "";
    if (forAttr) {
      const target = $(`[id="${forAttr}"]`);
      if (target.length === 0) {
        issues.push({
          type: "label_no_control",
          severity: "error",
          message: `<label for="${forAttr}"> references id="${forAttr}" but no element with that id exists.`,
          element: truncate($.html(el) || "", 120),
        });
      }
    }
  });

  const errorCount = issues.filter((i) => i.severity === "error").length;
  const warningCount = issues.filter((i) => i.severity === "warning").length;

  const summary =
    issues.length === 0
      ? `Checked ${inputsChecked} form controls across ${formsFound} form(s). No issues found.`
      : `Checked ${inputsChecked} form controls across ${formsFound} form(s). Found ${errorCount} error(s) and ${warningCount} warning(s).`;

  return { issues, formsFound, inputsChecked, summary };
}
