import React, { useState, useMemo, useEffect } from "react";
import { Card, Button, Alert, Spinner } from "react-bootstrap";
import {
  normalizeEnglishArticleToken,
  isValidEnglishGameWord,
} from "../gameTextSanitize";
import { GameWithBusyOverlay } from "./GameWithBusyOverlay";

function shuffle(array) {
  return array
    .map((value) => ({ value, sort: Math.random() }))
    .sort((a, b) => a.sort - b.sort)
    .map(({ value }) => value);
}

const ConversationGame = ({
  selectedLanguage,
  gameWords,
  onRequestNewWords,
  newWordsLoading,
}) => {
  // Only use words that have a translation in the selected language
  const validWords = useMemo(
    () =>
      (gameWords || []).filter((gw) => {
        const en = gw.translations && gw.translations.en;
        if (!en || !gw.translations[selectedLanguage]) return false;
        if (gw.translations.en === gw.translations[selectedLanguage]) return false;
        const token = normalizeEnglishArticleToken(String(gw.word || en).trim());
        return isValidEnglishGameWord(token);
      }),
    [gameWords, selectedLanguage]
  );

  // Generate questions: English word -> translation in selected language
  const questions = useMemo(() => {
    if (!validWords || validWords.length < 4) return [];
    return shuffle(validWords)
      .slice(0, Math.min(10, validWords.length))
      .map((gw) => {
        // Pick 3 random distractors
        const distractors = shuffle(
          validWords.filter((w) => w.word !== gw.word)
        )
          .slice(0, 3)
          .map((w) => w.translations[selectedLanguage]);
        // Shuffle options
        const options = shuffle([
          gw.translations[selectedLanguage],
          ...distractors,
        ]);
        return {
          question: `What is the correct translation for ${gw.translations.en}?`,
          options,
          answer: gw.translations[selectedLanguage],
        };
      });
  }, [validWords, selectedLanguage]);

  const [current, setCurrent] = useState(0);
  const [selected, setSelected] = useState(null);
  const [showResult, setShowResult] = useState(false);
  const [gameOver, setGameOver] = useState(false);

  useEffect(() => {
    setCurrent(0);
    setSelected(null);
    setShowResult(false);
    setGameOver(false);
  }, [gameWords, selectedLanguage]);

  if (!questions.length) {
    return (
      <GameWithBusyOverlay
        show={!!newWordsLoading}
        message="Loading new words…"
      >
        <Card style={{ maxWidth: 600, margin: "0 auto", minHeight: 300 }}>
          <Card.Body>
            {onRequestNewWords && (
              <div style={{ marginBottom: 12 }}>
                <Button
                  variant="outline-secondary"
                  size="sm"
                  disabled={newWordsLoading}
                  onClick={() => onRequestNewWords()}
                  style={{ fontWeight: 600 }}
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
            <div style={{ fontStyle: "italic", color: "#555" }}>
              Not enough words to generate questions. Try another language or check
              back after the daily words load.
            </div>
          </Card.Body>
        </Card>
      </GameWithBusyOverlay>
    );
  }

  const question = questions[current];

  const handleSelect = (option) => {
    setSelected(option);
    setShowResult(true);
  };

  const handleNext = () => {
    setSelected(null);
    setShowResult(false);
    if (current >= questions.length - 1) {
      setGameOver(true);
    } else {
      setCurrent((prev) => prev + 1);
    }
  };

  const handlePlayAgain = async () => {
    if (onRequestNewWords) {
      await onRequestNewWords();
    }
    setCurrent(0);
    setSelected(null);
    setShowResult(false);
    setGameOver(false);
  };

  return (
    <GameWithBusyOverlay
      show={!!newWordsLoading}
      message="Loading new words…"
    >
      <Card style={{ maxWidth: 600, margin: "0 auto", minHeight: 300 }}>
        <Card.Body>
          {gameOver ? (
            <>
              <div style={{ fontSize: 18, marginBottom: 18, fontWeight: 600 }}>
                Quiz complete!
              </div>
              {onRequestNewWords && (
                <Button
                  variant="primary"
                  disabled={newWordsLoading}
                  onClick={handlePlayAgain}
                  style={{ fontWeight: 600 }}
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
              )}
            </>
          ) : (
            <>
              <div style={{ fontSize: 18, marginBottom: 18 }}>{question.question}</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {question.options.map((option, idx) => (
                  <Button
                    key={idx}
                    variant={
                      showResult
                        ? option === question.answer
                          ? "success"
                          : option === selected
                          ? "danger"
                          : "outline-secondary"
                        : "outline-primary"
                    }
                    onClick={() => handleSelect(option)}
                    disabled={showResult}
                    style={{ textAlign: "left", fontWeight: 500 }}
                  >
                    {option}
                  </Button>
                ))}
              </div>
              {showResult && (
                <Alert
                  variant={selected === question.answer ? "success" : "danger"}
                  style={{ marginTop: 18 }}
                >
                  {selected === question.answer
                    ? "Correct!"
                    : `Incorrect. The correct answer is: ${question.answer}`}
                </Alert>
              )}
              {showResult && (
                <Button
                  variant="primary"
                  onClick={handleNext}
                  style={{ marginTop: 12 }}
                >
                  {current >= questions.length - 1 ? "Finish quiz" : "Next Question"}
                </Button>
              )}
            </>
          )}
        </Card.Body>
      </Card>
    </GameWithBusyOverlay>
  );
};

export default ConversationGame; 