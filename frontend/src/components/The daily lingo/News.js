import React, { useState, useEffect, useCallback } from "react";
import { collection, getDocs, setDoc, doc, updateDoc } from "firebase/firestore";
import { db } from "../Firebase/Firebase"; // Adjust path to firebase.js
import { Dropdown, Container, Alert, Modal } from "react-bootstrap";
import "bootstrap/dist/css/bootstrap.min.css";
import "./News.css";
import TabsContainer from "./TabContainer";
import Logo from "./Logo.png";
import LoadingScreen from './LoadingScreen';
import axios from "axios";
import {
  extractVocabularyFromNewsSummaries,
  selectGameWordsFromVocabulary,
  GENERIC_FALLBACK,
} from "./gameTextSanitize";

const BACKEND_BASE = process.env.REACT_APP_BACKEND_URL || "http://localhost:3002";

/** Used if /languages fails (e.g. backend offline); keep in sync with server fallback where practical. */
const LANGUAGES_CLIENT_FALLBACK = [
  { code: "en", name: "English" },
  { code: "es", name: "Spanish" },
  { code: "fr", name: "French" },
  { code: "de", name: "German" },
  { code: "zh-Hans", name: "Chinese" },
  { code: "hi", name: "Hindi" },
];

function migrateLanguageCode(prev, langs) {
  if (prev == null || !langs || langs.length === 0) return prev;
  const codes = new Set(langs.map((l) => l.code));
  if (codes.has(prev)) return prev;
  if (prev === "zh" && codes.has("zh-Hans")) return "zh-Hans";
  if (prev === "no" && codes.has("nb")) return "nb";
  if (codes.has("en")) return "en";
  return langs[0]?.code ?? prev;
}

function LanguageSelectMenu({ languages }) {
  return (
    <Dropdown.Menu style={{ maxHeight: "500px", overflowY: "auto" }}>
      {languages.length === 0 ? (
        <Dropdown.Header className="text-muted small">Loading languages…</Dropdown.Header>
      ) : (
        languages.map((lang) => (
          <Dropdown.Item key={lang.code} eventKey={lang.code}>
            {lang.name}
          </Dropdown.Item>
        ))
      )}
    </Dropdown.Menu>
  );
}

// Simple in-memory cache for translations
const translationCache = new Map();

