import React, { useState } from 'react';

const StoryNavigator = ({ story }) => {
  const [currentStageId, setCurrentStageId] = useState(1);
  const [selectedLevel, setSelectedLevel] = useState('A'); // Default to Beginner

  const currentConversation = story.levels[selectedLevel]?.conversation;
  const currentStage = currentConversation?.find((stage) => stage.id === currentStageId);

  if (!currentStage) {
    return <p>End of the story. Thank you for playing!</p>;
  }

  const handleOptionSelect = (nextId) => {
    if (nextId) {
      setCurrentStageId(nextId);
    } else {
      alert('The story is complete!');
      setCurrentStageId(null); // End of the story
    }
  };

  return (
    <div className="story-navigator">
      <h2>{story.levels[selectedLevel]?.levelName || 'Story'}</h2>
      <p>
        <strong>Stage Directions:</strong> {currentStage.stageDirections}
      </p>
      <p>
        <strong>Character:</strong> {currentStage.text}
      </p>
      <div className="options">
        {currentStage.options.map((option, index) => (
          <button
            key={index}
            className="btn btn-primary m-2"
            onClick={() => handleOptionSelect(option.nextId)}
          >
            {option.text}
          </button>
        ))}
      </div>
      <div className="mt-3">
        <label htmlFor="level-select" className="form-label">
          Choose Difficulty:
        </label>
        <select
          id="level-select"
          className="form-select"
          value={selectedLevel}
          onChange={(e) => setSelectedLevel(e.target.value)}
        >
          {Object.keys(story.levels).map((level) => (
            <option key={level} value={level}>
              {story.levels[level].levelName}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};

export default StoryNavigator;
