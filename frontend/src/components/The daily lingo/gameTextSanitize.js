import { stripClueQuotes } from "./Games/clueText";

const EMOJI_RE = /\p{Extended_Pictographic}|\p{Emoji_Presentation}/gu;
const SYMBOL_MISC_RE = /[\u2600-\u26FF\u2700-\u27BF\uFE0F\u200D]/g;

/** Remove emoji / pictographs and common dingbat symbols from API or headline text. */
export function stripEmojisAndUnwantedSymbols(s) {
  if (s == null) return "";
  let t = String(s);
  try {
    t = t.replace(EMOJI_RE, "");
  } catch {
    /* ignore environments without Unicode property escapes */
  }
  t = t.replace(SYMBOL_MISC_RE, "");
  t = t.replace(/\s+/g, " ").trim();
  return t;
}

/** Safe line for Word Search / Hangman / hints: no emoji; falls back if nothing readable remains. */
export function sanitizeTranslationForDisplay(s, fallback) {
  const fb = fallback != null ? String(fallback) : "";
  let t = stripEmojisAndUnwantedSymbols(s);
  t = stripClueQuotes(t);
  try {
    if (t && /[\p{L}\p{N}]/u.test(t)) return t;
  } catch {
    if (t && /[a-zA-Z0-9\u00C0-\u024F\u0400-\u04FF\u4E00-\u9FFF\u0900-\u097F]/.test(t)) return t;
  }
  t = stripClueQuotes(stripEmojisAndUnwantedSymbols(fb));
  return t || fb;
}

/** Strip leading/trailing non-letters from English headline tokens (e.g. ♪, punctuation). */
export function normalizeEnglishArticleToken(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  return s.replace(/^[^a-zA-Z]+/g, "").replace(/[^a-zA-Z]+$/g, "");
}

export function isValidEnglishGameWord(word) {
  if (!word || typeof word !== "string") return false;
  if (word.length < 4 || word.length > 20) return false;
  if (!/^[a-zA-Z]+$/.test(word)) return false;
  if (
    word[0] === word[0].toUpperCase() &&
    word.slice(1) === word.slice(1).toLowerCase()
  )
    return false;
  if (word === word.toUpperCase()) return false;
  return true;
}

export const WORDLE_LEN = 5;

export const WORDLE_FALLBACK = [
  "apple", "house", "light", "music", "dance", "plant", "grape", "stone",
  "cloud", "smile", "brain", "heart", "ocean", "lemon", "chair", "table",
  "paper", "green", "dream", "crown", "flame", "storm", "leaf", "track",
  "grand", "spark", "fruit", "plate", "glory", "grain", "brush", "crane",
  "frost", "pride", "sweep", "trace", "wrist", "youth", "zebra", "abode",
  "acorn", "adapt", "adore", "agile", "alarm", "album", "alien", "amble",
].filter((w) => w.length === WORDLE_LEN);

export const GENERIC_FALLBACK = [
  "learning", "language", "practice", "reading", "stories", "world",
  "today", "news", "words", "games", "study", "speaking", "culture",
  "skills", "lesson", "fluent", "meaning", "sentence", "grammar",
  "listen", "travel", "friends", "books", "garden", "market", "public",
  "policy", "report", "source", "member", "ground", "moment", "window",
  "summer", "winter", "manner", "mother", "father", "school", "office",
].filter((w) => /^[a-z]+$/.test(w));

