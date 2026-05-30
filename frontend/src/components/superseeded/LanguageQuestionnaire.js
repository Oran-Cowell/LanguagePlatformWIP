import React, { useState } from "react";
import { useNavigate } from "react-router-dom";

const Questionnaire = () => {
  const [formData, setFormData] = useState({
    learningLanguage: "",
    learningReason: "",
    experienceLevel: "",
    favoriteResource: "",
    satisfaction: "",
  });
  const [index, setIndex] = useState(0);
  const navigate = useNavigate();

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData({
      ...formData,
      [name]: value,
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    // Save to local storage
    localStorage.setItem("languageQuestionnaire", JSON.stringify(formData));
    
    // Navigate to the Dashboard
    navigate("/dashboard");
  };

  const handleNext = () => setIndex(index + 1);
  const handlePrevious = () => setIndex(index - 1);

  return (
    <div style={{ margin: "2rem auto", maxWidth: "600px", textAlign: "center" }}>
      <h2>Language Learning Questionnaire</h2>
      <form onSubmit={handleSubmit}>
        {index === 0 && (
          <div>
            <label>What language are you learning?</label>
            <input
              type="text"
              name="learningLanguage"
              value={formData.learningLanguage}
              onChange={handleChange}
              required
            />
          </div>
        )}
        {index === 1 && (
          <div>
            <label>Why are you learning this language?</label>
            <input
              type="text"
              name="learningReason"
              value={formData.learningReason}
              onChange={handleChange}
              required
            />
          </div>
        )}
        {index === 2 && (
          <div>
            <label>What is your experience level?</label>
            <select
              name="experienceLevel"
              value={formData.experienceLevel}
              onChange={handleChange}
              required
            >
              <option value="">Select level</option>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </div>
        )}
        {index === 3 && (
          <div>
            <label>What is your favorite resource for learning?</label>
            <input
              type="text"
              name="favoriteResource"
              value={formData.favoriteResource}
              onChange={handleChange}
              required
            />
          </div>
        )}
        {index === 4 && (
          <div>
            <label>How satisfied are you with your progress?</label>
            <select
              name="satisfaction"
              value={formData.satisfaction}
              onChange={handleChange}
              required
            >
              <option value="">Select level</option>
              <option value="1">1 - Very Dissatisfied</option>
              <option value="2">2 - Dissatisfied</option>
              <option value="3">3 - Neutral</option>
              <option value="4">4 - Satisfied</option>
              <option value="5">5 - Very Satisfied</option>
            </select>
          </div>
        )}
        
        <div style={{ marginTop: "20px" }}>
          {index > 0 && <button type="button" onClick={handlePrevious}>Previous</button>}
          {index < 4 ? (
            <button type="button" onClick={handleNext}>Next</button>
          ) : (
            <button type="submit">Submit</button>
          )}
        </div>
      </form>
    </div>
  );
};

export default Questionnaire;

