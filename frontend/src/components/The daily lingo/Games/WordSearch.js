import React, { useState, useEffect, useRef } from "react";
import "./WordSearch.css";
import GameLayout from './GameLayout';
import { Button, Spinner } from 'react-bootstrap';
import { stripClueQuotes } from './clueText';
import { sanitizeTranslationForDisplay } from '../gameTextSanitize';
import { GameWithBusyOverlay } from "./GameWithBusyOverlay";
import { LightbulbIcon } from "./LightbulbIcon";

function canPlaceWordInGrid(grid, word, row, col, direction) {
  if (direction === "horizontal" && col + word.length > grid.length) return false;
  if (direction === "vertical" && row + word.length > grid.length) return false;
  for (let i = 0; i < word.length; i++) {
    const r = direction === "vertical" ? row + i : row;
    const c = direction === "horizontal" ? col + i : col;
    if (grid[r][c] !== " " && grid[r][c] !== word[i]) return false;
  }
  return true;
}

function placeWordInGrid(grid, word, row, col, direction) {
  for (let i = 0; i < word.length; i++) {
    const r = direction === "vertical" ? row + i : row;
    const c = direction === "horizontal" ? col + i : col;
    grid[r][c] = word[i];
  }
}

/** Builds grid and placements from uppercase English words (module scope — stable for useEffect). */
function buildWordSearchGrid(wordList) {
  if (!wordList.length) {
    return { grid: [], placements: [] };
  }
  const gridSize = Math.max(
    10,
    Math.max(...wordList.map((word) => word.length)) + 5
  );
  const grid = Array.from({ length: gridSize }, () =>
    Array.from({ length: gridSize }, () => " ")
  );
  const placements = [];
  wordList.forEach((word) => {
    let placed = false;
    for (let attempts = 0; attempts < 100 && !placed; attempts++) {
      const row = Math.floor(Math.random() * gridSize);
      const col = Math.floor(Math.random() * gridSize);
      const direction = Math.random() > 0.5 ? "horizontal" : "vertical";
      if (canPlaceWordInGrid(grid, word, row, col, direction)) {
        placeWordInGrid(grid, word, row, col, direction);
        placements.push({ word, row, col, direction });
        placed = true;
      }
    }
  });
  for (let row = 0; row < gridSize; row++) {
    for (let col = 0; col < gridSize; col++) {
      if (grid[row][col] === " ") {
        grid[row][col] = String.fromCharCode(65 + Math.floor(Math.random() * 26));
      }
    }
  }
  return { grid, placements };
}

/** Duration matches CSS: 0.85s × 3 iterations */
const HINT_FLASH_MS = Math.round(0.85 * 3000);

