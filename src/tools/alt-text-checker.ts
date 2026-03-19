import * as cheerio from "cheerio";

export interface AltTextResult {
  totalImages: number;
  missingAlt: ImageInfo[];
  emptyAlt: ImageInfo[];
  decorativeAlt: ImageInfo[];
  properlyLabeled: ImageInfo[];
  linkedImagesWithoutAlt: ImageInfo[];
  summary: string;
}

interface ImageInfo {
  src: string;
  alt?: string;
  context: string;
  line?: number;
}

function truncate(str: string, max: number): string {
  if (str.length <= max) return str;
  return str.slice(0, max) + "...";
}

export function checkAltText(html: string): AltTextResult {
  const $ = cheerio.load(html);

  const missingAlt: ImageInfo[] = [];
  const emptyAlt: ImageInfo[] = [];
  const decorativeAlt: ImageInfo[] = [];
  const properlyLabeled: ImageInfo[] = [];
  const linkedImagesWithoutAlt: ImageInfo[] = [];

  $("img").each((_i, el) => {
    const $el = $(el);
    const src = $el.attr("src") || "(no src)";
    const altAttr = $el.attr("alt");
    const parentTag = $el.parent().prop("tagName")?.toLowerCase() || "";
    const context = truncate($.html(el) || "", 120);

    const info: ImageInfo = { src, alt: altAttr, context };

    // Check if the alt attribute exists at all
    if (altAttr === undefined) {
      // Image inside a link with no alt is especially problematic
      if (parentTag === "a") {
        linkedImagesWithoutAlt.push(info);
      } else {
        missingAlt.push(info);
      }
      return;
    }

    // Empty alt is intentionally decorative (role="presentation" equivalent)
    if (altAttr === "") {
      const role = $el.attr("role");
      if (role === "presentation" || role === "none") {
        decorativeAlt.push(info);
      } else {
        emptyAlt.push(info);
      }
      return;
    }

    // Check for low-quality alt text patterns
    const lowQualityPatterns = [
      /^image$/i,
      /^photo$/i,
      /^picture$/i,
      /^img$/i,
      /^untitled$/i,
      /^screenshot$/i,
      /^\d+$/,
      /^DSC_?\d+/i,
      /^IMG_?\d+/i,
      /\.(?:jpg|jpeg|png|gif|svg|webp|bmp)$/i,
    ];

    const isLowQuality = lowQualityPatterns.some((p) => p.test(altAttr.trim()));
    if (isLowQuality) {
      missingAlt.push({ ...info, alt: altAttr });
    } else {
      properlyLabeled.push(info);
    }
  });

  // Also check <input type="image">
  $('input[type="image"]').each((_i, el) => {
    const $el = $(el);
    const src = $el.attr("src") || "(no src)";
    const altAttr = $el.attr("alt");
    const context = truncate($.html(el) || "", 120);
    const info: ImageInfo = { src, alt: altAttr, context };

    if (altAttr === undefined || altAttr.trim() === "") {
      missingAlt.push(info);
    } else {
      properlyLabeled.push(info);
    }
  });

  // Check <area> elements in image maps
  $("area").each((_i, el) => {
    const $el = $(el);
    const href = $el.attr("href") || "(no href)";
    const altAttr = $el.attr("alt");
    const context = truncate($.html(el) || "", 120);
    const info: ImageInfo = { src: href, alt: altAttr, context };

    if (altAttr === undefined || altAttr.trim() === "") {
      missingAlt.push(info);
    } else {
      properlyLabeled.push(info);
    }
  });

  const totalImages =
    missingAlt.length +
    emptyAlt.length +
    decorativeAlt.length +
    properlyLabeled.length +
    linkedImagesWithoutAlt.length;

  const issues =
    missingAlt.length + emptyAlt.length + linkedImagesWithoutAlt.length;

  const summary =
    issues === 0
      ? `All ${totalImages} images have appropriate alt text.`
      : `Found ${issues} issue(s) across ${totalImages} images: ${missingAlt.length} missing/low-quality alt, ${emptyAlt.length} empty alt (ambiguous intent), ${linkedImagesWithoutAlt.length} linked images without alt.`;

  return {
    totalImages,
    missingAlt,
    emptyAlt,
    decorativeAlt,
    properlyLabeled,
    linkedImagesWithoutAlt,
    summary,
  };
}
