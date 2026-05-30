const LIBRETRANSLATE_FALLBACK_LANGUAGES = [
  { code: "en", name: "English" },
  { code: "es", name: "Spanish" },
  { code: "fr", name: "French" },
  { code: "de", name: "German" },
  { code: "zh-Hans", name: "Chinese" },
  { code: "hi", name: "Hindi" },
  { code: "it", name: "Italian" },
  { code: "pt", name: "Portuguese" },
  { code: "ru", name: "Russian" },
  { code: "ja", name: "Japanese" },
  { code: "ko", name: "Korean" },
  { code: "ar", name: "Arabic" },
  { code: "nl", name: "Dutch" },
  { code: "pl", name: "Polish" },
  { code: "sv", name: "Swedish" },
  { code: "tr", name: "Turkish" },
  { code: "uk", name: "Ukrainian" },
  { code: "vi", name: "Vietnamese" },
];

const getSupportedLanguages = async () => {
  const baseUrl = (process.env.LIBRETRANSLATE_URL || "https://libretranslate.com").replace(
    /\/$/,
    ""
  );
  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(`${baseUrl}/languages`, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    clearTimeout(tid);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) {
      throw new Error("Empty language list");
    }
    const byCode = new Map();
    for (const row of data) {
      if (row && typeof row.code === "string" && row.name) {
        byCode.set(row.code, { code: row.code, name: String(row.name) });
      }
    }
    const enRow = data.find((r) => r && r.code === "en");
    let list;
    if (enRow && Array.isArray(enRow.targets) && enRow.targets.length > 0) {
      list = enRow.targets.map((code) => byCode.get(code) || { code, name: code });
    } else {
      list = [...byCode.values()];
    }
    list.sort((a, b) => {
      if (a.code === "en") return -1;
      if (b.code === "en") return 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });
    return list;
  } catch (error) {
    console.error("Failed to fetch LibreTranslate languages:", error.message);
    return LIBRETRANSLATE_FALLBACK_LANGUAGES;
  }
};

/**
 * One global order for rollout: preferred codes first (en exists → nl, fr, …), then remaining alphabetically.
 */
function orderTargetLanguages(supportedList) {
  const preferred = [
    "nl",
    "fr",
    "de",
    "es",
    "it",
    "pt",
    "zh-Hans",
    "zh-Hant",
    "hi",
    "ru",
    "ja",
    "ko",
    "ar",
    "pl",
    "sv",
    "tr",
    "uk",
    "vi",
    "nb",
    "da",
    "fi",
    "el",
    "he",
    "id",
    "th",
    "cs",
    "ro",
    "hu",
    "sk",
    "bg",
  ];
  const codes = (supportedList || [])
    .map((l) => l.code)
    .filter((c) => c && c !== "en");
  const unique = [...new Set(codes)];
  const ordered = [];
  for (const p of preferred) {
    if (unique.includes(p)) ordered.push(p);
  }
  for (const c of [...unique].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }))) {
    if (!ordered.includes(c)) ordered.push(c);
  }
  return ordered;
}

module.exports = {
  LIBRETRANSLATE_FALLBACK_LANGUAGES,
  getSupportedLanguages,
  orderTargetLanguages,
};
