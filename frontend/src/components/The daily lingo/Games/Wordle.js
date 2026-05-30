import React, { useState, useEffect, useMemo } from "react";
import "./Wordle.css";
import GameLayout from './GameLayout';
import { Button, Spinner } from 'react-bootstrap';
import { sanitizeTranslationForDisplay } from '../gameTextSanitize';
import { GameWithBusyOverlay } from "./GameWithBusyOverlay";

const WordleGame = ({
  word,
  selectedLanguage,
  onRequestNewWords,
  newWordsLoading,
}) => {
  const safeWord = useMemo(() => {
    if (!word || typeof word !== "string") return "";
    return word.replace(/\s+/g, "").toUpperCase();
  }, [word]);

  const [targetWord, setTargetWord] = useState(() =>
    word && typeof word === "string" ? word.replace(/\s+/g, "").toUpperCase() : ""
  );
  const [currentGuess, setCurrentGuess] = useState("");
  const [guessList, setGuessList] = useState([]);
  const [gameOver, setGameOver] = useState(false);
  const [allHints, setAllHints] = useState([]);
  const [hintsUnlocked, setHintsUnlocked] = useState(0);
  const [loading, setLoading] = useState(true); // State to track loading status

  const maxGuesses = 6;

  useEffect(() => {
    setTargetWord(safeWord);
    setCurrentGuess("");
    setGuessList([]);
    setGameOver(false);
    setHintsUnlocked(0);
    setAllHints([]);
  }, [safeWord]);

  useEffect(() => {
    const fetchTranslation = async () => {
      if (!safeWord) {
        setAllHints([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const response = await fetch("http://localhost:3002/wordle", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            word: safeWord.toLowerCase(),
            language: selectedLanguage,
          }),
        });

        if (!response.ok) {
          const errorMessage = await response.text();
          throw new Error(`Failed to fetch translation: ${errorMessage}`);
        }

        const data = await response.json();
        setAllHints(data.translatedHints || []);
      } catch (error) {
        console.error(`Error fetching translation:`, error.message);
        setAllHints([]);
      } finally {
        setLoading(false); // Set loading to false once translation is fetched
      }
    };

    fetchTranslation();
  }, [safeWord, selectedLanguage]);

  const handleInputChange = (e) => {
    const value = e.target.value.toUpperCase();
    if (/^[A-Z]*$/.test(value) && value.length <= targetWord.length) {
      setCurrentGuess(value);
    }
  };

  const handleGuessSubmit = () => {
    if (currentGuess.length !== targetWord.length) {
      alert(`Your guess must be exactly ${targetWord.length} letters!`);
      return;
    }

    if (guessList.length >= maxGuesses || gameOver) {
      alert("Game over. Start a new game!");
      return;
    }

    const feedback = currentGuess.split("").map((char, index) => {
      if (char === targetWord[index]) return "correct";
      if (targetWord.includes(char)) return "present";
      return "absent";
    });

    const newGuess = { word: currentGuess, feedback };
    const won = currentGuess === targetWord;
    setGuessList([...guessList, newGuess]);
    setCurrentGuess("");

    if (!won) {
      setHintsUnlocked((n) => n + 1);
    }

    if (won) {
      setGameOver(true);
      alert("You win! 🎉");
    } else if (guessList.length + 1 >= maxGuesses) {
      setGameOver(true);
      alert(`Game Over! The word was ${targetWord}.`);
    }
  };

  const handlePlayAgain = async () => {
    if (onRequestNewWords) {
      await onRequestNewWords();
    } else {
      setCurrentGuess("");
      setGuessList([]);
      setGameOver(false);
      setHintsUnlocked(0);
    }
  };

  if (!targetWord) {
    return (
      <p className="text-muted" style={{ padding: 24 }}>
        No Wordle word is available yet. Try refreshing after the daily words load.
      </p>
    );
  }

  const busyOverlay =
    loading || newWordsLoading
      ? {
          show: true,
          message: newWordsLoading
            ? "Loading new words…"
            : "Loading hints…",
        }
      : { show: false, message: "" };

  return (
    <GameWithBusyOverlay show={busyOverlay.show} message={busyOverlay.message}>
    <div style={{ width: '100%', padding: '32px 0' }}>
      <div style={{ textAlign: 'center', fontStyle: 'italic', fontSize: 17, margin: '0 auto 24px auto', maxWidth: 700 }}>
        Guess the hidden English word in 6 tries. <br />
        <b>Each wrong guess unlocks one more hint in your study language; you still enter the answer in English.</b> Tile colors show how close each guess was. Hints appear on the right.
      </div>
      <GameLayout
        puzzle={
          <div style={{ width: '100%' }}>
            <h1 style={{ fontSize: 28, fontWeight: 700, marginBottom: 12 }}>Wordle</h1>
            <div
              className="wordle-board"
              style={{
                margin: "0 auto",
                marginBottom: 16,
                "--wordle-cols": targetWord.length,
              }}
            >
              {guessList.map((guess, idx) => (
                <div key={idx} className="wordle-row" style={{ display: 'flex', gap: 4, marginBottom: 4 }}>
                  {guess.word.split("").map((char, i) => (
                    <span
                      key={i}
                      className={`wordle-cell ${guess.feedback[i]}`}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontWeight: 700,
                        border: "1px solid #888",
                        backgroundColor:
                          guess.feedback[i] === "correct"
                            ? "#b2ffb2"
                            : guess.feedback[i] === "present"
                              ? "yellow"
                              : "#eee",
                        color: "#111",
                        borderRadius: 4,
                      }}
                    >
                      {char}
                    </span>
                  ))}
                </div>
              ))}
              {!gameOver && (
                <div className="wordle-row" style={{ display: 'flex', gap: 4, marginBottom: 4 }}>
                  {[...Array(targetWord.length)].map((_, idx) => (
                    <span
                      key={idx}
                      className="wordle-cell"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontWeight: 700,
                        border: "1px solid #888",
                        backgroundColor: "#fff",
                        color: "#111",
                        borderRadius: 4,
                      }}
                    >
                      {currentGuess[idx] || ""}
                    </span>
                  ))}
                </div>
              )}
              {!gameOver && (
                <div className="wordle-input" style={{ marginTop: 12, display: 'flex', gap: 8 }}>
                  <input
                    type="text"
                    value={currentGuess}
                    onChange={handleInputChange}
                    maxLength={targetWord.length}
                    disabled={gameOver}
                    style={{
                      fontSize: 18,
                      fontWeight: 600,
                      width: 120,
                      border: '1px solid #888',
                      borderRadius: 4,
                      padding: '4px 8px',
                      color: '#111',
                    }}
                  />
                  <Button onClick={handleGuessSubmit} disabled={gameOver} variant="primary" style={{ fontWeight: 600, fontSize: 16, borderRadius: 4 }}>
                    Submit
                  </Button>
                </div>
              )}
              {gameOver && (
                <div style={{ marginTop: 12, display: "flex", justifyContent: "center" }}>
                  <Button
                    className="reset-button"
                    onClick={handlePlayAgain}
                    variant="primary"
                    disabled={newWordsLoading}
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
          </div>
        }
        sidebar={
          <div style={{ width: '100%' }}>
            <strong>Hints:</strong>
            {hintsUnlocked === 0 && allHints.length > 0 && (
              <p style={{ margin: '8px 0 0', fontSize: 14, color: '#666' }}>
                No hints yet — submit a wrong guess to unlock the first one.
              </p>
            )}
            {hintsUnlocked === 0 && allHints.length === 0 && (
              <p style={{ margin: '8px 0 0', fontSize: 14, color: '#666' }}>
                No hints loaded.
              </p>
            )}
            <ol style={{ margin: '8px 0 0 0', paddingLeft: '1.25rem', fontSize: 15, listStylePosition: 'outside' }}>
              {allHints
                .slice(0, Math.min(hintsUnlocked, allHints.length))
                .map((hint, index) => (
                <li key={index} style={{ marginBottom: 4 }}>
                  {sanitizeTranslationForDisplay(hint, word)}
                </li>
              ))}
            </ol>
          </div>
        }
      />
    </div>
    </GameWithBusyOverlay>
  );
};

export default WordleGame;