/** Extra pool so new rounds can avoid repeating words without running out of options. */
export const EXTRA_EN_GAME_WORDS = [
  "animal", "answer", "appear", "arrive", "artist", "attack", "author", "avenue",
  "ballot", "basket", "beacon", "beauty", "behave", "belief", "bottle", "branch",
  "bridge", "bright", "broken", "budget", "button", "camera", "canvas", "castle",
  "cattle", "caught", "center", "chance", "change", "charge", "chosen", "circle",
  "clever", "climber", "coffee", "column", "comedy", "cookie", "corner", "costly",
  "cotton", "couple", "course", "create", "credit", "crisis", "custom", "damage",
  "dealer", "degree", "deliver", "desert", "design", "detail", "device", "dinner",
  "doctor", "double", "drawer", "driven", "eagle", "effort", "eighth", "empire",
  "enable", "ending", "engine", "enough", "escape", "estate", "except", "expand",
  "expect", "export", "extend", "fabric", "factor", "failed", "famous", "farmer",
  "faster", "favor", "fellow", "female", "figure", "filter", "finger", "finish",
  "flight", "flower", "follow", "forest", "formal", "fourth", "freeze", "friend",
  "future", "galaxy", "garden", "gather", "gentle", "global", "golden", "ground",
  "growth", "hammer", "handle", "harbor", "health", "height", "hidden", "hockey",
  "honest", "hunger", "ignore", "impact", "import", "income", "indoor", "inform",
  "injury", "inside", "intend", "invent", "island", "jacket", "junior", "keeper",
  "kernel", "ladder", "lately", "lawyer", "leader", "length", "lesson", "likely",
  "linear", "liquor", "listen", "little", "living", "locate", "lonely", "lumber",
  "magnet", "makeup", "manage", "manner", "market", "master", "matter", "medium",
  "member", "memory", "mental", "method", "middle", "minute", "mirror", "mobile",
  "modern", "modest", "module", "moment", "monkey", "mostly", "mother", "motion",
  "murder", "muscle", "museum", "mutual", "narrow", "nation", "native", "nature",
  "nearby", "nearly", "needle", "neighbor", "neither", "nights", "nobody", "normal",
  "notice", "number", "object", "obtain", "office", "online", "option", "orange",
  "origin", "output", "oxygen", "packed", "palace", "parent", "partly", "pastor",
  "patent", "people", "pepper", "period", "permit", "person", "phrase", "picked",
  "planet", "player", "please", "plenty", "pocket", "poetry", "poster", "potato",
  "prefer", "pretty", "priest", "prince", "prison", "profit", "proper", "proven",
  "public", "purple", "puzzle", "rabbit", "racial", "random", "rarely", "rather",
  "reader", "really", "reason", "recall", "recent", "record", "reduce", "reform",
  "regard", "reject", "relief", "remain", "remind", "remote", "remove", "repair",
  "repeat", "report", "rescue", "resort", "result", "retail", "return", "reveal",
  "review", "reward", "rhythm", "riding", "rising", "robust", "ruling", "sacred",
  "safely", "salary", "sample", "saving", "scared", "scheme", "school", "screen",
  "search", "season", "second", "secret", "sector", "select", "seller", "senior",
  "series", "settle", "severe", "shadow", "shared", "shorts", "should", "signal",
  "silent", "silver", "simple", "single", "sister", "slight", "smooth", "soccer",
  "social", "socket", "softly", "soldier", "solely", "solver", "somewhat", "source",
  "spirit", "spread", "spring", "square", "stable", "status", "steady", "stream",
  "street", "stress", "strike", "strong", "studio", "submit", "subtle", "sudden",
  "suffer", "summer", "supply", "surely", "survey", "switch", "symbol", "system",
  "tackle", "talent", "target", "taught", "temple", "tenant", "tender", "tennis",
  "thanks", "theory", "thirty", "though", "thread", "threat", "ticket", "timber",
  "timing", "tissue", "toward", "travel", "treaty", "trophy", "trying", "tunnel",
  "twelve", "twenty", "unable", "unique", "unless", "unlike", "update", "useful",
  "valley", "vendor", "verify", "vessel", "victim", "viewer", "violet", "vision",
  "volume", "waiter", "wealth", "weekly", "weight", "wholly", "window", "winner",
  "winter", "within", "wonder", "worker", "worthy", "writer", "yellow",
].filter(isValidEnglishGameWord);

const ALL_FALLBACK_WORDS = [
  ...new Set([
    ...GENERIC_FALLBACK,
    ...WORDLE_FALLBACK,
    ...EXTRA_EN_GAME_WORDS,
  ]),
].filter((w) => isValidEnglishGameWord(w) && /^[a-zA-Z]+$/.test(w));

export function normalizeExcludedWords(excludeLowercase) {
  if (!excludeLowercase) return new Set();
  if (excludeLowercase instanceof Set) {
    return new Set([...excludeLowercase].map((x) => String(x).toLowerCase()));
  }
  return new Set(
    [...excludeLowercase].map((x) => String(x).toLowerCase())
  );
}

function pickGameWord(pool, used, excluded) {
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  for (const w of shuffled) {
    if (excluded.has(w.toLowerCase())) continue;
    if (used.has(w)) continue;
    used.add(w);
    return w;
  }
  return null;
}

/** Unique vocabulary tokens from article summaries (same rules as daily Firestore pick). */
export function extractVocabularyFromNewsSummaries(newsSummaries) {
  if (!newsSummaries || newsSummaries.length === 0) return [];
  const allWords = newsSummaries
    .map((item) => (item && item.summary) || "")
    .join(" ")
    .split(/\s+/)
    .map((w) => normalizeEnglishArticleToken(w))
    .filter((word) => word.length > 3 && isValidEnglishGameWord(word));
  return [...new Set(allWords)];
}

