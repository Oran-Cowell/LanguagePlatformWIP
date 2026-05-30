import React, { useState } from 'react';
import axios from 'axios';
import { Popover, OverlayTrigger, Button } from 'react-bootstrap';
import 'bootstrap/dist/css/bootstrap.min.css';

// Helper function to normalize diacritics but not remove punctuation
const normalizeText = (text) => {
  const normalizedText = text.normalize("NFD").replace(/[̀-\u036f]/g, ""); // Normalize diacritics
  return normalizedText; // Leave punctuation as is
};

const News = () => {
  const [message, setMessage] = useState('');
  const [chunkTranslations, setChunkTranslations] = useState([]);
  const [singleWordTranslations, setSingleWordTranslations] = useState([]);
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
      setChunkTranslations([]);  // Reset translations
      setSingleWordTranslations([]);  // Reset translations

      // Make a request to the WIP endpoint
      const response = await axios.post('http://localhost:3002/test/wip', { message });

      console.log("Backend response:", response.data); // Log the response from the backend

      const { chunkTranslations, wordTranslations } = response.data;

      // If no parts were returned, show an error
      if (!chunkTranslations || chunkTranslations.length === 0) {
        setError('No translation parts received.');
        return;
      }

      setChunkTranslations(chunkTranslations);  // Set the parts translations
      setSingleWordTranslations(wordTranslations || []);  // Set the parts translations

    } catch (error) {
      console.error('Error making request:', error.message || error);
      setError('An error occurred while fetching the translation.');
    } finally {
      setIsLoading(false);
    }
  };

  const test = (word) => {
    // Log the original word to debug
    console.log('Testing word:', word);
  
    // Normalize the word by stripping punctuation and converting to lowercase
    const normalizedWord = word.replace(/[^\w\s]/g, '').toLowerCase();
  
    // Check if the word matches any in the translations
    const foundTranslation = singleWordTranslations.find((singleWord) => {

      // Normalize the original word and translation word for case-insensitive comparison
      const normalizedOriginal = singleWord.original.replace(/[^\w\s]/g, '').toLowerCase();
      const normalizedTranslated = singleWord.translated.replace(/[^\w\s]/g, '').toLowerCase();
    
      return normalizedTranslated === normalizedWord;
    });

    console.log(foundTranslation)
  
    return foundTranslation ? foundTranslation.translated : 'No translation available';
  };
  
  

  const renderFullTranslationWithPopover = () => {
    if (!chunkTranslations || chunkTranslations.length === 0) return <p>No translation parts to display.</p>; // Show a message if no translation parts

    return chunkTranslations.map((part, index) => {
      if (typeof part.translated !== 'string') {
        console.error('Invalid part.translated:', part.translated);
        return null; // Skip invalid parts
      }

      const words = part.translated.split(' ');

      return (
        <OverlayTrigger
          key={index}
          placement="top"
          overlay={
            <Popover id={`popover-${index}`} style={{ zIndex: 1050 + index }}>
              <Popover.Body>
                <div>
                  <strong>Full Translation:</strong>
                  <p>{part.original}</p> {/* Display the chunk translation */}
                </div>
                <div>
                  <strong>Word Translations:</strong>
                  <ul>
                    {words.map((word, wordIndex) => {
                      const wordTranslation = test(word);
                      return (
                        <li key={wordIndex}>
                          <strong>{word}:</strong> {wordTranslation}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </Popover.Body>
            </Popover>
          }
        >
          <span
            style={{
              marginRight: '5px',
              cursor: 'pointer',
              backgroundColor: 'transparent',
              transition: 'background-color 0.3s',
            }}
            onMouseEnter={(e) => e.target.style.backgroundColor = 'yellow'}
            onMouseLeave={(e) => e.target.style.backgroundColor = 'transparent'}
          >
            {part.translated}
          </span>
        </OverlayTrigger>
      );
    });
  };

  return (
    <div>
      <h3>Translate Your Text</h3>
      <textarea
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        placeholder="Enter text to translate"
      />
      <Button onClick={send} disabled={isLoading}>
        {isLoading ? 'Translating...' : 'Translate'}
      </Button>
      {error && <p style={{ color: 'red' }}>{error}</p>}
      <div style={{ marginTop: '20px' }}>
        <br/>
        <br/>
        <br/>
        <br/>
        {renderFullTranslationWithPopover()}
      </div>
    </div>
  );
};

export default News;
