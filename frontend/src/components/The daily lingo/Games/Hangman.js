import React, { useState } from "react";
import { sanitizeTranslationForDisplay } from "../gameTextSanitize";
import GameLayout from './GameLayout';
import { Button, Spinner } from 'react-bootstrap';
import { GameWithBusyOverlay } from "./GameWithBusyOverlay";

const HangmanDrawing = ({ incorrectGuesses }) => {
  // Each part is drawn in order: base, pole, beam, rope, head, body, left arm, right arm, left leg, right leg
  // We'll use 6 attempts, so: base, pole+beam+rope, head, body, arms, legs
  return (
    <svg height="200" width="160" style={{ margin: '0 auto', display: 'block' }}>
      {/* Base */}
      <line x1="10" y1="190" x2="150" y2="190" stroke="#444" strokeWidth="4" />
      {/* Pole */}
      {incorrectGuesses > 0 && <line x1="40" y1="190" x2="40" y2="20" stroke="#444" strokeWidth="4" />}
      {/* Beam */}
      {incorrectGuesses > 1 && <line x1="40" y1="20" x2="110" y2="20" stroke="#444" strokeWidth="4" />}
      {/* Rope */}
      {incorrectGuesses > 2 && <line x1="110" y1="20" x2="110" y2="50" stroke="#444" strokeWidth="4" />}
      {/* Head */}
      {incorrectGuesses > 3 && <circle cx="110" cy="65" r="15" stroke="#444" strokeWidth="4" fill="none" />}
      {/* Body */}
      {incorrectGuesses > 4 && <line x1="110" y1="80" x2="110" y2="130" stroke="#444" strokeWidth="4" />}
      {/* Left Arm */}
      {incorrectGuesses > 5 && <line x1="110" y1="100" x2="90" y2="120" stroke="#444" strokeWidth="4" />}
      {/* Right Arm */}
      {incorrectGuesses > 5 && <line x1="110" y1="100" x2="130" y2="120" stroke="#444" strokeWidth="4" />}
      {/* Left Leg */}
      {incorrectGuesses > 5 && <line x1="110" y1="130" x2="95" y2="160" stroke="#444" strokeWidth="4" />}
      {/* Right Leg */}
      {incorrectGuesses > 5 && <line x1="110" y1="130" x2="125" y2="160" stroke="#444" strokeWidth="4" />}
    </svg>
  );
};

