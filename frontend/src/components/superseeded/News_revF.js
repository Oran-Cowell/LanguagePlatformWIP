import React, { useState } from 'react';
import axios from 'axios';
import { Popover, OverlayTrigger, Button } from 'react-bootstrap';
import 'bootstrap/dist/css/bootstrap.min.css';

// Helper function to normalize diacritics but not remove punctuation
const normalizeText = (text) => {
  const normalizedText = text.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); // Normalize diacritics
  return normalizedText; // Leave punctuation as is
};

const News = () => {
  const [message, setMessage] = useState('');
  const [translations, setTranslations] = useState([]);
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
      setTranslations([]);  // Reset translations

      // Make a request to the WIP endpoint
      const response = await axios.post('http://localhost:3002/test/wip', { message });

      console.log("Backend response:", response.data); // Log the response from the backend

      // The response should contain 'translatedParts' (translated sentence parts)
      const { translatedParts } = response.data;

      // If no parts were returned, show an error
      if (!translatedParts || translatedParts.length === 0) {
        setError('No translation parts received.');
        return;
      }

      setTranslations(translatedParts);  // Set the parts translations
    } catch (error) {
      console.error('Error making request:', error.message || error);
      setError('An error occurred while fetching the translation.');
    } finally {
      setIsLoading(false);
    }
  };

  const renderFullTranslationWithPopover = () => {
    if (!translations || translations.length === 0) return <p>No translation parts to display.</p>; // Show a message if no translation parts
  
    return translations.map((part, index) => {
      return (
        <OverlayTrigger
          key={index}
          placement="top"
          overlay={
            <Popover id={`popover-${index}`}>
              <Popover.Body>{part.original}</Popover.Body> {/* Show the original English part */}
            </Popover>
          }
        >
          <span
            style={{
              marginRight: '5px',
              cursor: 'pointer',
              backgroundColor: 'transparent',  // Default background
              transition: 'background-color 0.3s', // Smooth transition effect
            }}
            onMouseEnter={(e) => e.target.style.backgroundColor = 'yellow'} // On hover, change background color to yellow
            onMouseLeave={(e) => e.target.style.backgroundColor = 'transparent'} // On mouse leave, reset the background color
          >
            {part.translated} {/* Show the translated Spanish part */}
          </span>
        </OverlayTrigger>
      );
    });
  };
  

  return (
    <div>
      <h1>Translation Tool</h1>

      <textarea
        rows="4"
        cols="50"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        placeholder="Enter text to translate..."
      />

      <Button onClick={send} disabled={isLoading}>
        {isLoading ? 'Translating...' : 'Translate'}
      </Button>

      {error && <p className="text-danger">{error}</p>}

      {translations.length > 0 && (
        <div>
          <h4>Hover to see original English parts:</h4>
          <div>{renderFullTranslationWithPopover()}</div> {/* Render translated parts with popovers */}
        </div>
      )}
    </div>
  );
};

export default News;
