import React, { useState } from 'react';
import { Tab, Tabs, Button } from 'react-bootstrap';
import 'bootstrap/dist/css/bootstrap.min.css';

// Helper function to extract unique words from a block of text
const extractWords = (text) => {
  if (typeof text !== 'string') return []; // Return an empty array if text is not a string
  const words = text.match(/\b\w+\b/g); // Match word characters
  return Array.from(new Set(words)).filter(word => word.length >= 3); // Filter short words
};

const Games = ({ text = 'this is a test' }) => { // Provide a default value for the text prop
  const initialWords = extractWords(text);

  // State for managing unused and used words
  const [unusedWords, setUnusedWords] = useState([...initialWords]);
  const [usedWords, setUsedWords] = useState([]);

  // Wordle-specific state
  const [wordleGuess, setWordleGuess] = useState('');
  const [wordleGuesses, setWordleGuesses] = useState([]);
  const [wordleMessage, setWordleMessage] = useState('');
  const wordleWord = unusedWords.find(word => word.length <= 5) || '';
  const maxWordleGuesses = 6;

  const resetGame = (gameName) => {
    const newWords = unusedWords.filter(word => !usedWords.includes(word)).slice(0, 5);
    if (newWords.length < 5) {
      alert(`Not enough new words for ${gameName}. Resetting with initial words.`);
      setUnusedWords([...initialWords]);
      setUsedWords([]);
    } else {
      setUsedWords([...usedWords, ...newWords]);
      setUnusedWords(unusedWords.filter(word => !newWords.includes(word)));
    }

    if (gameName === 'Wordle') {
      setWordleGuess('');
      setWordleGuesses([]);
      setWordleMessage('');
    }
  };

  // Word Search Game logic
  const renderWordSearch = () => {
    const gridSize = 10;
    const createGrid = () => {
      let grid = Array.from({ length: gridSize }, () => Array(gridSize).fill('.'));
      const wordsToPlace = unusedWords.slice(0, 5);

      wordsToPlace.forEach((word, index) => {
        let row = index; // Simple horizontal placement
        let startCol = Math.floor(Math.random() * (gridSize - word.length));
        for (let i = 0; i < word.length; i++) {
          grid[row][startCol + i] = word[i];
        }
      });

      return grid;
    };

    const grid = createGrid();

    return (
      <div>
        <h2>Word Search</h2>
        <Button onClick={() => resetGame('Word Search')}>Reset Word Search</Button>
        <p>Words hidden in the grid: {unusedWords.slice(0, 5).join(', ')}</p>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${gridSize}, 20px)` }}>
          {grid.flat().map((cell, i) => (
            <span key={i} style={{ border: '1px solid black', padding: '5px', textAlign: 'center' }}>
              {cell}
            </span>
          ))}
        </div>
      </div>
    );
  };

  // Render the games in tabs
  return (
    <Tabs defaultActiveKey="wordSearch" id="games-tabs">
      <Tab eventKey="wordSearch" title="Word Search">
        {renderWordSearch()}
      </Tab>
      {/* Additional tabs for Wordle and other games can go here */}
    </Tabs>
  );
};

export default Games;