const Hangman = ({
  word,
  language = "en",
  onRequestNewWords,
  newWordsLoading,
}) => {
  const maxAttempts = 6;

  const [guesses, setGuesses] = useState([]);
  const [attemptsLeft, setAttemptsLeft] = useState(maxAttempts);
  const [gameOver, setGameOver] = useState(false);
  const [win, setWin] = useState(false);
  const [translationClue, setTranslationClue] = useState("");
  const [loading, setLoading] = useState(true);

  React.useEffect(() => {
    setGuesses([]);
    setAttemptsLeft(maxAttempts);
    setGameOver(false);
    setWin(false);
  }, [word]);

  React.useEffect(() => {
    const fetchTranslation = async () => {
      if (!word || typeof word !== "string") {
        setTranslationClue("");
        setLoading(false);
        return;
      }
      const w = String(word).trim();
      const englishLower = w.toLowerCase();
      setLoading(true);
      try {
        const response = await fetch("http://localhost:3002/wordle", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            word: w.toLowerCase(),
            language,
          }),
        });

        if (!response.ok) {
          throw new Error(`Failed to fetch translation`);
        }

        const data = await response.json();
        const twRaw = (data.translatedWord || "").trim();

        if (language === "en") {
          setTranslationClue(twRaw || w);
        } else {
          const usable =
            twRaw && twRaw.toLowerCase() !== englishLower ? twRaw : "";
          setTranslationClue(
            usable
              ? sanitizeTranslationForDisplay(usable, w)
              : "(translation unavailable)"
          );
        }
      } catch (error) {
        console.error(`Error fetching translation:`, error.message);
        setTranslationClue("");
      } finally {
        setLoading(false);
      }
    };

    fetchTranslation();
  }, [word, language]);

  const handlePlayAgain = async () => {
    if (onRequestNewWords) {
      await onRequestNewWords();
    } else {
      setGuesses([]);
      setAttemptsLeft(maxAttempts);
      setGameOver(false);
      setWin(false);
    }
  };

  const targetWord =
    word && typeof word === "string" ? word.replace(/\s+/g, "").toUpperCase() : "";

  const handleGuess = (letter) => {
    if (gameOver || guesses.includes(letter)) return;

    setGuesses([...guesses, letter]);

    if (!targetWord.includes(letter.toUpperCase())) {
      setAttemptsLeft(attemptsLeft - 1);
      if (attemptsLeft - 1 === 0) {
        setGameOver(true);
      }
    } else {
      const revealedWord = targetWord.split("").map((char) => (guesses.includes(char) || char === letter.toUpperCase() ? char : "_")).join("");
      if (revealedWord === targetWord) {
        setWin(true);
        setGameOver(true);
      }
    }
  };

  const renderWord = () => {
    return targetWord
      .split("")
      .map((char, index) => (guesses.includes(char) ? char : "_"))
      .join(" ");
  };

  if (!targetWord) {
    return (
      <p className="text-muted" style={{ padding: 24 }}>
        No Hangman word is available yet.
      </p>
    );
  }

  const busyOverlay =
    loading || newWordsLoading
      ? {
          show: true,
          message: newWordsLoading
            ? "Loading new words…"
            : "Translating clue…",
        }
      : { show: false, message: "" };

  return (
    <GameWithBusyOverlay show={busyOverlay.show} message={busyOverlay.message}>
    <div style={{ width: '100%' }}>
      <div style={{ textAlign: 'center', fontStyle: 'italic', fontSize: 17, margin: '0 auto 24px auto', maxWidth: 700 }}>
        Guess the hidden English word by suggesting letters. <br />
        <b>The clue is the word in your study language that matches the English answer — you still guess the English spelling.</b> Each incorrect guess draws another part of the hangman. The clue is shown on the right. Can you guess the word before the drawing is complete?
      </div>
      <GameLayout
        puzzle={
          <div style={{ width: '100%' }}>
            <div style={{ background: '#fff', border: '1px solid #ddd', borderRadius: 8, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.04)', width: '100%', maxWidth: 340, margin: '0 auto' }}>
              <h1 style={{ fontSize: 28, fontWeight: 700, marginBottom: 12 }}>Hangman</h1>
              <HangmanDrawing incorrectGuesses={maxAttempts - attemptsLeft} />
              <div style={{ fontSize: "2rem", margin: "16px 0" }}>{renderWord()}</div>
            </div>
          </div>
        }
        sidebar={
          <div style={{ width: '100%' }}>
            {translationClue && (
              <div style={{ marginBottom: 16, fontStyle: 'italic', color: '#007bff', fontSize: 16 }}>
                <strong>Clue:</strong>{" "}
                <span>{sanitizeTranslationForDisplay(translationClue, word)}</span>
              </div>
            )}
            <div style={{ marginBottom: 12, fontSize: 16 }}>Attempts Left: <strong>{attemptsLeft}</strong></div>
            <div style={{ marginBottom: 18, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {"abcdefghijklmnopqrstuvwxyz".split("").map((letter) => (
                <Button
                  key={letter}
                  onClick={() => handleGuess(letter.toUpperCase())}
                  disabled={guesses.includes(letter.toUpperCase()) || gameOver}
                  variant="primary"
                  style={{ minWidth: 32, minHeight: 32, padding: 0, fontWeight: 600, fontSize: 18, borderRadius: 4 }}
                >
                  {letter}
                </Button>
              ))}
            </div>
            {gameOver && (
              <div style={{ marginTop: 16 }}>
                <h2 style={{ fontSize: 20, fontWeight: 700 }}>{win ? "You Win! 🎉" : "Game Over 😢"}</h2>
                <p style={{ fontSize: 16 }}>
                  The word was: <strong>{word}</strong>
                </p>
                <Button
                  onClick={handlePlayAgain}
                  variant="primary"
                  disabled={newWordsLoading}
                  style={{ marginTop: 8, fontWeight: 600, fontSize: 16, borderRadius: 4 }}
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

export default Hangman;
