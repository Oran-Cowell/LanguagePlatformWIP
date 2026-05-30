import React, { useState, useEffect, useRef } from "react";
import "./Crossword.css";
import GameLayout from './GameLayout';
import { Button, Spinner } from 'react-bootstrap';
import { sanitizeTranslationForDisplay } from '../gameTextSanitize';
import { GameWithBusyOverlay } from "./GameWithBusyOverlay";
import { LightbulbIcon } from "./LightbulbIcon";

function crosswordClueKey(clue) {
  return String(clue?.originalWord || "").toUpperCase();
}

function cellBelongsToClue(r, c, clue) {
  const w = String(clue.originalWord || "").toUpperCase();
  for (let i = 0; i < w.length; i++) {
    const rr = clue.direction === "vertical" ? clue.row + i : clue.row;
    const cc = clue.direction === "horizontal" ? clue.col + i : clue.col;
    if (rr === r && cc === c) return true;
  }
  return false;
}

function isWordCompleteForClue(clue, grid, userGrid) {
  const w = String(clue.originalWord || "").toUpperCase();
  for (let i = 0; i < w.length; i++) {
    const rr = clue.direction === "vertical" ? clue.row + i : clue.row;
    const cc = clue.direction === "horizontal" ? clue.col + i : clue.col;
    const g = grid[rr]?.[cc];
    const u = userGrid[rr]?.[cc];
    if (!g || !u || u.toUpperCase() !== g) return false;
  }
  return true;
}

const HINT_FLASH_MS = Math.round(0.85 * 3000);