const WordSearch = ({ words, selectedLanguage, onRequestNewWords, newWordsLoading }) => {
  const [translatedWords, setTranslatedWords] = useState([]);
  const [searchGrid, setSearchGrid] = useState([]);
  const [foundWords, setFoundWords] = useState([]); // Store found words
  const [selection, setSelection] = useState([]); // Store current selection
  const [revealedByHint, setRevealedByHint] = useState([]);
  const [hintFlashWords, setHintFlashWords] = useState([]);
  const hintFlashTimeoutsRef = useRef({});
  const [foundFlashWords, setFoundFlashWords] = useState([]);
  const foundFlashTimeoutsRef = useRef({});
  const [wordPlacements, setWordPlacements] = useState([]);
  const [translationsLoading, setTranslationsLoading] = useState(false);
  const gridRef = useRef(null);
  const isSelectingRef = useRef(false);
  const selectionRef = useRef([]);

  useEffect(() => {
    selectionRef.current = selection;
  }, [selection]);

  const clearHintFlashTimers = () => {
    Object.values(hintFlashTimeoutsRef.current).forEach(clearTimeout);
    hintFlashTimeoutsRef.current = {};
  };

  const clearFoundFlashTimers = () => {
    Object.values(foundFlashTimeoutsRef.current).forEach(clearTimeout);
    foundFlashTimeoutsRef.current = {};
  };

  useEffect(() => {
    return () => {
      clearHintFlashTimers();
      clearFoundFlashTimers();
    };
  }, []);

  useEffect(() => {
    const fetchTranslations = async () => {
      try {
        // Use all provided words (should be exactly 10 for word search)
        const limitedWords = words.slice(0, 10).filter((w) => w && String(w).trim());

        if (limitedWords.length === 0) {
          setTranslatedWords([]);
          setSearchGrid([]);
          setWordPlacements([]);
          setFoundWords([]);
          setRevealedByHint([]);
          clearHintFlashTimers();
          setHintFlashWords([]);
          clearFoundFlashTimers();
          setFoundFlashWords([]);
          setTranslationsLoading(false);
          return;
        }

        setFoundWords([]);
        setRevealedByHint([]);
        clearHintFlashTimers();
        setHintFlashWords([]);
        clearFoundFlashTimers();
        setFoundFlashWords([]);
        setSelection([]);
        setTranslationsLoading(true);
        const translations = await Promise.all(
          limitedWords.map(async (word) => {
            const w = String(word).trim();
            const original = w.toUpperCase();
            try {
              const response = await fetch("http://localhost:3002/wordle", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  word: w,
                  language: selectedLanguage,
                }),
              });

              let data = {};
              try {
                data = await response.json();
              } catch {
                data = {};
              }

              if (!response.ok) {
                return {
                  original,
                  translated: `${original} (hint unavailable)`,
                };
              }

              const tw = data.translatedWord;
              const rawTranslated =
                tw ||
                (Array.isArray(data.translatedHints) && data.translatedHints[0]) ||
                data.translatedHint ||
                original;
              const translated = sanitizeTranslationForDisplay(rawTranslated, original);

              return { original, translated };
            } catch (error) {
              console.error(`Error fetching translation for ${word}:`, error.message);
              return { original, translated: `${original} (hint unavailable)` };
            }
          })
        );

        setTranslatedWords(translations);
        const { grid, placements } = buildWordSearchGrid(
          translations.map((t) => t.original)
        );
        setSearchGrid(grid);
        setWordPlacements(placements);
      } catch (error) {
        console.error("Error fetching translations:", error.message);
      } finally {
        setTranslationsLoading(false);
      }
    };

    fetchTranslations();
  }, [words, selectedLanguage]);

  const wordSearchComplete =
    wordPlacements.length > 0 &&
    wordPlacements.every(
      (p) =>
        foundWords.includes(p.word) || revealedByHint.includes(p.word)
    );

  const nTotal = wordPlacements.length;
  const nGotRight = foundWords.filter((w) => !revealedByHint.includes(w)).length;
  const nHinted = revealedByHint.length;

  const getCellCoordsFromPoint = (clientX, clientY) => {
    const el = document.elementFromPoint(clientX, clientY);
    if (!el || !gridRef.current?.contains(el)) return null;
    const cell = el.closest("[data-ws-row]");
    if (!cell) return null;
    const row = Number(cell.getAttribute("data-ws-row"));
    const col = Number(cell.getAttribute("data-ws-col"));
    if (Number.isNaN(row) || Number.isNaN(col)) return null;
    return [row, col];
  };

  const commitSelection = (cells) => {
    if (cells.length < 2) {
      selectionRef.current = [];
      setSelection([]);
      return;
    }
    for (const placement of wordPlacements) {
      const { word, row, col, direction } = placement;
      const expected = [];
      for (let i = 0; i < word.length; i++) {
        expected.push([
          direction === "vertical" ? row + i : row,
          direction === "horizontal" ? col + i : col,
        ]);
      }
      if (
        cells.length === word.length &&
        cells.every(
          (cell, idx) =>
            cell[0] === expected[idx][0] && cell[1] === expected[idx][1]
        ) &&
        !foundWords.includes(word)
      ) {
        setFoundWords((prev) => [...prev, word]);
        setFoundFlashWords((prev) =>
          prev.includes(word) ? prev : [...prev, word]
        );
        if (foundFlashTimeoutsRef.current[word]) {
          clearTimeout(foundFlashTimeoutsRef.current[word]);
        }
        foundFlashTimeoutsRef.current[word] = window.setTimeout(() => {
          setFoundFlashWords((prev) => prev.filter((w) => w !== word));
          delete foundFlashTimeoutsRef.current[word];
        }, HINT_FLASH_MS);
        break;
      }
    }
    selectionRef.current = [];
    setSelection([]);
  };

  const appendCellToSelection = (row, col) => {
    setSelection((prev) => {
      if (prev.length === 0) {
        const next = [[row, col]];
        selectionRef.current = next;
        return next;
      }
      const last = prev[prev.length - 1];
      if (last[0] === row && last[1] === col) return prev;
      const next = [...prev, [row, col]];
      selectionRef.current = next;
      return next;
    });
  };

  const handleGridPointerDown = (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const coords = getCellCoordsFromPoint(e.clientX, e.clientY);
    if (!coords) return;
    e.preventDefault();
    gridRef.current?.setPointerCapture(e.pointerId);
    isSelectingRef.current = true;
    const next = [coords];
    selectionRef.current = next;
    setSelection(next);
  };

  const handleGridPointerMove = (e) => {
    if (!isSelectingRef.current) return;
    const coords = getCellCoordsFromPoint(e.clientX, e.clientY);
    if (!coords) return;
    appendCellToSelection(coords[0], coords[1]);
  };

  const endGridSelection = (e) => {
    if (!isSelectingRef.current) return;
    isSelectingRef.current = false;
    if (gridRef.current?.hasPointerCapture(e.pointerId)) {
      gridRef.current.releasePointerCapture(e.pointerId);
    }
    commitSelection(selectionRef.current);
  };

  const handleRevealWord = (wordUpper) => {
    if (!wordUpper || foundWords.includes(wordUpper)) return;
    if (revealedByHint.includes(wordUpper)) return;
    setRevealedByHint((prev) => [...prev, wordUpper]);
    setHintFlashWords((prev) =>
      prev.includes(wordUpper) ? prev : [...prev, wordUpper]
    );
    if (hintFlashTimeoutsRef.current[wordUpper]) {
      clearTimeout(hintFlashTimeoutsRef.current[wordUpper]);
    }
    hintFlashTimeoutsRef.current[wordUpper] = window.setTimeout(() => {
      setHintFlashWords((prev) => prev.filter((w) => w !== wordUpper));
      delete hintFlashTimeoutsRef.current[wordUpper];
    }, HINT_FLASH_MS);
  };

  const busyOverlay =
    newWordsLoading || translationsLoading
      ? {
          show: true,
          message: newWordsLoading
            ? "Loading new words…"
            : "Translating word list…",
        }
      : { show: false, message: "" };

  return (
    <GameWithBusyOverlay show={busyOverlay.show} message={busyOverlay.message}>
    <div style={{ width: '100%', padding: '32px 0' }}>
      <div style={{ textAlign: 'center', fontStyle: 'italic', fontSize: 17, margin: '0 auto 24px auto', maxWidth: 700 }}>
        Find the hidden English words in the grid by selecting them in order (horizontally or vertically). <br />
        <b>The list on the right shows the search terms in your study language; the letters in the grid spell the English words.</b> Click and drag to select a word. When you find a word, it will be crossed out. Use the lightbulb next to a word to reveal it in the grid (that word won&apos;t count toward your score).
      </div>
      <GameLayout
        puzzle={
          <div style={{ width: '100%' }}>
            <h1 style={{ fontSize: 28, fontWeight: 700, marginBottom: 12 }}>Word Search</h1>
            <div
              ref={gridRef}
              className="word-search-grid"
              style={{
                margin: "0 auto",
                "--ws-cols": searchGrid.length || 10,
              }}
              onPointerDown={handleGridPointerDown}
              onPointerMove={handleGridPointerMove}
              onPointerUp={endGridSelection}
              onPointerCancel={endGridSelection}
            >
              {searchGrid.map((row, rowIndex) => (
                <div key={rowIndex} className="grid-row" style={{ display: 'flex' }}>
                  {row.map((cell, colIndex) => {
                    const isSelected = selection.some(([r, c]) => r === rowIndex && c === colIndex);
                    const foundPlacement = wordPlacements.find(
                      (placement) =>
                        foundWords.includes(placement.word) &&
                        ((placement.direction === "horizontal" &&
                          placement.row === rowIndex &&
                          colIndex >= placement.col &&
                          colIndex < placement.col + placement.word.length) ||
                         (placement.direction === "vertical" &&
                          placement.col === colIndex &&
                          rowIndex >= placement.row &&
                          rowIndex < placement.row + placement.word.length))
                    );
                    const isFound = !!foundPlacement;
                    const showFoundFlash =
                      foundPlacement &&
                      foundFlashWords.includes(foundPlacement.word);
                    const hintedPlacement = wordPlacements.find(
                      (placement) =>
                        revealedByHint.includes(placement.word) &&
                        !foundWords.includes(placement.word) &&
                        ((placement.direction === "horizontal" &&
                          placement.row === rowIndex &&
                          colIndex >= placement.col &&
                          colIndex < placement.col + placement.word.length) ||
                         (placement.direction === "vertical" &&
                          placement.col === colIndex &&
                          rowIndex >= placement.row &&
                          rowIndex < placement.row + placement.word.length))
                    );
                    const isHintReveal = !!hintedPlacement;
                    const showHintFlash =
                      hintedPlacement &&
                      hintFlashWords.includes(hintedPlacement.word);
                    return (
                      <div
                        key={`${rowIndex}-${colIndex}`}
                        data-ws-row={rowIndex}
                        data-ws-col={colIndex}
                        className={`grid-cell${isSelected ? " selected" : ""}${isFound ? " found" : ""}${showFoundFlash ? " found--flash" : ""}${isHintReveal ? " revealed-hint" : ""}${showHintFlash ? " revealed-hint--flash" : ""}`}
                        style={{
                          backgroundColor: isSelected
                            ? undefined
                            : isHintReveal
                              ? undefined
                              : isFound && showFoundFlash
                                ? undefined
                                : isFound
                                  ? "#b2ffb2"
                                  : "#fff",
                          color: isHintReveal ? "#a00" : "#111",
                          border: "1px solid #888",
                          transition: "background-color 0.2s",
                        }}
                      >
                        {cell}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        }
        sidebar={
          <div style={{ width: '100%' }}>
            <strong>Find These Words:</strong>
            <ol style={{ margin: '8px 0 0 0', paddingLeft: '1.25rem', fontSize: 15, listStylePosition: 'outside' }}>
              {translatedWords.map((word, index) => {
                const originalWord =
                  typeof word === "object" && word.original ? word.original : "";
                const raw =
                  typeof word === "object" && word.translated ? word.translated : word;
                const displayWord = stripClueQuotes(
                  sanitizeTranslationForDisplay(raw, originalWord || raw)
                );
                const keyUpper = (originalWord || "").toUpperCase();
                const isFound = foundWords.includes(keyUpper);
                const hinted = revealedByHint.includes(keyUpper);
                const canReveal = !isFound && !hinted;
                return (
                  <li
                    key={index}
                    style={{
                      marginBottom: 8,
                      fontWeight: 500,
                      listStylePosition: "outside",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <span
                        style={{
                          textDecoration: isFound ? "line-through" : "none",
                          backgroundColor: hinted && !isFound ? "#ffcccc" : undefined,
                          color: hinted && !isFound ? "#a00" : undefined,
                          borderRadius: hinted && !isFound ? 4 : undefined,
                          padding: hinted && !isFound ? "2px 6px" : undefined,
                          flex: "1 1 auto",
                          minWidth: 0,
                        }}
                      >
                        {displayWord}
                      </span>
                      <Button
                        type="button"
                        variant="outline-secondary"
                        size="sm"
                        className="p-1"
                        disabled={!canReveal}
                        onClick={() => handleRevealWord(keyUpper)}
                        title={
                          isFound
                            ? "Already found"
                            : hinted
                            ? "Already revealed"
                            : "Reveal this word in the grid"
                        }
                        aria-label={`Reveal word ${displayWord} in the grid`}
                        style={{
                          lineHeight: 1,
                          minWidth: 36,
                          opacity: canReveal ? 1 : 0.45,
                        }}
                      >
                        <LightbulbIcon size={20} />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ol>
            {wordSearchComplete && (
              <div
                style={{
                  marginTop: 16,
                  padding: "12px 14px",
                  background: "#f8f9fa",
                  borderRadius: 8,
                  border: "1px solid #dee2e6",
                  fontSize: 15,
                }}
              >
                <strong>Results:</strong>{" "}
                {nGotRight} of {nTotal} words found on your own
                {nHinted > 0 ? ` · ${nHinted} revealed with a hint` : ""}.
              </div>
            )}
            {wordSearchComplete && onRequestNewWords && (
              <div style={{ marginTop: 12 }}>
                <Button
                  variant="primary"
                  disabled={newWordsLoading}
                  onClick={async () => {
                    await onRequestNewWords();
                  }}
                  style={{ fontWeight: 600, fontSize: 16, borderRadius: 4 }}
                >
                  {newWordsLoading ? (
                    <>
                      <Spinner animation="border" size="sm" className="me-2" />
                      Loading…
                    </>
                  ) : (
                    "Play again"
                  )}
                </Button>
              </div>
            )}
          </div>
        }
      />
    </div>
    </GameWithBusyOverlay>
  );
};

export default WordSearch;