/**
 * Build 22 words: Wordle (5-letter ASCII), Hangman, Word Search ×10, Crossword ×10.
 * @param {string[]} uniqueWords - candidate English words (article + fallbacks merged by caller).
 * @param {Set<string>|string[]|undefined} excludeLowercase - words already used in earlier rounds (lowercase).
 */
export function selectGameWordsFromVocabulary(uniqueWords, excludeLowercase) {
  const excluded = normalizeExcludedWords(excludeLowercase);
  const used = new Set();
  const slots = [];
  const asciiPool = uniqueWords.filter(
    (w) =>
      isValidEnglishGameWord(w) &&
      /^[a-zA-Z]+$/.test(w) &&
      !excluded.has(w.toLowerCase())
  );

  const wordlePool = asciiPool.filter((w) => w.length === WORDLE_LEN);
  let w0 =
    pickGameWord(wordlePool, used, excluded) ??
    pickGameWord(
      WORDLE_FALLBACK.filter(isValidEnglishGameWord),
      used,
      excluded
    ) ??
    pickGameWord(
      ALL_FALLBACK_WORDS.filter((w) => w.length === WORDLE_LEN),
      used,
      excluded
    );
  if (!w0) {
    throw new Error("No unused five-letter word available for Wordle.");
  }
  slots.push(w0);

  const hangPool = asciiPool.filter((w) => w.length >= 6 && w.length <= 10);
  let w1 =
    pickGameWord(hangPool, used, excluded) ??
    pickGameWord(asciiPool.filter((w) => w.length >= 5), used, excluded) ??
    pickGameWord(
      GENERIC_FALLBACK.filter((w) => w.length >= 6),
      used,
      excluded
    ) ??
    pickGameWord(
      ALL_FALLBACK_WORDS.filter((w) => w.length >= 6 && w.length <= 10),
      used,
      excluded
    ) ??
    pickGameWord(ALL_FALLBACK_WORDS, used, excluded);
  if (!w1) {
    throw new Error("No unused word available for Hangman.");
  }
  slots.push(w1);

  for (let i = 0; i < 10; i++) {
    const pool = asciiPool.filter(
      (w) => w.length >= 4 && w.length <= 8 && !used.has(w)
    );
    let w =
      pickGameWord(pool, used, excluded) ??
      pickGameWord(asciiPool.filter((x) => !used.has(x)), used, excluded) ??
      pickGameWord(GENERIC_FALLBACK.filter((x) => !used.has(x)), used, excluded) ??
      pickGameWord(
        ALL_FALLBACK_WORDS.filter(
          (x) => x.length >= 4 && x.length <= 8 && !used.has(x)
        ),
        used,
        excluded
      ) ??
      pickGameWord(ALL_FALLBACK_WORDS, used, excluded);
    if (!w) {
      throw new Error("No unused word available for Word Search slot.");
    }
    slots.push(w);
  }

  for (let i = 0; i < 10; i++) {
    const pool = asciiPool.filter(
      (w) => w.length >= 4 && w.length <= 10 && !used.has(w)
    );
    let w =
      pickGameWord(pool, used, excluded) ??
      pickGameWord(asciiPool.filter((x) => !used.has(x)), used, excluded) ??
      pickGameWord(GENERIC_FALLBACK.filter((x) => !used.has(x)), used, excluded) ??
      pickGameWord(
        ALL_FALLBACK_WORDS.filter(
          (x) => x.length >= 4 && x.length <= 10 && !used.has(x)
        ),
        used,
        excluded
      ) ??
      pickGameWord(ALL_FALLBACK_WORDS, used, excluded);
    if (!w) {
      throw new Error("No unused word available for Crossword slot.");
    }
    slots.push(w);
  }

  while (slots.length < 22) {
    const w =
      pickGameWord(asciiPool, used, excluded) ??
      pickGameWord(GENERIC_FALLBACK, used, excluded) ??
      pickGameWord(ALL_FALLBACK_WORDS, used, excluded);
    if (!w) break;
    slots.push(w);
  }

  if (slots.length < 22) {
    throw new Error("Could not fill all game word slots.");
  }

  return slots.slice(0, 22);
}

