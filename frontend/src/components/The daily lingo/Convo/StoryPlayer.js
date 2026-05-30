import React, { useState, useRef, useEffect } from 'react';
import { Alert, ProgressBar } from 'react-bootstrap';

const stringSimilarity = (a, b) => {
  // Simple similarity: case-insensitive, ignore punctuation, allow minor typos
  const normalize = str => str.toLowerCase().replace(/[^\w\sáéíóúüñ]/gi, '').trim();
  const na = normalize(a);
  const nb = normalize(b);
  if (na === nb) return 1;
  // Levenshtein distance (basic)
  const matrix = Array(nb.length + 1).fill(null).map(() => Array(na.length + 1).fill(null));
  for (let i = 0; i <= na.length; i++) matrix[0][i] = i;
  for (let j = 0; j <= nb.length; j++) matrix[j][0] = j;
  for (let j = 1; j <= nb.length; j++) {
    for (let i = 1; i <= na.length; i++) {
      const indicator = na[i - 1] === nb[j - 1] ? 0 : 1;
      matrix[j][i] = Math.min(
        matrix[j][i - 1] + 1, // deletion
        matrix[j - 1][i] + 1, // insertion
        matrix[j - 1][i - 1] + indicator // substitution
      );
    }
  }
  const distance = matrix[nb.length][na.length];
  const maxLen = Math.max(na.length, nb.length);
  return 1 - distance / maxLen;
};

const HINTS = [
  'Listen carefully to the prompt.',
  'Try to repeat the response as closely as possible.',
  'Focus on pronunciation and key words.'
];

const ATTEMPTS = 3;
const TIMER_SECONDS = 10;

