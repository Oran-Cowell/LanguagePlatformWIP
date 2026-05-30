const express = require("express");
const app = express();
const cors = require("cors");
const axios = require("axios");
const dotenv = require("dotenv");
const wordDefinition = require("word-definition");

dotenv.config();

const {
  queueRequest,
  translateWithLocalLibreTranslate,
  sanitizeTranslationOutput,
} = require("./lib/localTranslate");
const { getSupportedLanguages } = require("./lib/languages");
const { runDailyTranslationJob, getLondonISODate } = require("./dailyTranslationJob");

// Middleware
app.use(cors());
app.use(express.json());

/**
 * Extra hint lines for Wordle/Hangman: short, varied, no repeated “the word in X is…” boilerplate.
 * The answer itself is returned separately as translatedWord on the API.
 */
function buildWordleHints(englishWord, translated, language) {
  const w = String(englishWord).trim();
  const t = String(translated || w).trim();
  const n = t.length;
  const first = (t[0] || "").toUpperCase();

  const es = [
    t,
    `${n} letras.`,
    `Empieza por ${first}.`,
    `Del vocabulario de los titulares de hoy.`,
    `Di la palabra en voz alta.`,
    `Piensa en el tema del artículo.`,
    `Cognados o familia de palabras útiles.`,
    `Aparece en las noticias del día.`,
    `Repasa otros términos del mismo bloque.`,
    `Una sílaba a la vez.`,
  ];

  const fr = [
    t,
    `${n} lettres.`,
    `Commence par ${first}.`,
    `Vocabulaire tiré des manchettes.`,
    `Prononce-le à voix haute.`,
    `Même thème que l’article.`,
    `Cherche des mots de la même famille.`,
    `Contexte d’actualité.`,
    `Révise le bloc de vocabulaire du jour.`,
    `Avance syllabe par syllabe.`,
  ];

  const de = [
    `"${t}"`,
    `${n} Buchstaben.`,
    `Beginnt mit "${first}".`,
    `Aus dem Vokabular der Schlagzeilen.`,
    `Laut aussprechen.`,
    `Gleiches Thema wie die Meldung.`,
    `Wortfamilie oder ähnliche Wörter.`,
    `Tagesnachrichten-Kontext.`,
    `Wiederhole die Wörter aus dem gleichen Block.`,
    `Silbe für Silbe.`,
  ];

  const table = { es, fr, de };
  if (table[language]) return table[language];

  return [
    t,
    `${n} characters.`,
    `Starts with ${first}.`,
    `From today’s headline vocabulary.`,
    `Say it aloud in your study language.`,
    `Same news theme as the article.`,
    `Look for word-family clues.`,
    `Context: daily news.`,
    `Review other words from the same set.`,
    `One syllable at a time.`,
  ];
}

// Helper function to chunk sentences into phrases of N words (size <= 0 = whole string)
const chunkSentence = (sentence, size = 7) => {
  if (typeof sentence !== "string") {
    throw new Error("Input sentence must be a string.");
  }

  const trimmed = sentence.trim();
  if (!trimmed) return [];
  if (size <= 0) return [trimmed];

  const words = sentence.match(/\S+/g) || []; // Match all words, including punctuation
  const chunks = [];

  for (let i = 0; i < words.length; i += size) {
    chunks.push(words.slice(i, i + size).join(" ")); // Combine into phrases
  }
  return chunks;
};

// Helper function to clean up punctuation and spacing
const fixSpacingAfterPunctuation = (text) => {
  return text.replace(/([.!?])([^ ])/g, "$1 $2"); // Adds a space after punctuation if missing
};

// Helper function to fix spacing and punctuation in a full sentence
function fixSpacingAndPunctuation(text) {
  if (!text) return '';
  // Add a space after punctuation if missing
  let fixed = text.replace(/([.!?])([^ ])/g, '$1 $2');
  // Remove extra spaces before punctuation
  fixed = fixed.replace(/\s+([,.!?;:])/g, '$1');
  // Replace multiple spaces with a single space
  fixed = fixed.replace(/\s{2,}/g, ' ');
  // Trim leading/trailing spaces
  return fixed.trim();
}

// Add endpoint to get supported languages
app.get("/languages", async (req, res) => {
  try {
    const languages = await getSupportedLanguages();
    res.json({ languages });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch supported languages" });
  }
});

