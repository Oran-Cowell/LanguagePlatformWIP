import React, { useMemo, useState, useEffect, useRef, useCallback } from 'react';
import { Tabs, Tab, Alert, Spinner } from "react-bootstrap";
import axios from "axios";
import Crossword from './Crossword';
import Hangman from './Hangman';
import WordleGame from './Wordle';
import WordSearch from './WordSearch';
import LoadingScreen from '../LoadingScreen';
import ConversationGame from "./ConversationGame";
import {
  sanitizeStoredGameWordsForGames,
  buildGameVocabulary,
  selectGameWordsFromVocabulary,
  pickReplacementWordle,
  pickReplacementHangman,
  pickReplacementWordBatch,
} from "../gameTextSanitize";

const MIN_GAME_WORDS = 22;

function mergeSlotsWithFirestore(puzzleWords, sortedGameWords) {
  if (!puzzleWords || puzzleWords.length < MIN_GAME_WORDS) {
    return sortedGameWords;
  }
  return puzzleWords.map((w, i) => {
    const gw = sortedGameWords[i];
    if (gw && String(gw.word).toLowerCase() === String(w).toLowerCase()) {
      return { ...gw, word: w };
    }
    return { id: String(i), word: w, translations: { en: w } };
  });
}

async function applyGamewordTranslations(rows, language) {
  if (!language || language === "en") return rows;
  const need = rows
    .filter((r) => !r.translations[language])
    .map((r) => r.word);
  if (need.length === 0) return rows;
  const response = await axios.post("http://localhost:3002/gamewords", {
    words: need,
    language,
  });
  const tr = response.data.translations || {};
  const pickTranslation = (w) => {
    const k = String(w).trim();
    if (tr[k] != null && tr[k] !== "") return tr[k];
    const found = Object.keys(tr).find(
      (key) => String(key).trim().toLowerCase() === k.toLowerCase()
    );
    return found != null ? tr[found] : null;
  };
  return rows.map((row) => {
    const t = pickTranslation(row.word);
    if (t == null || t === "") return row;
    return {
      ...row,
      translations: { ...row.translations, [language]: t },
    };
  });
}