const StoryPlayer = () => {
  const { description, questions } = require('./gymStory.json');
  const [currentQuestionKey, setCurrentQuestionKey] = useState('question 1');
  const [showFinished, setShowFinished] = useState(false);
  const [attemptsLeft, setAttemptsLeft] = useState(ATTEMPTS);
  const [timer, setTimer] = useState(TIMER_SECONDS);
  const [listening, setListening] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [transcript, setTranscript] = useState('');
  const [resetTranscriptOnNext, setResetTranscriptOnNext] = useState(false); // flag to reset transcript on next speech after pause
  const resetTranscriptOnNextRef = useRef(false); // ref to sync with event handler
  const lastResultIndexRef = useRef(0); // NEW: track last processed result index
  const [listenStep, setListenStep] = useState(true); // NEW: true = must do listen step first
  const [listenSelected, setListenSelected] = useState(null); // NEW: which listen option selected
  const [listenError, setListenError] = useState(''); // NEW: feedback for listen step
  const [transcriptSegments, setTranscriptSegments] = useState([]); // NEW: array of spoken segments
  const [justPaused, setJustPaused] = useState(false); // NEW: track if last event was a pause
  const [pendingFailedAttempt, setPendingFailedAttempt] = useState(false); // NEW: track if a failed match happened during listening
  const timerRef = useRef();
  const recognitionRef = useRef();
  const pauseTimeoutRef = useRef(); // NEW: for pause detection
  const isEnd = currentQuestionKey === 'end' || currentQuestionKey === 'question end' || currentQuestionKey === 'question 0';
  const current = questions[currentQuestionKey];
  const [showIntro, setShowIntro] = useState(true); // NEW: show intro screen with play button
  const storyPlayerRef = useRef(null); // NEW: for auto-scroll
  const [showInstruction, setShowInstruction] = useState(true); // NEW: control when to show instruction
  // Remove conversationTranscript, lastUserTranscript, and sidebar
  const [lastAttemptedTranscript, setLastAttemptedTranscript] = useState(''); // NEW: persist last attempt for UI

  // Speech Synthesis for prompt (active listening)
  const speakPrompt = () => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel(); // Stop any previous speech
      const utter = new window.SpeechSynthesisUtterance(current.question);
      utter.lang = 'en'; // Optionally set to target language
      window.speechSynthesis.speak(utter);
    }
  };

  // Timer logic (only for speech step)
  useEffect(() => {
    if (!isEnd && attemptsLeft > 0 && listening && !listenStep) {
      timerRef.current = setInterval(() => {
        setTimer(t => {
          if (t <= 1) {
            clearInterval(timerRef.current);
            setAttemptsLeft(a => a - 1);
            setErrorMsg('Time ran out! Try again.');
            setListening(false);
            return TIMER_SECONDS;
          }
          return t - 1;
        });
      }, 1000);
    }
    return () => clearInterval(timerRef.current);
  }, [listening, attemptsLeft, isEnd, listenStep]);

  // Reset state on new question
  useEffect(() => {
    setAttemptsLeft(ATTEMPTS);
    setTimer(TIMER_SECONDS);
    setErrorMsg('');
    setTranscript('');
    setListening(false);
    setListenStep(!isEnd); // Only require listen step if not end
    setListenSelected(null);
    setListenError('');
    setTranscriptSegments([]);
    setJustPaused(false);
    setPendingFailedAttempt(false); // Reset on new question
    setLastAttemptedTranscript(''); // Reset last attempt on new question
  }, [currentQuestionKey, isEnd]);

  // Effect to sync resetTranscriptOnNext state with recognition event handler
  useEffect(() => {
    resetTranscriptOnNextRef.current = resetTranscriptOnNext;
  }, [resetTranscriptOnNext]);

  // Auto-scroll to game when not showing intro
  useEffect(() => {
    if (!showIntro && storyPlayerRef.current) {
      storyPlayerRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [showIntro]);

  // Speech Recognition logic (only for speech step)
  const startListening = () => {
    setErrorMsg('');
    setShowInstruction(false); // Hide instruction when user starts attempt
    setTranscript('');
    setPendingFailedAttempt(false);
    setResetTranscriptOnNext(false);
    lastResultIndexRef.current = 0; // Reset on new listen
    setLastAttemptedTranscript(''); // Clear last attempt only when starting a new one
    // Do NOT reset lastUserTranscript here
    if (!('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)) {
      setErrorMsg('Speech recognition not supported in this browser.');
      return;
    }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US'; // Optionally set to target language
    recognition.interimResults = true;
    recognition.continuous = true; // Continuous mode for accumulating transcript
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      let said = '';
      // If flagged to reset transcript on next speech, only use the latest result
      if (resetTranscriptOnNextRef.current) {
        said = event.results[event.resultIndex][0].transcript;
        setTranscript(said);
        setResetTranscriptOnNext(false);
        lastResultIndexRef.current = event.resultIndex; // Start from here next time
      } else {
        // Only accumulate from lastResultIndexRef.current onwards
        for (let i = lastResultIndexRef.current; i <= event.resultIndex; ++i) {
          said += event.results[i][0].transcript;
        }
        setTranscript(said);
      }
      // Remove matching logic from here
      // Only reset the pause timer on every result
      if (pauseTimeoutRef.current) clearTimeout(pauseTimeoutRef.current);
      pauseTimeoutRef.current = setTimeout(() => {
        setTranscript('');
        setResetTranscriptOnNext(true); // Next speech starts fresh
        lastResultIndexRef.current = event.resultIndex + 1; // Start from next result
      }, 3000);
    };
    recognition.onerror = (event) => {
      setErrorMsg('Speech recognition error: ' + event.error);
      setListening(false);
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
    };
    recognitionRef.current = recognition;
    recognition.start();
    setListening(true);
  };

  const stopListening = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }
    setListening(false);
    // Only match and show errors when the user releases the button
    if (transcript && !pendingFailedAttempt) {
      const responses = [current.responseOne, current.responseTwo, current.responseThree].filter(Boolean);
      let matched = false;
      for (let i = 0; i < responses.length; i++) {
        const sim = stringSimilarity(transcript, responses[i][1]);
        if (sim > 0.8) {
          handleResponseClick(responses[i][0]);
          matched = true;
          break;
        }
      }
      if (!matched) {
        setAttemptsLeft(a => a - 1);
        setErrorMsg('Did not match any response. Try again.');
      }
    }
    setPendingFailedAttempt(false);
    setTranscript(transcript); // Persist transcript after attempt
    setErrorMsg(''); // Clear error on stop if not set above
  };

  const handleResponseClick = (nextKey) => {
    // Only add to transcript if a correct match was made
    const responses = [current.responseOne, current.responseTwo, current.responseThree].filter(Boolean);
    let userResponse = '';
    for (let i = 0; i < responses.length; i++) {
      const sim = stringSimilarity(transcript, responses[i][1]);
      if (sim > 0.8) {
        userResponse = responses[i][1];
        break;
      }
    }
    if (userResponse) {
      // setConversationTranscript(prev => [
      //   ...prev,
      //   { type: 'prompt', text: current.question },
      //   { type: 'user', text: userResponse }
      // ]);
    }
    setLastAttemptedTranscript(transcript); // Persist transcript after an attempt
    if (nextKey === 'end' || nextKey === 0) {
      setCurrentQuestionKey('end');
      setShowFinished(true);
    } else {
      setCurrentQuestionKey(`question ${nextKey}`);
      setShowFinished(false);
    }
  };

  // Listen step handler
  const handleListenSelect = (idx) => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setListenSelected(idx);
    setListenError('');
    const options = current.listenOptions || [];
    if (options[idx] && options[idx].correct) {
      setListenStep(false);
      setListenError('');
    } else {
      setListenError('Incorrect. Try again!');
    }
  };

  // Only stop listening on mouse up/leave
  const handleMouseDown = () => {
    if (!outOfAttempts) startListening();
  };
  const handleMouseUp = () => {
    stopListening();
  };
  const handleMouseLeave = () => {
    stopListening();
  };

  // If out of attempts, show correct answer and disable input
  const outOfAttempts = attemptsLeft <= 0;

  // Reset current question (for out of attempts reset)
  const handleResetCurrentQuestion = () => {
    setAttemptsLeft(ATTEMPTS);
    setTimer(TIMER_SECONDS);
    setErrorMsg('');
    setTranscript('');
    setListening(false);
    setPendingFailedAttempt(false);
  };

  return (
    <div ref={storyPlayerRef} style={{ maxWidth: 600, margin: 'auto', fontFamily: 'Arial, sans-serif', minHeight: '100vh', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', boxSizing: 'border-box', padding: '32px 0' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        {showIntro ? (
          <div style={{ textAlign: 'center', padding: '48px 0' }}>
            <h2 style={{ fontSize: 32, marginBottom: 16 }}>🏋️ Story: Gym Intro</h2>
            <p style={{ fontSize: 18, color: '#444', marginBottom: 32 }}><em>{description}</em></p>
            <button
              style={{
                padding: '14px 40px',
                fontSize: 20,
                backgroundColor: '#e7f1ff',
                border: '1px solid #b6d4fe',
                borderRadius: 10,
                cursor: 'pointer',
                fontWeight: 'bold',
                color: '#084298',
                boxShadow: '0 2px 8px rgba(0,0,0,0.04)'
              }}
              onClick={() => setShowIntro(false)}
            >
              ▶ Play
            </button>
          </div>
        ) : (
          <>
            {showFinished && (
              <Alert variant="success" style={{ marginBottom: 16 }}>
                Conversation complete! 🎉
              </Alert>
            )}
            {isEnd && (
              <button
                style={{
                  display: 'block',
                  width: '100%',
                  padding: '12px 16px',
                  marginBottom: '10px',
                  fontSize: '16px',
                  backgroundColor: '#d1e7dd',
                  border: '1px solid #0f5132',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  textAlign: 'center',
                  color: '#0f5132',
                  fontWeight: 'bold'
                }}
                onClick={() => {
                  setCurrentQuestionKey('question 1');
                  setShowFinished(false);
                }}
              >
                Restart Conversation
              </button>
            )}
            {/* Listen step UI */}
            {!isEnd && listenStep && (
              <>
                <div style={{ margin: '32px 0 18px 0', textAlign: 'center' }}>
                  <button
                    style={{
                      padding: '14px 32px',
                      fontSize: '18px',
                      backgroundColor: '#e7f1ff',
                      border: '1px solid #b6d4fe',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      fontWeight: 'bold',
                      color: '#084298',
                      marginBottom: 18
                    }}
                    onClick={speakPrompt}
                    type="button"
                  >
                    🔊 Listen
                  </button>
                </div>
                <div style={{ maxWidth: 520, margin: '0 auto', marginBottom: 18 }}>
                  {current.listenOptions && current.listenOptions.map((opt, idx) => (
                    <button
                      key={idx}
                      style={{
                        display: 'block',
                        width: '100%',
                        padding: '14px 18px',
                        marginBottom: '12px',
                        fontSize: '17px',
                        backgroundColor: listenSelected === idx ? (opt.correct ? '#d1e7dd' : '#f8d7da') : '#efefef',
                        border: '1px solid #ccc',
                        borderRadius: '8px',
                        cursor: 'pointer',
                        textAlign: 'left',
                        color: '#333',
                        fontWeight: 'normal'
                      }}
                      onClick={() => handleListenSelect(idx)}
                      disabled={listenSelected !== null && opt.correct}
                    >
                      {opt.text}
                    </button>
                  ))}
                  {listenError && <Alert variant="danger" style={{ marginTop: 10, borderRadius: 8, fontSize: 15 }}>{listenError}</Alert>}
                </div>
              </>
            )}
            {/* Response step UI */}
            {!isEnd && !listenStep && (
              <>
                <div style={{
                  fontWeight: 'bold',
                  fontSize: 18,
                  marginBottom: 18,
                  minHeight: 24,
                  padding: '8px 0',
                  textAlign: 'center',
                  width: '100%'
                }}>
                  {transcript
                    ? `You said: ${transcript}`
                    : (showInstruction && !listening
                        ? 'Click and hold one of the below to attempt to respond.'
                        : '')}
                </div>
                <div style={{ marginTop: 8, marginBottom: 18, width: '100%' }}>
                  {[current.responseOne, current.responseTwo, current.responseThree].filter(Boolean).map((resp, idx) => (
                    <div key={idx} style={{
                      background: '#f8f9fa',
                      border: '1px solid #ddd',
                      borderRadius: 8,
                      padding: '14px 18px',
                      marginBottom: 12,
                      fontSize: 17,
                      boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
                    }}>
                      {resp[1]}
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 14, marginBottom: 18, width: '100%' }}>
                  <button
                    style={{
                      flex: 1,
                      padding: '14px 0',
                      fontSize: '17px',
                      backgroundColor: listening ? '#f8d7da' : '#efefef',
                      border: '1px solid #ccc',
                      borderRadius: '8px',
                      cursor: outOfAttempts ? 'not-allowed' : 'pointer',
                      textAlign: 'center',
                      fontWeight: 'bold',
                      color: listening ? '#842029' : '#333',
                      transition: 'background 0.2s, color 0.2s'
                    }}
                    onMouseDown={handleMouseDown}
                    onMouseUp={handleMouseUp}
                    onMouseLeave={handleMouseLeave}
                    disabled={outOfAttempts}
                  >
                    {listening ? 'Listening... Release to stop' : 'Hold to Speak'}
                  </button>
                  <button
                    style={{
                      flex: 1,
                      padding: '14px 0',
                      fontSize: '17px',
                      backgroundColor: '#e7f1ff',
                      border: '1px solid #b6d4fe',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      textAlign: 'center',
                      fontWeight: 'bold',
                      color: '#084298',
                      transition: 'background 0.2s, color 0.2s'
                    }}
                    onClick={speakPrompt}
                    type="button"
                  >
                    🔊 Listen
                  </button>
                </div>
                {/* ProgressBar removed */}
                <div style={{ marginBottom: 10, textAlign: 'center', fontSize: 16, width: '100%' }}>
                  Attempts left: <b>{attemptsLeft}</b>
                </div>
                {/* Alerts below buttons */}
                <div style={{ maxWidth: 520, margin: '0 auto', marginTop: 8 }}>
                  {errorMsg && !outOfAttempts && <Alert variant="danger" style={{ marginBottom: 10, borderRadius: 8, fontSize: 15 }}>{errorMsg}</Alert>}
                  {outOfAttempts && (
                    <Alert variant="warning" style={{ borderRadius: 8, fontSize: 15, textAlign: 'center' }}>
                      Out of attempts! Please try again.<br />
                      <button
                        style={{
                          marginTop: 12,
                          padding: '10px 24px',
                          fontSize: 16,
                          background: '#e7f1ff',
                          border: '1px solid #b6d4fe',
                          borderRadius: 8,
                          cursor: 'pointer',
                          fontWeight: 'bold',
                          color: '#084298'
                        }}
                        onClick={handleResetCurrentQuestion}
                      >
                        Reset
                      </button>
                    </Alert>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </div>
      {/* Conversation transcript sidebar */}
      {/* Removed conversation transcript sidebar */}
    </div>
  );
};

export default StoryPlayer;