app.get("/news/top-headlines", async (req, res) => {
  const apiKey = process.env.NEWS_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: "News service is not configured." });
  }
  const country = String(req.query.country || "us").slice(0, 2);
  try {
    const { data } = await axios.get("https://newsapi.org/v2/top-headlines", {
      params: { country, apiKey },
      timeout: 15000,
    });
    if (data?.status === "error") {
      return res.status(502).json({ error: data.message || "News API error" });
    }
    res.json({ articles: data.articles || [] });
  } catch (err) {
    console.error("NewsAPI fetch failed:", err.message);
    res.status(502).json({ error: "Failed to fetch news headlines." });
  }
});

// Add missing batch-translate endpoint
app.post("/batch-translate", async (req, res) => {
  const { texts, language } = req.body;
  
  if (!texts || !Array.isArray(texts) || !language) {
    return res.status(400).json({ error: "Texts array and language are required." });
  }
  
  try {
    const uniqueTexts = [
      ...new Set(
        texts
          .filter((t) => t != null && String(t).trim() !== "")
          .map((t) => String(t).trim())
      ),
    ];
    console.log(
      `Batch translating ${uniqueTexts.length} unique texts (${texts.length} requested) to ${language}`
    );
    
    const translationPromises = uniqueTexts.map(async (text) => {
      try {
        const translated = await queueRequest(() =>
          translateWithLocalLibreTranslate(text, language)
        );
        return { original: text, translated: translated };
      } catch (err) {
        console.error(`Error translating text "${text.slice(0, 60)}…":`, err.message);
        return { original: text, translated: null };
      }
    });
    
    const results = await Promise.all(translationPromises);
    
    // Convert to the expected format
    const translations = {};
    results.forEach(({ original, translated }) => {
      translations[original] = translated;
    });
    
    res.json({ translations });
  } catch (err) {
    console.error("Error in batch translation:", err.message);
    res.status(500).json({ error: "Translation service unavailable. Please try later." });
  }
});

app.post("/test/wip", async (req, res) => {
  // Default 0 = one translate call per field (much faster than word-chunking + many Python spawns).
  const { summary, titles, language, chunkSize = 0 } = req.body;

  if (!summary || !titles || !language) {
    return res.status(400).json({ error: "Summaries, titles, and language are required." });
  }

  try {
    const chunkedSummaries = summary.map((text) => chunkSentence(text, chunkSize));
    const chunkedTitles = titles.map((text) => chunkSentence(text, chunkSize));

    // Batch all chunks together for more efficient translation
    const allSummaryChunks = chunkedSummaries.flat();
    const allTitleChunks = chunkedTitles.flat();
    
    // Translate all chunks in parallel using queue
    const [translatedSummaryChunks, translatedTitleChunks] = await Promise.all([
      Promise.all(allSummaryChunks.map((chunk) => 
        queueRequest(() => translateWithLocalLibreTranslate(chunk, language))
      )),
      Promise.all(allTitleChunks.map((chunk) => 
        queueRequest(() => translateWithLocalLibreTranslate(chunk, language))
      ))
    ]);

    // Fix spacing after punctuation for each chunk
    const fixedTranslatedSummaryChunks = translatedSummaryChunks.map(fixSpacingAfterPunctuation);
    const fixedTranslatedTitleChunks = translatedTitleChunks.map(fixSpacingAfterPunctuation);

    // Join all chunks and fix the full sentence
    const fullTranslatedSummary = fixSpacingAndPunctuation(fixedTranslatedSummaryChunks.join(' '));
    const fullTranslatedTitle = fixSpacingAndPunctuation(fixedTranslatedTitleChunks.join(' '));

    res.json({
      originalSummaryChunks: allSummaryChunks,
      translatedSummaryChunks: fixedTranslatedSummaryChunks,
      originalTitleChunks: allTitleChunks,
      translatedTitleChunks: fixedTranslatedTitleChunks,
      fullTranslatedSummary,
      fullTranslatedTitle,
    });
  } catch (err) {
    console.error("Error during translation:", err.message);
    res.status(500).json({ error: "Translation service unavailable. Please try later." });
  }
});

