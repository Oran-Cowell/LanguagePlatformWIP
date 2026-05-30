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
        message: message   // Send 'message' from frontend to backend
      });

      console.log('Response from backend:', res.data); // Log the response from the backend
      setResponse(res.data);  // Set the response data received from the backend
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
          <p><strong>Original:</strong> {response.original || 'N/A'}</p>
          {/* Check if 'translated' exists and is not undefined */}
          <p><strong>Translated:</strong> {response.translated ? response.translated : 'Translation not available'}</p>
        </>
      )}
    </>
  );
};

export default News;
