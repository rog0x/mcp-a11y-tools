import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { checkAltText } from "./tools/alt-text-checker.js";
import { checkHeadingHierarchy } from "./tools/heading-hierarchy.js";
import { checkColorContrast } from "./tools/color-contrast-checker.js";
import { validateAria } from "./tools/aria-validator.js";
import { checkFormAccessibility } from "./tools/form-accessibility.js";

const server = new McpServer({
  name: "mcp-a11y-tools",
  version: "1.0.0",
});

// Tool 1: Alt Text Checker
server.tool(
  "check_alt_text",
  "Analyze images in HTML for missing, empty, or low-quality alt text. Reports which images need alt text, which use decorative (empty) alt, and which are properly labeled. Also checks linked images and input[type=image].",
  {
    html: z.string().describe("The HTML content to analyze for image alt text"),
  },
  async ({ html }) => {
    const result = checkAltText(html);
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  }
);

// Tool 2: Heading Hierarchy
server.tool(
  "check_heading_hierarchy",
  "Validate heading structure in HTML: checks for proper h1-h6 nesting order, no skipped levels, single h1, empty headings, and heading content quality. Returns a visual tree of the heading structure.",
  {
    html: z.string().describe("The HTML content to analyze for heading structure"),
  },
  async ({ html }) => {
    const result = checkHeadingHierarchy(html);
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  }
);

// Tool 3: Color Contrast Checker
server.tool(
  "check_color_contrast",
  "Check WCAG 2.x contrast ratio between a foreground and background color pair. Reports AA and AAA compliance for both normal and large text. Accepts hex (#fff, #ffffff), rgb(r,g,b), or named colors.",
  {
    foreground: z
      .string()
      .describe("Foreground (text) color in hex, rgb(), or named color format"),
    background: z
      .string()
      .describe("Background color in hex, rgb(), or named color format"),
  },
  async ({ foreground, background }) => {
    const result = checkColorContrast(foreground, background);
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  }
);

// Tool 4: ARIA Validator
server.tool(
  "validate_aria",
  "Validate ARIA attributes in HTML: checks for invalid roles, missing required ARIA properties, redundant ARIA on native elements, aria-label on non-interactive elements, and aria-hidden on focusable elements.",
  {
    html: z.string().describe("The HTML content to validate for ARIA correctness"),
  },
  async ({ html }) => {
    const result = validateAria(html);
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  }
);

// Tool 5: Form Accessibility
server.tool(
  "check_form_accessibility",
  "Check form elements for accessibility: verifies labels are associated with inputs, radio/checkbox groups use fieldset/legend, placeholder is not used as sole label, autocomplete hints on personal info fields, and detects duplicate IDs.",
  {
    html: z.string().describe("The HTML content to analyze for form accessibility"),
  },
  async ({ html }) => {
    const result = checkFormAccessibility(html);
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  }
);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error: unknown) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
