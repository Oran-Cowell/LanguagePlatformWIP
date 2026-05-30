import React, { useState } from 'react';
import axios from "axios";

const News = () => {
  const [message, setMessage] = useState('');  // Store the message typed by the user
  const [response, setResponse] = useState(null);  // Store the response from the backend
  const [error, setError] = useState('');  // Store any error message

  const send = async () => {
    try {
      // Reset the error message before making a new request
      setError('');
      
      // Send the typed message to the backend
      const res = await axios.post('http://localhost:3002/test', {
        message: message,  // Send 'message' from frontend to backend
        language: 'es',     // Add the language parameter if required
      });

      // Log the response to check if it's correctly structured
      console.log('Response from backend:', res.data);

      // Check if the necessary fields exist in the response
      if (res.data && res.data.originalMessage) {
        setResponse(res.data);  // Set the response state if data is returned
      } else {
        setError('No valid response received.');
      }
    } catch (error) {
      console.error('Error making request:', error);
      setError('An error occurred while fetching the translation.');  // Handle error and set a message
    }
  };

  return (
    <>
      <input 
        type="text" 
        value={message} 
        onChange={(e) => setMessage(e.target.value)} 
        placeholder="Type a message..." 
      />
      <button onClick={send}>Send</button>

      {error && <p style={{ color: 'red' }}>{error}</p>}

      {response && (
        <>
          <p><strong>Original:</strong> {response.originalMessage || 'N/A'}</p>
          <p><strong>AI Response:</strong> {response.aiResponse || 'N/A'}</p>
          <p><strong>Translated:</strong> {response.translatedResponse || 'Translation not available'}</p>

          <div>
            <strong>Phrase Breakdown:</strong>
            <ul>
              {Object.keys(response.phraseBreakdown).map((key) => (
                <li key={key}>{response.phraseBreakdown[key]}</li>
              ))}
            </ul>
          </div>
        </>
      )}
    </>
  );
};

export default News;