function getTodayGameWordsCollectionName() {
  const today = new Date();
  return `gameWords_${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
}

function getTodayCollectionName() {
  const today = new Date();
  return `news_${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
}

const News = () => {
  const [selectedLanguage, setSelectedLanguage] = useState(() => {
    try {
      return localStorage.getItem("selectedLanguage");
    } catch {
      return null;
    }
  });
  const [availableLanguages, setAvailableLanguages] = useState([]);
  const [newsSummaries, setNewsSummaries] = useState([]);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(() => {
    try {
      return Boolean(localStorage.getItem("selectedLanguage"));
    } catch {
      return false;
    }
  });
  const [showModal, setShowModal] = useState(false);
  const [gameWords, setGameWords] = useState([]); // [{word, translations: {en, es, ...}}]
  const [translationsReady, setTranslationsReady] = useState(false); // Track when TabsContainer translations are ready
  const [rateLimited, setRateLimited] = useState(false); // Track if rate limited by Google Translate

  // Preload games data in background
  useEffect(() => {
    if (selectedLanguage && !isLoading) {
      // Preload games data in background
      const preloadGames = async () => {
        try {
          const gameWordsCollectionName = getTodayGameWordsCollectionName();
          const gameWordsCollection = collection(db, gameWordsCollectionName);
          const gameWordsDocs = await getDocs(gameWordsCollection);
          const gameWordsArr = gameWordsDocs.docs
            .map(docSnap => ({ id: docSnap.id, ...docSnap.data() }))
            .sort((a, b) => Number(String(a.id)) - Number(String(b.id)));
          
          if (gameWordsArr.length > 0) {
            setGameWords(gameWordsArr);
          }
        } catch (error) {
          console.error('Failed to preload games data:', error);
        }
      };
      
      preloadGames();
    }
  }, [selectedLanguage, isLoading]);

  useEffect(() => {
    if (!localStorage.getItem("selectedLanguage")) {
      setShowModal(true);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await axios.get(`${BACKEND_BASE}/languages`);
        const langs = Array.isArray(data?.languages) ? data.languages : [];
        if (cancelled) return;
        if (langs.length === 0) {
          const fb = LANGUAGES_CLIENT_FALLBACK;
          setAvailableLanguages(fb);
          setSelectedLanguage((prev) => {
            try {
              const next = migrateLanguageCode(prev, fb);
              if (next !== prev && next != null) {
                localStorage.setItem("selectedLanguage", next);
              }
              return next;
            } catch {
              return prev;
            }
          });
          return;
        }
        setAvailableLanguages(langs);
        setSelectedLanguage((prev) => {
          try {
            const next = migrateLanguageCode(prev, langs);
            if (next !== prev && next != null) {
              localStorage.setItem("selectedLanguage", next);
            }
            return next;
          } catch {
            return prev;
          }
        });
      } catch (e) {
        console.error("Failed to load languages:", e);
        if (!cancelled) {
          const fb = LANGUAGES_CLIENT_FALLBACK;
          setAvailableLanguages(fb);
          setSelectedLanguage((prev) => {
            try {
              const next = migrateLanguageCode(prev, fb);
              if (next !== prev && next != null) {
                localStorage.setItem("selectedLanguage", next);
              }
              return next;
            } catch {
              return prev;
            }
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch news from NewsAPI
  useEffect(() => {
    const fetchOrCacheNews = async () => {
      if (selectedLanguage == null) {
        setIsLoading(false);
        return;
      }

      const startTime = performance.now();
      setIsLoading(true);
      setError("");
      setTranslationsReady(false); // Reset translations ready state
      const collectionName = getTodayCollectionName();
      const gameWordsCollectionName = getTodayGameWordsCollectionName();
      
      try {
        // Fetch news and game words in parallel
        const [newsCollection, gameWordsCollection] = await Promise.all([
          getDocs(collection(db, collectionName)),
          getDocs(collection(db, gameWordsCollectionName))
        ]);

        let news = newsCollection.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() }));
        // Limit to first 10 articles even when loading from Firestore
        news = news.slice(0, 10);
        let gameWordsArr = gameWordsCollection.docs
          .map(docSnap => ({ id: docSnap.id, ...docSnap.data() }))
          .sort((a, b) => Number(String(a.id)) - Number(String(b.id)));

        // If no news found, fetch via backend (NewsAPI key stays server-side)
        if (news.length === 0) {
          const { data } = await axios.get(`${BACKEND_BASE}/news/top-headlines`, {
            params: { country: "us" },
          });

          if (data.articles) {
            // Limit to first 10 articles only
            const limitedArticles = data.articles.slice(0, 10);
            
            let translationMap = {};
            if (selectedLanguage && selectedLanguage !== "en") {
              const summaries = limitedArticles.map((a) =>
                (a.description || a.content || "").trim()
              );
              const titles = limitedArticles.map((a) => (a.title || "").trim());
              const uniqueTexts = [...new Set([...summaries, ...titles].filter(Boolean))];
              translationMap = await batchFetchTranslations(uniqueTexts, selectedLanguage);
            }

            news = await Promise.all(limitedArticles.map(async (article, idx) => {
              const originalSummary = article.description || article.content || "";
              const originalTitle = article.title || "";
              const sKey = originalSummary.trim();
              const tKey = originalTitle.trim();
              let translatedSummary =
                selectedLanguage && selectedLanguage !== "en" && sKey
                  ? translationMap[sKey] ?? null
                  : null;
              let translatedTitle =
                selectedLanguage && selectedLanguage !== "en" && tKey
                  ? translationMap[tKey] ?? null
                  : null;

              const newsObj = {
                id: String(idx),
                subject: article.source?.name || "General",
                title: originalTitle,
                summary: originalSummary,
                url: article.url,
                translations: {
                  en: { summary: originalSummary, title: originalTitle },
                  ...(translatedSummary && translatedTitle && selectedLanguage && selectedLanguage !== "en"
                    ? { [selectedLanguage]: { summary: translatedSummary, title: translatedTitle } }
                    : {}),
                },
              };

              await setDoc(doc(db, collectionName, String(idx)), newsObj);
              return newsObj;
            }));
          } else {
            setError("No articles found.");
            setIsLoading(false);
            return;
          }
        } else {
          const limitedNews = news.slice(0, 10);
          let trMap = {};
          if (selectedLanguage && selectedLanguage !== "en") {
            const textsNeeded = new Set();
            for (const item of limitedNews) {
              const hasSummary =
                item.translations &&
                item.translations[selectedLanguage] &&
                item.translations[selectedLanguage].summary;
              const hasTitle =
                item.translations &&
                item.translations[selectedLanguage] &&
                item.translations[selectedLanguage].title;
              if (!hasSummary && item.summary && String(item.summary).trim()) {
                textsNeeded.add(String(item.summary).trim());
              }
              if (!hasTitle && item.title && String(item.title).trim()) {
                textsNeeded.add(String(item.title).trim());
              }
            }
            if (textsNeeded.size > 0) {
              trMap = await batchFetchTranslations([...textsNeeded], selectedLanguage);
            }
          }

          const translationPromises = limitedNews.map(async (item) => {
            const hasSummary =
              item.translations &&
              item.translations[selectedLanguage] &&
              item.translations[selectedLanguage].summary;
            const hasTitle =
              item.translations &&
              item.translations[selectedLanguage] &&
              item.translations[selectedLanguage].title;

            if (selectedLanguage && selectedLanguage !== "en" && (!hasSummary || !hasTitle)) {
              let translatedSummary = hasSummary
                ? item.translations[selectedLanguage].summary
                : null;
              let translatedTitle = hasTitle
                ? item.translations[selectedLanguage].title
                : null;
              const sKey = item.summary ? String(item.summary).trim() : "";
              const tKey = item.title ? String(item.title).trim() : "";
              if (!translatedSummary && sKey) translatedSummary = trMap[sKey] ?? null;
              if (!translatedTitle && tKey) translatedTitle = trMap[tKey] ?? null;

              if (translatedSummary && translatedTitle) {
                const updatedTranslations = {
                  ...(item.translations || {}),
                  en: { summary: item.summary, title: item.title },
                  [selectedLanguage]: { summary: translatedSummary, title: translatedTitle },
                };
                await updateDoc(doc(db, collectionName, item.id), {
                  translations: updatedTranslations,
                });
                return { ...item, translations: updatedTranslations };
              }
            }
            return item;
          });

          news = (await Promise.all(translationPromises)).slice(0, 10);
        }
        
        setNewsSummaries(news);

        // Log the number of articles being processed
        console.log(`Processing ${news.length} articles (limited to first 10)`);

        // --- OPTIMIZED GAME WORDS LOGIC ---
        let needToSelectWords = gameWordsArr.length < 22;
        let selectedWords = [];
        
        if (needToSelectWords) {
          // Extract and filter words from all news summaries
          const uniqueWords = extractVocabularyFromNewsSummaries(news);
          if (uniqueWords.length > 0) {
            selectedWords = selectGameWordsFromVocabulary(uniqueWords);
          } else {
            selectedWords = selectGameWordsFromVocabulary(GENERIC_FALLBACK);
          }
          
          // Store in Firestore with only English for now
          await Promise.all(selectedWords.map(async (word, idx) => {
            await setDoc(doc(db, gameWordsCollectionName, String(idx)), {
              word,
              translations: { en: word }
            });
          }));
          
          gameWordsArr = selectedWords.map((word, idx) => ({ id: String(idx), word, translations: { en: word } }));
        }
        
        // Batch translate missing game words
        if (selectedLanguage && selectedLanguage !== 'en') {
          const wordsToTranslate = gameWordsArr.filter(gw => !gw.translations[selectedLanguage]).map(gw => gw.word);
          
          if (wordsToTranslate.length > 0) {
            try {
              // Call backend to translate all missing words in one request
              const response = await axios.post(`${BACKEND_BASE}/gamewords`, {
                words: wordsToTranslate,
                language: selectedLanguage
              });
              
              const translations = response.data.translations || {};
              const pickTranslation = (w) => {
                const k = String(w).trim();
                if (translations[k] != null && translations[k] !== "") return translations[k];
                const found = Object.keys(translations).find(
                  (key) => String(key).trim().toLowerCase() === k.toLowerCase()
                );
                return found != null ? translations[found] : null;
              };

              await Promise.all(gameWordsArr.map(async (gw) => {
                if (gw.translations[selectedLanguage]) return;
                const t = pickTranslation(gw.word);
                if (t != null && t !== "") {
                  const updatedTranslations = {
                    ...gw.translations,
                    [selectedLanguage]: t,
                  };
                  await updateDoc(doc(db, gameWordsCollectionName, gw.id), {
                    translations: updatedTranslations,
                  });
                  gw.translations = updatedTranslations;
                }
              }));
            } catch (error) {
              console.error('Failed to translate game words:', error);
            }
          }
        }
        
        setGameWords(gameWordsArr);
        // --- END GAME WORDS LOGIC ---

        // Log performance metrics
        const endTime = performance.now();
        console.log(`App loaded in ${(endTime - startTime).toFixed(2)}ms`);

      } catch (err) {
        setError("Failed to fetch news.");
        setTranslationsReady(true);
      } finally {
        setIsLoading(false);
      }
    };
    fetchOrCacheNews();
  }, [selectedLanguage]);

  // Handle language selection
  const handleLanguageChange = (languageCode) => {
    setSelectedLanguage(languageCode);
    localStorage.setItem("selectedLanguage", languageCode); // Store the selection in localStorage
    setShowModal(false); // Close the modal after selection
  };

  const handleTranslationsReady = useCallback(() => {
    setTranslationsReady(true);
  }, []);

  async function batchFetchTranslations(texts, language) {
    if (rateLimited) return {};
    const trimmed = texts
      .map((t) => (typeof t === "string" ? t.trim() : t))
      .filter(Boolean);
    const unique = [...new Set(trimmed)];
    if (unique.length === 0 || !language) return {};

    const uncached = unique.filter((t) => !translationCache.has(`${t}_${language}`));
    if (uncached.length === 0) {
      return Object.fromEntries(
        unique.map((t) => [t, translationCache.get(`${t}_${language}`)])
      );
    }

    console.log(
      `Batch translation: ${uncached.length} new strings (${unique.length} unique) → ${language}`
    );

    try {
      const response = await fetch(`${BACKEND_BASE}/batch-translate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts: uncached, language }),
      });

      if (response.status === 429) {
        setRateLimited(true);
        setError(
          "Translation service is temporarily unavailable due to rate limiting. Please try again later."
        );
        return {};
      }

      if (!response.ok) {
        console.error("Batch translation failed:", response.status, response.statusText);
        return {};
      }

      const data = await response.json();
      const translations = data.translations || {};
      Object.entries(translations).forEach(([k, v]) => {
        if (v) translationCache.set(`${k}_${language}`, v);
      });

      return Object.fromEntries(
        unique.map((t) => [t, translationCache.get(`${t}_${language}`) ?? null])
      );
    } catch (e) {
      console.error("Batch translation error:", e);
      return {};
    }
  }

  async function fetchTranslation(text, language) {
    const trimmed = typeof text === "string" ? text.trim() : text;
    if (!trimmed || !language || rateLimited) return null;
    const map = await batchFetchTranslations([trimmed], language);
    return map[trimmed] ?? null;
  }

  const languageSelectLabel =
    availableLanguages.find((lang) => lang.code === selectedLanguage)?.name || "Select Language";

  return (
    <div className="position-relative">
      <header className="news-header">
        <div className="news-header-lang">
          <Dropdown onSelect={handleLanguageChange}>
            <Dropdown.Toggle
              variant="outline-secondary"
              size="sm"
              id="language-selector-toolbar"
              className="news-outline-btn text-start text-truncate"
              title="Change study language"
            >
              {languageSelectLabel}
            </Dropdown.Toggle>
            <LanguageSelectMenu languages={availableLanguages} />
          </Dropdown>
        </div>

        <div className="news-header-brand">
          <img src={Logo} alt="the daily lino" className="daily-lingo-logo" />
          <h6 className="news-tagline">
            Daily news and puzzles to help your language learning.
          </h6>
        </div>
      </header>
      <div style={{ borderTop: "1px solid lightGrey" }}></div>

      <Container className="mt-4">
        {selectedLanguage && (isLoading || !translationsReady) && !error && (
          <LoadingScreen
            showProgressBar={false}
            headline={
              isLoading
                ? "Retrieving today's articles…"
                : "Preparing your news view…"
            }
          />
        )}
        {error ? (
          <Alert variant="warning" className="mt-3">
            {error}
          </Alert>
        ) : null}
        {rateLimited && (
          <Alert variant="danger" className="mt-3">
            Translation service is temporarily unavailable due to rate limiting. Please try again later.
          </Alert>
        )}
        {!isLoading && !error && selectedLanguage && !rateLimited && (
          <TabsContainer 
            newsSummaries={newsSummaries} 
            selectedLanguage={selectedLanguage} 
            gameWords={gameWords}
            onTranslationsReady={handleTranslationsReady}
          />
        )}
      </Container>

      {/* Modal for selecting language — must pick a language; backdrop / Esc do not close */}
      <Modal
        show={showModal}
        onHide={() => {}}
        backdrop="static"
        keyboard={false}
        centered
      >
        <Modal.Header closeButton={false}>
          <Modal.Title>Please Select Your Target Language</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Dropdown onSelect={handleLanguageChange}>
            <Dropdown.Toggle variant="secondary" id="language-selector-modal">
              {languageSelectLabel}
            </Dropdown.Toggle>
            <LanguageSelectMenu languages={availableLanguages} />
          </Dropdown>
        </Modal.Body>
      </Modal>
    </div>
  );
};

export default News;
