const { spawn } = require("child_process");

const TRANSLATION_CONCURRENCY = Math.max(
  1,
  parseInt(process.env.TRANSLATION_CONCURRENCY || "4", 10)
);
let activeTranslations = 0;
const translationWaitQueue = [];

const runNextTranslation = () => {
  while (
    activeTranslations < TRANSLATION_CONCURRENCY &&
    translationWaitQueue.length > 0
  ) {
    const { resolve, reject, fn } = translationWaitQueue.shift();
    activeTranslations++;
    Promise.resolve()
      .then(() => fn())
      .then(resolve, reject)
      .finally(() => {
        activeTranslations--;
        runNextTranslation();
      });
  }
};

const queueRequest = (fn) => {
  return new Promise((resolve, reject) => {
    translationWaitQueue.push({ resolve, reject, fn });
    runNextTranslation();
  });
};

const translateResultCache = new Map();
const TRANSLATE_CACHE_MAX = 4000;

function normalizeLangCodeForArgos(targetLanguage) {
  if (targetLanguage == null || targetLanguage === "") return "";
  const c = String(targetLanguage).trim();
  if (c === "en") return "en";
  const map = {
    "zh-Hans": "zh",
    "zh-Hant": "zh",
    "pt-BR": "pt",
  };
  return map[c] || c;
}

const translateWithLocalLibreTranslateUncached = async (text, targetLanguage) => {
  return new Promise((resolve, reject) => {
    console.log(`Starting translation: "${text}" to ${targetLanguage}`);

    const pythonScript = `
import sys
import json
from argostranslate import package, translate

try:
    text = sys.argv[1]
    target_lang = sys.argv[2]
    
    print(f"Python: Translating '{text}' to {target_lang}", file=sys.stderr)
    
    installed_languages = translate.get_installed_languages()
    print(f"Python: Found {len(installed_languages)} installed languages", file=sys.stderr)
    
    source_lang = None
    target_lang_obj = None
    
    for lang in installed_languages:
        if lang.code == 'en':
            source_lang = lang
        if lang.code == target_lang:
            target_lang_obj = lang
    
    print(f"Python: Source lang found: {source_lang is not None}", file=sys.stderr)
    print(f"Python: Target lang found: {target_lang_obj is not None}", file=sys.stderr)
    
    if not source_lang or not target_lang_obj:
        for lang in installed_languages:
            if target_lang in lang.code or lang.code in target_lang:
                target_lang_obj = lang
                print(f"Python: Found fallback language: {lang.code}", file=sys.stderr)
                break
    
    if not source_lang or not target_lang_obj:
        print(f"Python: Language {target_lang} not supported", file=sys.stderr)
        print(json.dumps({"error": f"Language {target_lang} not supported"}))
        sys.exit(1)
    
    translated = source_lang.get_translation(target_lang_obj)
    result = translated.translate(text)
    
    print(f"Python: Translation result: '{result}'", file=sys.stderr)
    print(json.dumps({"translatedText": result}))
    
except Exception as e:
    print(f"Python: Error occurred: {str(e)}", file=sys.stderr)
    print(json.dumps({"error": str(e)}))
    sys.exit(1)
`;

    const pythonProcess = spawn("python3", ["-c", pythonScript, text, targetLanguage]);

    let stdout = "";
    let stderr = "";

    pythonProcess.stdout.on("data", (data) => {
      stdout += data.toString();
      console.log(`Python stdout: ${data.toString()}`);
    });

    pythonProcess.stderr.on("data", (data) => {
      stderr += data.toString();
      console.log(`Python stderr: ${data.toString()}`);
    });

    pythonProcess.on("close", (code) => {
      console.log(`Python process exited with code: ${code}`);
      console.log(`Final stdout: ${stdout}`);
      console.log(`Final stderr: ${stderr}`);

      if (code === 0) {
        try {
          const result = JSON.parse(stdout);
          if (result.error) {
            console.error(`Translation error: ${result.error}`);
            reject(new Error(result.error));
          } else {
            console.log(`Translation successful: "${text}" -> "${result.translatedText}"`);
            resolve(result.translatedText);
          }
        } catch (error) {
          console.error(`Failed to parse Python output: ${error.message}`);
          reject(new Error(`Failed to parse Python output: ${error.message}`));
        }
      } else {
        console.error(`Python process failed with code ${code}: ${stderr}`);
        reject(new Error(`Python process failed: ${stderr}`));
      }
    });

    pythonProcess.on("error", (error) => {
      console.error(`Failed to start Python process: ${error.message}`);
      reject(new Error(`Failed to start Python process: ${error.message}`));
    });
  });
};

const translateWithLocalLibreTranslate = async (text, targetLanguage) => {
  const t = String(text);
  const lang = normalizeLangCodeForArgos(String(targetLanguage));
  const cacheKey = `${lang}::${t}`;
  if (translateResultCache.has(cacheKey)) {
    return translateResultCache.get(cacheKey);
  }
  const result = await translateWithLocalLibreTranslateUncached(t, lang);
  if (translateResultCache.size >= TRANSLATE_CACHE_MAX) {
    translateResultCache.clear();
  }
  translateResultCache.set(cacheKey, result);
  return result;
};

function sanitizeTranslationOutput(text, fallback) {
  const fb = fallback != null ? String(fallback) : "";
  if (text == null || text === "") return fb;
  let t = String(text);
  try {
    t = t.replace(/\p{Extended_Pictographic}|\p{Emoji_Presentation}/gu, "");
  } catch {
    /* older runtimes */
  }
  t = t.replace(/[\u2600-\u26FF\u2700-\u27BF\uFE0F\u200D]/g, "");
  t = t.replace(/\s+/g, " ").trim();
  try {
    if (!t || !/[\p{L}\p{N}]/u.test(t)) return fb;
  } catch {
    if (!t || !/[a-zA-Z0-9\u00C0-\u024F]/.test(t)) return fb;
  }
  return t;
}

async function translateWithRetries(text, targetLanguage, { attempts = 3, delayMs = 800 } = {}) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      return await queueRequest(() => translateWithLocalLibreTranslate(text, targetLanguage));
    } catch (e) {
      lastErr = e;
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, delayMs * (i + 1)));
      }
    }
  }
  throw lastErr;
}

module.exports = {
  TRANSLATION_CONCURRENCY,
  queueRequest,
  translateWithLocalLibreTranslate,
  translateWithLocalLibreTranslateUncached,
  normalizeLangCodeForArgos,
  sanitizeTranslationOutput,
  translateWithRetries,
};