app.post("/wordle", async (req, res) => {
  const { word, language } = req.body;

  if (!word || !language) {
    return res.status(400).json({ error: "Word and language are required." });
  }

  try {
    if (language === "en") {
      const w = String(word).trim();
      const hints = [
        `This word appears in today’s news vocabulary.`,
        `It has ${w.length} letters.`,
        `First letter: ${(w[0] || "").toUpperCase()}.`,
        `Use it in a sentence about current events.`,
        `Think about the topic of the article it came from.`,
        `It’s one of the daily practice words.`,
        `Say it out loud to remember it.`,
        `Try breaking it into syllables.`,
        `Connect it to another word you know.`,
        `You’re playing in English — good luck!`,
      ];
      return res.json({
        originalWord: w,
        translatedWord: w,
        translatedHints: hints,
      });
    }

    const w = String(word).trim();
    let translated;
    try {
      translated = await queueRequest(() =>
        translateWithLocalLibreTranslate(w, language)
      );
    } catch (err) {
      console.error(`Error translating word for hints: ${err.message}`);
      return res.status(500).json({ error: "Translation service unavailable." });
    }

    const translatedHints = buildWordleHints(w, translated, language);

    res.json({
      originalWord: w,
      translatedWord: translated,
      translatedHints,
    });
  } catch (err) {
    console.error("Error during word translation:", err.message);
    res.status(500).json({ error: "Translation service unavailable. Please try later." });
  }
});


app.post("/crossword", async (req, res) => {
  const { word, language } = req.body;

  console.log(word)
  console.log(language)

  if (!word || !language) {
    return res.status(400).json({ error: "Word and language are required." });
  }

  try {
    let translatedHint = await queueRequest(() =>
      translateWithLocalLibreTranslate(word, language)
    );
    translatedHint = sanitizeTranslationOutput(translatedHint, String(word));

    res.json({
      originalWord: word,
      translatedHint: translatedHint,
    });
  } catch (err) {
    console.error("Error during word translation crossword:", err.message);
    res.status(500).json({ error: "Translation service unavailable. Please try later." });
  }
});

app.post("/gamewords", async (req, res) => {
  const { words, language } = req.body;
  if (!Array.isArray(words) || !language) {
    return res.status(400).json({ error: "Words (array) and language are required." });
  }
  
  try {
    const normalized = words.map((w) => String(w).trim()).filter(Boolean);
    const unique = [...new Set(normalized)];

    const translationPromises = unique.map(async (word) => {
      try {
        const translated = await queueRequest(() =>
          translateWithLocalLibreTranslate(word, language)
        );
        return { word, translation: translated };
      } catch (err) {
        console.error(`Error translating word "${word}":`, err.message);
        return { word, translation: null };
      }
    });

    const results = await Promise.all(translationPromises);
    const byWord = {};
    results.forEach(({ word, translation }) => {
      byWord[word] =
        translation == null
          ? null
          : sanitizeTranslationOutput(translation, word);
    });

    const translations = {};
    normalized.forEach((w) => {
      translations[w] = byWord[w] ?? null;
    });
    
    res.json({ translations });
  } catch (err) {
    console.error("Error in gamewords translation:", err.message);
    res.status(500).json({ error: "Translation service unavailable. Please try later." });
  }
});

app.post("/admin/run-translation-job", async (req, res) => {
  const secret = process.env.TRANSLATION_JOB_ADMIN_SECRET;
  const provided =
    req.headers["x-admin-secret"] ||
    (typeof req.headers.authorization === "string"
      ? req.headers.authorization.replace(/^Bearer\s+/i, "")
      : "");
  if (!secret || provided !== secret) {
    return res.status(403).json({ error: "Forbidden" });
  }
  const { dateKey, takeover } = req.body || {};
  const dk = dateKey || getLondonISODate();
  runDailyTranslationJob({
    dateKey: dk,
    takeover: Boolean(takeover),
  }).catch((err) => console.error("[admin/run-translation-job]", err));
  return res.status(202).json({ accepted: true, dateKey: dk });
});

// Start server
const PORT = process.env.PORT || 3002;
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
  if (process.env.ENABLE_DAILY_TRANSLATION_CRON === "true") {
    try {
      const cron = require("node-cron");
      cron.schedule(
        "0 22 * * *",
        () => {
          console.log("[cron] Daily translation job (Europe/London 22:00)");
          runDailyTranslationJob({}).catch((err) => console.error("[cron] translation job:", err));
        },
        { timezone: "Europe/London" }
      );
      console.log("[cron] Daily pre-translation scheduled at 22:00 Europe/London");
    } catch (err) {
      console.warn("[cron] Could not schedule translation job:", err.message);
    }
  }
});