/** Article tokens + the same fallback pools used for the daily Firestore pick. */
export function buildGameVocabulary(newsSummaries) {
  const fromArticles = extractVocabularyFromNewsSummaries(newsSummaries);
  return [
    ...new Set([
      ...fromArticles,
      ...GENERIC_FALLBACK,
      ...WORDLE_FALLBACK,
      ...EXTRA_EN_GAME_WORDS,
    ]),
  ];
}

export function pickReplacementWordle(vocabulary, excludeLowercase) {
  const excluded = normalizeExcludedWords(excludeLowercase);
  const used = new Set();
  const asciiPool = vocabulary.filter(
    (w) =>
      isValidEnglishGameWord(w) &&
      /^[a-zA-Z]+$/.test(w) &&
      !excluded.has(w.toLowerCase())
  );
  const wordlePool = asciiPool.filter((w) => w.length === WORDLE_LEN);
  const w =
    pickGameWord(wordlePool, used, excluded) ??
    pickGameWord(
      WORDLE_FALLBACK.filter(isValidEnglishGameWord),
      used,
      excluded
    ) ??
    pickGameWord(
      ALL_FALLBACK_WORDS.filter((x) => x.length === WORDLE_LEN),
      used,
      excluded
    );
  if (!w) {
    throw new Error("No unused five-letter word available for Wordle.");
  }
  return w;
}

export function pickReplacementHangman(vocabulary, excludeLowercase) {
  const excluded = normalizeExcludedWords(excludeLowercase);
  const used = new Set();
  const asciiPool = vocabulary.filter(
    (w) =>
      isValidEnglishGameWord(w) &&
      /^[a-zA-Z]+$/.test(w) &&
      !excluded.has(w.toLowerCase())
  );
  const hangPool = asciiPool.filter((w) => w.length >= 6 && w.length <= 10);
  const w =
    pickGameWord(hangPool, used, excluded) ??
    pickGameWord(asciiPool.filter((x) => x.length >= 5), used, excluded) ??
    pickGameWord(
      GENERIC_FALLBACK.filter((x) => x.length >= 6),
      used,
      excluded
    ) ??
    pickGameWord(
      ALL_FALLBACK_WORDS.filter((x) => x.length >= 6 && x.length <= 10),
      used,
      excluded
    ) ??
    pickGameWord(ALL_FALLBACK_WORDS, used, excluded);
  if (!w) {
    throw new Error("No unused word available for Hangman.");
  }
  return w;
}

/**
 * Pick `count` distinct words with length in [minLen, maxLen] (Word Search / Crossword).
 */
export function pickReplacementWordBatch(
  vocabulary,
  excludeLowercase,
  count,
  minLen,
  maxLen
) {
  const excluded = normalizeExcludedWords(excludeLowercase);
  const used = new Set();
  const asciiPool = vocabulary.filter(
    (w) =>
      isValidEnglishGameWord(w) &&
      /^[a-zA-Z]+$/.test(w) &&
      !excluded.has(w.toLowerCase())
  );
  const out = [];
  while (out.length < count) {
    const pool = asciiPool.filter(
      (w) => w.length >= minLen && w.length <= maxLen && !used.has(w)
    );
    let w =
      pickGameWord(pool, used, excluded) ??
      pickGameWord(asciiPool.filter((x) => !used.has(x)), used, excluded) ??
      pickGameWord(
        GENERIC_FALLBACK.filter((x) => !used.has(x)),
        used,
        excluded
      ) ??
      pickGameWord(
        ALL_FALLBACK_WORDS.filter(
          (x) =>
            x.length >= minLen &&
            x.length <= maxLen &&
            !used.has(x)
        ),
        used,
        excluded
      ) ??
      pickGameWord(ALL_FALLBACK_WORDS, used, excluded);
    if (!w) {
      throw new Error("Not enough unused words for this puzzle.");
    }
    out.push(w);
  }
  return out;
}

/**
 * Rebuild the 22 English puzzle tokens from Firestore rows so corrupt symbols (e.g. ♪)
 * never reach Word Search / Wordle, while keeping the same selection algorithm.
 */
export function sanitizeStoredGameWordsForGames(sortedGameWords) {
  const raw = (sortedGameWords || []).map((gw) =>
    normalizeEnglishArticleToken(
      String(
        (gw && gw.word) ||
          (gw && gw.translations && gw.translations.en) ||
          ""
      ).trim()
    )
  );
  const validExtracted = [...new Set(raw.filter(isValidEnglishGameWord))];
  const vocabulary = [...new Set([...validExtracted, ...GENERIC_FALLBACK])];
  return selectGameWordsFromVocabulary(vocabulary);
}
