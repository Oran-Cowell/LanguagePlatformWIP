import React, { useState } from 'react';
import axios from 'axios';
import { Popover, OverlayTrigger, Button } from 'react-bootstrap';
import 'bootstrap/dist/css/bootstrap.min.css';

// Helper function to normalize diacritics and remove punctuation
const normalizeText = (text) => {
  const normalizedText = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return normalizedText.replace(/[.,!?;:"()]/g, ""); // Remove punctuation
};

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

      // Make a request to the WIP endpoint instead of individual and full
      const response = await axios.post('http://localhost:3002/test/wip', { message });
      
      // The response should contain 'translated' (full sentence) and 'words' (individual word translations)
      const { translated, words } = response.data;

      setFullTranslation(translated);  // Full sentence translation
      setTranslations(words);  // Word-by-word translations

    } catch (error) {
      console.error('Error making request:', error.message || error);
      setError('An error occurred while fetching the translation.');
    } finally {
      setIsLoading(false);
    }
  };

  const renderFullTranslationWithPopover = () => {
    if (!fullTranslation) return null;

    // Split the full sentence into words but keep punctuation
    const sentenceWords = fullTranslation.split(/(\s+)/).filter(word => word.trim().length > 0);

    return sentenceWords.map((word, index) => {
      const cleanWord = normalizeText(word); // Clean word for comparison

      // Find the matching translation for the current word (strip punctuation from word for comparison)
      const translation = translations.find(item => normalizeText(item.translated) === cleanWord); 

      const originalWord = translation ? translation.original : word; // Get the original English word

      return (
        <OverlayTrigger
          key={index}
          placement="top"
          overlay={
            <Popover id={`popover-${index}`}>
              <Popover.Body>{originalWord}</Popover.Body>
            </Popover>
          }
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
          <p>{renderFullTranslationWithPopover()}</p>
        </div>
      )}
      
    </div>
  );
};

export default News;
  