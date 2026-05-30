import React, { useState } from 'react';
import axios from 'axios';
import { Popover, OverlayTrigger, Button } from 'react-bootstrap';
import 'bootstrap/dist/css/bootstrap.min.css';

const News = () => {
  const [message, setMessage] = useState('');
  const [translations, setTranslations] = useState([]);
  const [fullTranslation, setFullTranslation] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const send = async () => {
    if (!message.trim()) {
      setError('Please enter a valid message.');
      return;
    }

    try {
      setIsLoading(true);
      setError('');
      setTranslations([]);
      setFullTranslation('');

      // First API call: Translate individual words and log them
      const wordResponse = await axios.post('http://localhost:3002/test/individual', { message });
      console.log('Individual word translations:', wordResponse.data.words);

      // Second API call: Translate full sentence and display the result
      const fullResponse = await axios.post('http://localhost:3002/test/full', { message });
      setFullTranslation(fullResponse.data.translated); // Display full translation

      setTranslations(wordResponse.data.words); // Set word-by-word translations
    } catch (error) {
      console.error('Error making request:', error);
      setError('An error occurred while fetching the translation.');
    } finally {
      setIsLoading(false);
    }
  };

  const renderFullTranslationWithPopover = () => {
    if (!fullTranslation) return null;

    const sentenceWords = fullTranslation.split(' '); // Split full translation into words

    return sentenceWords.map((word, index) => {
      // Find the matching translation for the current word
      const translation = translations.find(item => item.translated === word); // Match by translated word
      const originalWord = translation ? translation.original : word; // Get the original English word

      return (
        <OverlayTrigger
          key={index}
          placement="top"
          overlay={<Popover id={`popover-${index}`}><Popover.Body>{originalWord}</Popover.Body></Popover>}
        >
          <span style={{ marginRight: '5px', cursor: 'pointer' }}>
            {word}
          </span>
        </OverlayTrigger>
      );
    });
  };

  return (
    <div>
      <input 
        type="text" 
        value={message} 
        onChange={(e) => setMessage(e.target.value)} 
        placeholder="Type a message..." 
        className="form-control my-3"
      />
      <Button onClick={send} disabled={isLoading} variant="primary">
        {isLoading ? 'Translating...' : 'Translate'}
      </Button>

      {error && <p style={{ color: 'red' }}>{error}</p>}

      {fullTranslation && (
        <div className="mt-3">
          <strong>Translated (Full Sentence):</strong>
          <p>{renderFullTranslationWithPopover()}</p> {/* Render full translation with popover */}
        </div>
      )}
    </div>
  );
};

export default News;