const Games = ({ newsSummaries, selectedLanguage, gameWords, scrollTargetRef }) => {
  const [loading, setLoading] = useState(true);
  const gamesTabsRef = useRef(null);
  const usedWordsHistoryRef = useRef(new Set());
  const basePuzzleWordsRef = useRef([]);

  const [puzzleSlots, setPuzzleSlots] = useState(null);
  const [guessRowsOverride, setGuessRowsOverride] = useState(null);
  const [mergedConversationRows, setMergedConversationRows] = useState(null);
  const [slotError, setSlotError] = useState("");

  const [wordleNonce, setWordleNonce] = useState(0);
  const [hangmanNonce, setHangmanNonce] = useState(0);
  const [wsNonce, setWsNonce] = useState(0);
  const [cwNonce, setCwNonce] = useState(0);
  const [guessNonce, setGuessNonce] = useState(0);

  const [busy, setBusy] = useState({
    wordle: false,
    hangman: false,
    wordsearch: false,
    crossword: false,
    guess: false,
  });

  const sortedGameWords = useMemo(() => {
    if (!gameWords || gameWords.length === 0) return [];
    return [...gameWords].sort(
      (a, b) => Number(String(a.id)) - Number(String(b.id))
    );
  }, [gameWords]);

  const storageKey = useMemo(
    () => (sortedGameWords || []).map((g) => `${g.id}:${g.word}`).join("|"),
    [sortedGameWords]
  );

  const basePuzzleWords = useMemo(
    () => sanitizeStoredGameWordsForGames(sortedGameWords),
    [sortedGameWords]
  );

  basePuzzleWordsRef.current = basePuzzleWords;

  const currentPuzzleWords = useMemo(() => {
    if (puzzleSlots && puzzleSlots.length === MIN_GAME_WORDS) return puzzleSlots;
    return basePuzzleWords;
  }, [puzzleSlots, basePuzzleWords]);

  useEffect(() => {
    if (basePuzzleWords.length < MIN_GAME_WORDS) return;
    usedWordsHistoryRef.current = new Set(
      basePuzzleWords.map((w) => w.toLowerCase())
    );
    setPuzzleSlots(null);
    setGuessRowsOverride(null);
    setMergedConversationRows(null);
    setSlotError("");
    setWordleNonce(0);
    setHangmanNonce(0);
    setWsNonce(0);
    setCwNonce(0);
    setGuessNonce(0);
  }, [storageKey]);

  useEffect(() => {
    if (currentPuzzleWords.length >= MIN_GAME_WORDS) {
      setLoading(false);
    } else {
      setLoading(true);
    }
  }, [currentPuzzleWords.length]);

  useEffect(() => {
    if (guessRowsOverride) {
      setMergedConversationRows(null);
      return;
    }
    let cancelled = false;
    const merged = mergeSlotsWithFirestore(currentPuzzleWords, sortedGameWords);
    if (!selectedLanguage || selectedLanguage === "en") {
      setMergedConversationRows(merged);
      return () => {
        cancelled = true;
      };
    }
    (async () => {
      try {
        const filled = await applyGamewordTranslations(merged, selectedLanguage);
        if (!cancelled) setMergedConversationRows(filled);
      } catch (e) {
        console.error("Guess row translations:", e);
        if (!cancelled) setMergedConversationRows(merged);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [guessRowsOverride, currentPuzzleWords, sortedGameWords, selectedLanguage]);

  const conversationGameWords =
    guessRowsOverride ??
    mergedConversationRows ??
    sortedGameWords;

  const setBusyKey = (key, v) =>
    setBusy((b) => ({ ...b, [key]: v }));

  const refreshWordle = useCallback(async () => {
    setSlotError("");
    setBusyKey("wordle", true);
    try {
      const v = buildGameVocabulary(newsSummaries);
      const w = pickReplacementWordle(v, usedWordsHistoryRef.current);
      usedWordsHistoryRef.current.add(w.toLowerCase());
      setPuzzleSlots((prev) => {
        const cur =
          prev && prev.length === MIN_GAME_WORDS
            ? [...prev]
            : [...basePuzzleWordsRef.current];
        cur[0] = w;
        return cur;
      });
      setWordleNonce((n) => n + 1);
    } catch (e) {
      console.error(e);
      setSlotError(e.message || "Could not pick a new Wordle word.");
    } finally {
      setBusyKey("wordle", false);
    }
  }, [newsSummaries]);

  const refreshHangman = useCallback(async () => {
    setSlotError("");
    setBusyKey("hangman", true);
    try {
      const v = buildGameVocabulary(newsSummaries);
      const w = pickReplacementHangman(v, usedWordsHistoryRef.current);
      usedWordsHistoryRef.current.add(w.toLowerCase());
      setPuzzleSlots((prev) => {
        const cur =
          prev && prev.length === MIN_GAME_WORDS
            ? [...prev]
            : [...basePuzzleWordsRef.current];
        cur[1] = w;
        return cur;
      });
      setHangmanNonce((n) => n + 1);
    } catch (e) {
      console.error(e);
      setSlotError(e.message || "Could not pick a new Hangman word.");
    } finally {
      setBusyKey("hangman", false);
    }
  }, [newsSummaries]);

  const refreshWordSearch = useCallback(async () => {
    setSlotError("");
    setBusyKey("wordsearch", true);
    try {
      const v = buildGameVocabulary(newsSummaries);
      const batch = pickReplacementWordBatch(v, usedWordsHistoryRef.current, 10, 4, 8);
      batch.forEach((w) => usedWordsHistoryRef.current.add(w.toLowerCase()));
      setPuzzleSlots((prev) => {
        const cur =
          prev && prev.length === MIN_GAME_WORDS
            ? [...prev]
            : [...basePuzzleWordsRef.current];
        for (let i = 0; i < 10; i++) cur[2 + i] = batch[i];
        return cur;
      });
      setWsNonce((n) => n + 1);
    } catch (e) {
      console.error(e);
      setSlotError(e.message || "Could not pick new Word Search words.");
    } finally {
      setBusyKey("wordsearch", false);
    }
  }, [newsSummaries]);

  const refreshCrossword = useCallback(async () => {
    setSlotError("");
    setBusyKey("crossword", true);
    try {
      const v = buildGameVocabulary(newsSummaries);
      const batch = pickReplacementWordBatch(v, usedWordsHistoryRef.current, 10, 4, 10);
      batch.forEach((w) => usedWordsHistoryRef.current.add(w.toLowerCase()));
      setPuzzleSlots((prev) => {
        const cur =
          prev && prev.length === MIN_GAME_WORDS
            ? [...prev]
            : [...basePuzzleWordsRef.current];
        for (let i = 0; i < 10; i++) cur[12 + i] = batch[i];
        return cur;
      });
      setCwNonce((n) => n + 1);
    } catch (e) {
      console.error(e);
      setSlotError(e.message || "Could not pick new Crossword words.");
    } finally {
      setBusyKey("crossword", false);
    }
  }, [newsSummaries]);

  const refreshGuess = useCallback(async () => {
    setSlotError("");
    setBusyKey("guess", true);
    try {
      const v = buildGameVocabulary(newsSummaries);
      const next = selectGameWordsFromVocabulary(
        v,
        usedWordsHistoryRef.current
      );
      next.forEach((w) => usedWordsHistoryRef.current.add(w.toLowerCase()));
      let rows = next.map((w, i) => ({
        id: String(i),
        word: w,
        translations: { en: w },
      }));
      rows = await applyGamewordTranslations(rows, selectedLanguage);
      setGuessRowsOverride(rows);
      setGuessNonce((n) => n + 1);
    } catch (e) {
      console.error(e);
      setSlotError(
        e.message || "Could not pick a new set of words for the Guess game."
      );
    } finally {
      setBusyKey("guess", false);
    }
  }, [newsSummaries, selectedLanguage]);

  if (loading) {
    return <LoadingScreen />;
  }

  const wordleWord = currentPuzzleWords[0];
  const hangmanWord = currentPuzzleWords[1];
  const wordSearchWords = currentPuzzleWords.slice(2, 12);
  const crosswordWords = currentPuzzleWords.slice(12, 22);

  return (
    <div>
      <div ref={scrollTargetRef || gamesTabsRef}></div>
      {currentPuzzleWords.length >= MIN_GAME_WORDS ? (
        <>
          {slotError ? (
            <Alert variant="warning" className="mb-3" style={{ maxWidth: 720, margin: "0 auto" }}>
              {slotError}
            </Alert>
          ) : null}
          <Tabs defaultActiveKey="wordle" id="game-tabs" className="mb-3">
            <Tab eventKey="wordle" title="Wordle">
              <div style={{ borderTop: '1px solid lightGrey' }}><br /></div>
              <WordleGame
                key={`wordle-${wordleNonce}-${wordleWord}`}
                word={wordleWord}
                selectedLanguage={selectedLanguage}
                onRequestNewWords={refreshWordle}
                newWordsLoading={busy.wordle}
              />
            </Tab>
            <Tab eventKey="word Search" title="Word Search">
              <div style={{ borderTop: '1px solid lightGrey' }}><br /></div>
              <WordSearch
                key={`ws-${wsNonce}-${wordSearchWords.join(",")}`}
                words={wordSearchWords}
                selectedLanguage={selectedLanguage}
                onRequestNewWords={refreshWordSearch}
                newWordsLoading={busy.wordsearch}
              />
            </Tab>
            <Tab eventKey="crossword" title="Crossword">
              <div style={{ borderTop: '1px solid lightGrey' }}><br /></div>
              <Crossword
                key={`cw-${cwNonce}-${crosswordWords.join(",")}`}
                words={crosswordWords}
                language={selectedLanguage}
                onRequestNewWords={refreshCrossword}
                newWordsLoading={busy.crossword}
              />
            </Tab>
            <Tab eventKey="hangman" title="Hangman">
              <div style={{ borderTop: '1px solid lightGrey' }}><br /></div>
              <Hangman
                key={`hm-${hangmanNonce}-${hangmanWord}`}
                word={hangmanWord}
                language={selectedLanguage}
                onRequestNewWords={refreshHangman}
                newWordsLoading={busy.hangman}
              />
              <br/>
            </Tab>
            <Tab eventKey="conversation" title="Guess">
              <div style={{ borderTop: '1px solid lightGrey' }}><br /></div>
              <ConversationGame
                key={`guess-${guessNonce}`}
                selectedLanguage={selectedLanguage}
                gameWords={conversationGameWords}
                onRequestNewWords={refreshGuess}
                newWordsLoading={busy.guess}
              />
            </Tab>
          </Tabs>
        </>
      ) : (
        <p>Not enough game words available. Please try again later.</p>
      )}
    </div>
  );
};

export default Games;