const Crossword = ({ words, language, onRequestNewWords, newWordsLoading }) => {
  const [grid, setGrid] = useState([]);
  const [clues, setClues] = useState([]);
  const [userGrid, setUserGrid] = useState([]); // User's input grid
  const [cluesLoading, setCluesLoading] = useState(false);
  /** Uppercase originalWord for clues where the player used the lightbulb reveal. */
  const [hintRevealedKeys, setHintRevealedKeys] = useState([]);
  /** Clue keys playing the one-shot hint flash (input background only). */
  const [hintFlashKeys, setHintFlashKeys] = useState([]);
  const hintFlashTimeoutsRef = useRef({});
  /** Clue keys playing the one-shot green flash after the player completes the word (no hint). */
  const [correctFlashKeys, setCorrectFlashKeys] = useState([]);
  const correctFlashTimeoutsRef = useRef({});
  const prevClueCompleteRef = useRef({});

  const clearHintFlashTimers = () => {
    Object.values(hintFlashTimeoutsRef.current).forEach(clearTimeout);
    hintFlashTimeoutsRef.current = {};
  };

  const clearCorrectFlashTimers = () => {
    Object.values(correctFlashTimeoutsRef.current).forEach(clearTimeout);
    correctFlashTimeoutsRef.current = {};
  };

  useEffect(() => {
    return () => {
      clearHintFlashTimers();
      clearCorrectFlashTimers();
    };
  }, []);

  useEffect(() => {
    if (!clues.length || !grid.length) return;
    clues.forEach((clue) => {
      const k = crosswordClueKey(clue);
      const nowComplete = isWordCompleteForClue(clue, grid, userGrid);
      if (hintRevealedKeys.includes(k)) {
        prevClueCompleteRef.current[k] = nowComplete;
        return;
      }
      const wasComplete = !!prevClueCompleteRef.current[k];
      if (nowComplete && !wasComplete) {
        setCorrectFlashKeys((prev) =>
          prev.includes(k) ? prev : [...prev, k]
        );
        if (correctFlashTimeoutsRef.current[k]) {
          clearTimeout(correctFlashTimeoutsRef.current[k]);
        }
        correctFlashTimeoutsRef.current[k] = window.setTimeout(() => {
          setCorrectFlashKeys((prev) => prev.filter((x) => x !== k));
          delete correctFlashTimeoutsRef.current[k];
        }, HINT_FLASH_MS);
      }
      prevClueCompleteRef.current[k] = nowComplete;
    });
  }, [userGrid, clues, grid, hintRevealedKeys]);

  useEffect(() => {
    const fetchClues = async () => {
      try {
        // Use all provided words (should be exactly 10 for crossword)
        const selectedWords = words
          .slice(0, 10)
          .filter((w) => w && String(w).trim());

        if (selectedWords.length === 0) {
          setCluesLoading(false);
          return;
        }

        setHintRevealedKeys([]);
        clearHintFlashTimers();
        setHintFlashKeys([]);
        clearCorrectFlashTimers();
        setCorrectFlashKeys([]);
        prevClueCompleteRef.current = {};
        setCluesLoading(true);
        const responses = await Promise.all(
          selectedWords.map(async (word) => {
            const w = String(word).trim();
            try {
              const res = await fetch("http://localhost:3002/wordle", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ word: w, language }),
              });
              let data = {};
              try {
                data = await res.json();
              } catch {
                data = {};
              }
              if (!res.ok) {
                return {
                  originalWord: w,
                  translatedHint: w,
                };
              }
              const tw = data.translatedWord;
              const hint =
                tw ||
                (Array.isArray(data.translatedHints) && data.translatedHints[0]) ||
                data.translatedHint ||
                w;
              return {
                originalWord: data.originalWord || w,
                translatedHint: String(hint),
              };
            } catch {
              return {
                originalWord: w,
                translatedHint: w,
              };
            }
          })
        );

        buildCrossword(responses);
      } catch (error) {
        console.error("Error fetching clues:", error);
      } finally {
        setCluesLoading(false);
      }
    };
    
    fetchClues();
  }, [words, language]);

  const buildCrossword = (rawClues) => {
    const clues = (rawClues || []).filter(
      (c) => c && c.originalWord && String(c.originalWord).trim()
    );
    if (clues.length === 0) {
      setGrid([]);
      setClues([]);
      setUserGrid([]);
      return;
    }

    const size = 15;
    const grid = Array.from({ length: size }, () => Array(size).fill(null));
    const placedClues = [];
    const placedWords = [];

    // Helper to check if a word can be placed at a given position and direction, allowing for overlaps
    function canPlace(word, row, col, direction) {
      for (let i = 0; i < word.length; i++) {
        let r = row + (direction === 'vertical' ? i : 0);
        let c = col + (direction === 'horizontal' ? i : 0);
        if (r < 0 || r >= size || c < 0 || c >= size) return false;
        const cell = grid[r][c];
        if (cell && cell !== word[i]) return false;
        // Prevent adjacent words (except at crossing)
        if (!cell) {
          if (direction === 'horizontal') {
            if ((r > 0 && grid[r - 1][c]) || (r < size - 1 && grid[r + 1][c])) return false;
          } else {
            if ((c > 0 && grid[r][c - 1]) || (c < size - 1 && grid[r][c + 1])) return false;
          }
        }
      }
      // Check cells before and after the word to avoid adjacent words
      let beforeR = row - (direction === 'vertical' ? 1 : 0);
      let beforeC = col - (direction === 'horizontal' ? 1 : 0);
      let afterR = row + (direction === 'vertical' ? word.length : 0);
      let afterC = col + (direction === 'horizontal' ? word.length : 0);
      if (beforeR >= 0 && beforeC >= 0 && beforeR < size && beforeC < size && grid[beforeR][beforeC]) return false;
      if (afterR >= 0 && afterC >= 0 && afterR < size && afterC < size && grid[afterR][afterC]) return false;
      return true;
    }

    // Place the first word in the center horizontally
    if (clues.length > 0) {
      const first = clues[0].originalWord.toUpperCase();
      const startRow = Math.floor(size / 2);
      const startCol = Math.floor((size - first.length) / 2);
      for (let i = 0; i < first.length; i++) {
        grid[startRow][startCol + i] = first[i];
      }
      placedClues.push({ ...clues[0], row: startRow, col: startCol, direction: 'horizontal' });
      placedWords.push(first);
    }

    // Place the rest of the words, trying to intersect with existing words
    for (let clueIdx = 1; clueIdx < clues.length; clueIdx++) {
      const word = clues[clueIdx].originalWord.toUpperCase();
      let placed = false;
      // Try to intersect with any letter in any placed word
      for (let placedIdx = 0; placedIdx < placedClues.length && !placed; placedIdx++) {
        const placedClue = placedClues[placedIdx];
        const placedWord = placedClue.originalWord.toUpperCase();
        for (let i = 0; i < word.length && !placed; i++) {
          for (let j = 0; j < placedWord.length && !placed; j++) {
            if (word[i] === placedWord[j]) {
              // Try to place vertically crossing a horizontal word
              if (placedClue.direction === 'horizontal') {
                const row = placedClue.row - i;
                const col = placedClue.col + j;
                if (canPlace(word, row, col, 'vertical')) {
                  for (let k = 0; k < word.length; k++) {
                    grid[row + k][col] = word[k];
                  }
                  placedClues.push({ ...clues[clueIdx], row, col, direction: 'vertical' });
                  placedWords.push(word);
                  placed = true;
                  break;
                }
              }
              // Try to place horizontally crossing a vertical word
              if (placedClue.direction === 'vertical') {
                const row = placedClue.row + j;
                const col = placedClue.col - i;
                if (canPlace(word, row, col, 'horizontal')) {
                  for (let k = 0; k < word.length; k++) {
                    grid[row][col + k] = word[k];
                  }
                  placedClues.push({ ...clues[clueIdx], row, col, direction: 'horizontal' });
                  placedWords.push(word);
                  placed = true;
                  break;
                }
              }
            }
          }
        }
      }
      // If not placed, try random positions as fallback
      if (!placed) {
        for (let tries = 0; tries < 100 && !placed; tries++) {
          const direction = Math.random() > 0.5 ? 'horizontal' : 'vertical';
          const row = Math.floor(Math.random() * size);
          const col = Math.floor(Math.random() * size);
          if (canPlace(word, row, col, direction)) {
            for (let k = 0; k < word.length; k++) {
              if (direction === 'horizontal') grid[row][col + k] = word[k];
              else grid[row + k][col] = word[k];
            }
            placedClues.push({ ...clues[clueIdx], row, col, direction });
            placedWords.push(word);
            placed = true;
          }
        }
      }
      if (!placed) {
        console.warn(`Could not place word: ${word}`);
      }
    }

    setGrid(grid);
    setClues(placedClues);
    // Initialize userGrid with empty strings for cells with letters, null for black cells
    setUserGrid(grid.map(row => row.map(cell => (cell ? '' : null))));
  };

  // Handle user input in a cell
  const handleInput = (rowIdx, colIdx, e) => {
    const val = e.target.value.toUpperCase();
    if (!/^[A-Z]?$/.test(val)) return; // Only allow single letters or empty
    setUserGrid(prev => prev.map((row, r) =>
      row.map((cell, c) => (r === rowIdx && c === colIdx ? val : cell))
    ));
  };

  const revealClueWord = (clue) => {
    const k = crosswordClueKey(clue);
    if (hintRevealedKeys.includes(k)) return;
    setHintRevealedKeys((prev) => [...prev, k]);
    setHintFlashKeys((prev) => (prev.includes(k) ? prev : [...prev, k]));
    if (hintFlashTimeoutsRef.current[k]) {
      clearTimeout(hintFlashTimeoutsRef.current[k]);
    }
    hintFlashTimeoutsRef.current[k] = window.setTimeout(() => {
      setHintFlashKeys((prev) => prev.filter((x) => x !== k));
      delete hintFlashTimeoutsRef.current[k];
    }, HINT_FLASH_MS);
    const w = String(clue.originalWord || "").toUpperCase();
    setUserGrid((prev) => {
      const next = prev.map((row) => [...row]);
      for (let i = 0; i < w.length; i++) {
        const r = clue.direction === "vertical" ? clue.row + i : clue.row;
        const c = clue.direction === "horizontal" ? clue.col + i : clue.col;
        if (next[r] && next[r][c] != null) next[r][c] = w[i];
      }
      return next;
    });
  };

  // Build a map of starting cells to clue numbers
  const numberMap = {};
  clues.forEach((clue, idx) => {
    numberMap[`${clue.row},${clue.col}`] = idx + 1; // 1-based numbering
  });

  const crosswordComplete =
    grid.length > 0 &&
    grid.every((row, r) =>
      row.every((cell, c) => {
        if (!cell) return true;
        const uv = userGrid[r]?.[c];
        return uv && uv.toUpperCase() === cell;
      })
    );

  const nGotRight = clues.filter(
    (c) => !hintRevealedKeys.includes(crosswordClueKey(c))
  ).length;
  const nTotal = clues.length;
  const nHinted = hintRevealedKeys.length;

  const busyOverlay =
    newWordsLoading || cluesLoading
      ? {
          show: true,
          message: newWordsLoading
            ? "Loading new words…"
            : "Loading clues…",
        }
      : { show: false, message: "" };

  return (
    <GameWithBusyOverlay show={busyOverlay.show} message={busyOverlay.message}>
    <div style={{ width: '100%', padding: '32px 0' }}>
      <div style={{ textAlign: 'center', fontStyle: 'italic', fontSize: 17, margin: '0 auto 24px auto', maxWidth: 700 }}>
        Solve the crossword puzzle using clues in your chosen language. <br />
        <b>The list on the right shows the clues in your study language, like Word Search; type the English answers in the grid.</b> Use the lightbulb next to a word to reveal that answer (it won&apos;t count toward your score).
      </div>
      <GameLayout
        puzzle={
          <div className="crossword-puzzle">
            <h1 style={{ fontSize: 28, fontWeight: 700, marginBottom: 12, alignSelf: "flex-start", width: "100%" }}>Crossword</h1>
            <div
              className="crossword-grid-frame"
              style={{ "--cw-cols": grid[0]?.length || 15 }}
            >
              <div className="crossword-grid">
              {grid.map((row, rowIndex) => (
                <div key={rowIndex} className="crossword-row">
                  {row.map((cell, colIndex) => {
                    if (!cell) {
                      return (
                        <div
                          key={`${rowIndex}-${colIndex}`}
                          className="crossword-cell-block"
                        />
                      );
                    }
                    const userVal = userGrid[rowIndex]?.[colIndex] || '';
                    const hintedCluesHere = clues.filter(
                      (clue) =>
                        hintRevealedKeys.includes(crosswordClueKey(clue)) &&
                        cellBelongsToClue(rowIndex, colIndex, clue)
                    );
                    const isHintCell = hintedCluesHere.length > 0;
                    const shouldFlashHint = hintedCluesHere.some((clue) =>
                      hintFlashKeys.includes(crosswordClueKey(clue))
                    );
                    const shouldFlashCorrect =
                      !isHintCell &&
                      clues.some(
                        (clue) =>
                          !hintRevealedKeys.includes(crosswordClueKey(clue)) &&
                          correctFlashKeys.includes(crosswordClueKey(clue)) &&
                          cellBelongsToClue(rowIndex, colIndex, clue)
                      );
                    const isCorrect = userVal && userVal.toUpperCase() === cell;
                    let cellBg = '#fff';
                    if (isHintCell && !shouldFlashHint) {
                      cellBg = '#ffcccc';
                    } else if (!isHintCell && userVal) {
                      if (isCorrect) cellBg = '#b2ffb2';
                      else cellBg = '#ffcccc';
                    }
                    const inputStyle = {};
                    if (!(isHintCell && shouldFlashHint) && !shouldFlashCorrect) {
                      inputStyle.backgroundColor = cellBg;
                    }
                    if (isHintCell) {
                      inputStyle.color = '#a00';
                    } else if (shouldFlashCorrect) {
                      inputStyle.color = '#0a5c36';
                    }
                    const clueNumber = numberMap[`${rowIndex},${colIndex}`];
                    const inputClass =
                      `crossword-cell-input${
                        shouldFlashHint ? " crossword-hint-input-flash" : ""
                      }${
                        shouldFlashCorrect && !shouldFlashHint
                          ? " crossword-correct-input-flash"
                          : ""
                      }`;
                    return (
                      <div
                        key={`${rowIndex}-${colIndex}`}
                        className="crossword-cell-slot"
                      >
                        <input
                          className={inputClass}
                          style={inputStyle}
                          maxLength={1}
                          value={userVal || ''}
                          onChange={e => handleInput(rowIndex, colIndex, e)}
                          disabled={
                            isHintCell ||
                            (!!userVal && userVal.toUpperCase() === cell)
                          }
                          autoComplete="off"
                        />
                        {clueNumber && (
                          <span style={{
                            position: 'absolute',
                            top: 2,
                            left: 4,
                            fontSize: 10,
                            color: '#333',
                            pointerEvents: 'none',
                            fontWeight: 600
                          }}>{clueNumber}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
              </div>
            </div>
          </div>
        }
        sidebar={
          <div style={{ width: '100%' }}>
            <strong>Find These Words:</strong>
            <ol style={{ margin: '8px 0 0 0', paddingLeft: '1.25rem', fontSize: 15, listStylePosition: 'outside' }}>
              {clues.map((clue, index) => {
                const ck = crosswordClueKey(clue);
                const hinted = hintRevealedKeys.includes(ck);
                const complete = isWordCompleteForClue(clue, grid, userGrid);
                const canReveal = !hinted && !complete;
                const displayClue =
                  sanitizeTranslationForDisplay(
                    clue.translatedHint,
                    clue.originalWord
                  ) || `(${clue.originalWord})`;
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
                          flex: "1 1 auto",
                          minWidth: 0,
                          backgroundColor: hinted ? "#ffcccc" : undefined,
                          color: hinted ? "#a00" : undefined,
                          borderRadius: hinted ? 4 : undefined,
                          padding: hinted ? "2px 6px" : undefined,
                        }}
                      >
                        {displayClue}
                      </span>
                      <Button
                        type="button"
                        variant="outline-secondary"
                        size="sm"
                        className="p-1"
                        disabled={!canReveal}
                        onClick={() => revealClueWord(clue)}
                        title={
                          complete
                            ? "Already filled"
                            : hinted
                            ? "Already revealed"
                            : "Reveal this word in the grid"
                        }
                        aria-label={`Reveal word ${displayClue} in the grid`}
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
            {crosswordComplete && (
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
                {nGotRight} of {nTotal} words solved without a hint
                {nHinted > 0 ? ` · ${nHinted} revealed with a hint` : ""}.
              </div>
            )}
            {crosswordComplete && onRequestNewWords && (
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

export default Crossword; // Corrected component export name

