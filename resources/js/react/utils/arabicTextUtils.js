/**
 * Utilities for detecting and extracting Arabic text from article HTML blocks
 * so client-side Web Speech API only reads the Arabic portion.
 */

// Base Arabic letters (excludes harakat/diacritics and presentation ligatures like ﷺ / ﷻ)
const ARABIC_LETTER_REGEX = /[\u0621-\u063A\u0641-\u064A\u066E-\u066F\u0671-\u06D3\u06D5\u06EE-\u06EF\u06FA-\u06FC]/g;

// Contiguous Arabic phrase matcher: Arabic letters, diacritics, Quranic annotation marks,
// tatweel, and Arabic punctuation/connectors.
const ARABIC_RUN_REGEX = /[\u0621-\u063A\u0640-\u065F\u066E-\u06D3\u06D5-\u06ED\u06FA-\u06FC]+(?:\s+[\u0621-\u063A\u0640-\u065F\u066E-\u06D3\u06D5-\u06ED\u06FA-\u06FC]+|[،؛؟.!])*/g;

// Minimum base Arabic letters required before showing an audio player
// (avoids noisy players on isolated short words or symbols like ﷺ)
export const DEFAULT_MIN_ARABIC_LETTERS = 10;

// Block-level HTML tags that may contain Arabic passages inside an article
const ARABIC_CONTAINER_TAGS = new Set([
  'P',
  'BLOCKQUOTE',
  'DIV',
  'LI',
  'UL',
  'OL',
]);

/**
 * Count base Arabic letters in a plain text string.
 */
export const countArabicLetters = (text) => {
  if (!text || typeof text !== 'string') return 0;
  const matches = text.match(ARABIC_LETTER_REGEX);
  return matches ? matches.length : 0;
};

/**
 * Extract only Arabic text phrases from a mixed-language string.
 * Non-Arabic words (Indonesian/Latin), numbers, and honorific symbols are stripped.
 */
export const extractArabicText = (text) => {
  if (!text || typeof text !== 'string') return '';

  const runs = text.match(ARABIC_RUN_REGEX);
  if (!runs || runs.length === 0) return '';

  const cleaned = runs
    .map((run) => run.replace(/\s+/g, ' ').trim())
    .filter((run) => countArabicLetters(run) > 0)
    .join(' ، ')
    .replace(/^[،؛؟.\s!]+|[،؛؟\s!]+$/g, '')
    .replace(/\s+([،؛؟.!])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned;
};

/**
 * Check whether plain text contains enough Arabic content to warrant an audio player.
 */
export const hasPlayableArabicText = (text, minLetters = DEFAULT_MIN_ARABIC_LETTERS) => {
  const arabicOnly = extractArabicText(text);
  return countArabicLetters(arabicOnly) >= minLetters;
};

/**
 * Parse sanitized article HTML into sequential segments for rendering with:
 * - per-block Arabic audio players right beneath blocks that contain Arabic text
 * - inline AdSense split position preserved after the 2nd top-level <p>
 *
 * Returns:
 *   {
 *     segments: Array<{ id: string, html: string, arabicText: string | null }>,
 *     adAfterSegmentIndex: number, // index in `segments` after which to render inline ad (-1 means append at end)
 *   }
 */
export const parseArticleContentSegments = (
  cleanHtml,
  { minLetters = DEFAULT_MIN_ARABIC_LETTERS, slug = 'article' } = {}
) => {
  if (!cleanHtml || typeof cleanHtml !== 'string') {
    return { segments: [], adAfterSegmentIndex: -1 };
  }

  if (typeof DOMParser === 'undefined') {
    return {
      segments: [{ id: `${slug}-seg-0`, html: cleanHtml, arabicText: null }],
      adAfterSegmentIndex: -1,
    };
  }

  const doc = new DOMParser().parseFromString(cleanHtml, 'text/html');
  const children = Array.from(doc.body.children);

  if (children.length === 0) {
    return {
      segments: [{ id: `${slug}-seg-0`, html: cleanHtml, arabicText: null }],
      adAfterSegmentIndex: -1,
    };
  }

  // First find the child index corresponding to the 2nd top-level <p>
  let splitChildIndex = -1;
  let paragraphCount = 0;
  for (let i = 0; i < children.length; i++) {
    if (children[i].tagName === 'P') {
      paragraphCount++;
      if (paragraphCount === 2) {
        splitChildIndex = i;
        break;
      }
    }
  }

  const segments = [];
  let htmlBuffer = '';
  let adAfterSegmentIndex = -1;
  let arabicBlockCounter = 0;

  const flushBuffer = () => {
    if (!htmlBuffer) return;
    segments.push({
      id: `${slug}-html-${segments.length}`,
      html: htmlBuffer,
      arabicText: null,
    });
    htmlBuffer = '';
  };

  for (let i = 0; i < children.length; i++) {
    const el = children[i];
    const isContainer = ARABIC_CONTAINER_TAGS.has(el.tagName);
    const extractedArabic = isContainer ? extractArabicText(el.textContent || '') : '';
    const isPlayableArabic = extractedArabic && countArabicLetters(extractedArabic) >= minLetters;

    if (isPlayableArabic) {
      flushBuffer();
      arabicBlockCounter++;
      segments.push({
        id: `${slug}-ar-${arabicBlockCounter}`,
        html: el.outerHTML,
        arabicText: extractedArabic,
      });
    } else {
      htmlBuffer += el.outerHTML;
    }

    if (i === splitChildIndex && i < children.length - 1) {
      flushBuffer();
      adAfterSegmentIndex = segments.length - 1;
    }
  }

  flushBuffer();

  return { segments, adAfterSegmentIndex };
};
