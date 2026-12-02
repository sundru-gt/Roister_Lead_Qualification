const TITLE_PREFIX_REGEX =
  /^(?:professor|prof|dr|mrs|mr|ms|miss|sir)\.?(?:\s+|$)/i;

const FIRST_NAME_NON_LETTER_REGEX = /[^\p{L}\p{M}\s.\u2019'-]+/gu;

const EMOJI_AND_SYMBOL_REGEX =
  /[\p{Extended_Pictographic}\p{So}\p{Sk}\p{Sc}\u200D\uFE0F\u20E3]+/gu;

const EXTRA_PUNCT_REGEX = /[~!@#$%^&*+=|\\<>/?]+/g;

const COMPANY_SUFFIXES = [
  "pte\\.?\\s*,?\\s*ltd\\.?",
  "co\\.?\\s*,?\\s*ltd\\.?",
  "pty\\.?\\s*,?\\s*ltd\\.?",
  "sdn\\.?\\s*bhd\\.?",
  "s\\.?\\s*r\\.?\\s*l\\.?",
  "s\\.?\\s*a\\.?\\s*s\\.?",
  "s\\.?\\s*a\\.?",
  "b\\.?\\s*v\\.?",
  "n\\.?\\s*v\\.?",
  "g\\.?\\s*m\\.?\\s*b\\.?\\s*h\\.?",
  "p\\.?\\s*l\\.?\\s*c\\.?",
  "l\\.?\\s*l\\.?\\s*c\\.?",
  "l\\.?\\s*l\\.?\\s*p\\.?",
  "l\\.?\\s*p\\.?",
  "p\\.?\\s*c\\.?",
  "inc\\.?",
  "incorporated",
  "corp\\.?",
  "corporation",
  "ltd\\.?",
  "limited",
  "co\\.?",
  "sarl",
  "ag",
  "se",
];

const TRAILING_SUFFIX_REGEX = new RegExp(
  `(?:,\\s*|\\s+)(?:${COMPANY_SUFFIXES.join("|")})\\s*$`,
  "i"
);

function stripEmojisAndSymbols(value: string): {
  cleaned: string;
  removed: boolean;
} {
  const withoutEmoji = value.replace(EMOJI_AND_SYMBOL_REGEX, " ");
  const withoutPunct = withoutEmoji.replace(EXTRA_PUNCT_REGEX, " ");
  const collapsed = withoutPunct.replace(/\s+/g, " ").trim();
  return {
    cleaned: collapsed,
    removed: collapsed !== value.trim(),
  };
}

export function cleanFirstName(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";

  const sanitized = trimmed
    .replace(FIRST_NAME_NON_LETTER_REGEX, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!sanitized) return "";

  let removedPrefixOrSymbol = sanitized !== trimmed;
  let current = sanitized;
  while (TITLE_PREFIX_REGEX.test(current)) {
    current = current.replace(TITLE_PREFIX_REGEX, "").trim();
    removedPrefixOrSymbol = true;
  }

  if (!current) return "";

  const words = current.split(/\s+/).filter(Boolean);
  if (removedPrefixOrSymbol && words.length > 1) {
    return words[0] ?? "";
  }
  return words.join(" ");
}

export function cleanFullName(
  rawFull: string | null | undefined,
  cleanedFirst: string,
  rawLast: string | null | undefined
): string {
  const cleanLast = stripEmojisAndSymbols(rawLast ?? "").cleaned;
  if (cleanedFirst && cleanLast) {
    return `${cleanedFirst} ${cleanLast}`;
  }
  if (!rawFull) return cleanedFirst || cleanLast;
  const symbolStep = stripEmojisAndSymbols(rawFull);
  let current = symbolStep.cleaned;
  while (TITLE_PREFIX_REGEX.test(current)) {
    current = current.replace(TITLE_PREFIX_REGEX, "").trim();
  }
  return current || cleanedFirst || cleanLast;
}

function stripCompanySuffixes(value: string): string {
  let current = value.trim();
  while (TRAILING_SUFFIX_REGEX.test(current)) {
    current = current.replace(TRAILING_SUFFIX_REGEX, "").trim();
  }
  return current.replace(/,\s*$/, "").trim();
}

function isShortAcronym(value: string): boolean {
  const letters = value.replace(/[^a-zA-Z0-9]/g, "");
  return (
    letters.length > 0 &&
    letters.length <= 6 &&
    letters === letters.toUpperCase() &&
    !value.includes(" ")
  );
}

export function cleanCompanyName(raw: string | null | undefined): string {
  if (!raw) return "";
  let current = stripEmojisAndSymbols(raw).cleaned;
  if (!current) return "";

  const headlineMatch = current.match(/^(.+?)\s+(?:-|–|—|\|)\s+(.+)$/);
  if (headlineMatch && headlineMatch[1]) {
    const left = headlineMatch[1].trim();
    if (!isShortAcronym(left)) {
      current = left;
    }
  }

  const parenMatch = current.match(/^(.+?)\s*\(([^()]+)\)\s*$/);
  if (parenMatch && parenMatch[1] && parenMatch[2]) {
    const outside = stripCompanySuffixes(parenMatch[1].trim());
    const inside = stripCompanySuffixes(parenMatch[2].trim());
    if (
      isShortAcronym(outside) &&
      inside.length > outside.length &&
      !inside.toLowerCase().startsWith("now ")
    ) {
      current = inside;
    } else {
      current = outside;
    }
  }

  current = stripCompanySuffixes(current);
  return current.replace(/\s+/g, " ").trim();
}
