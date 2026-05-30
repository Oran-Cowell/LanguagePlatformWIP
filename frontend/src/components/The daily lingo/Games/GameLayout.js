import React from 'react';
import { Card } from 'react-bootstrap';
import './GameLayout.css';

const GameLayout = ({ puzzle, sidebar }) => (
  <Card className="game-layout-card">
    <Card.Body className="game-layout-body">
      <div className="game-layout-puzzle">
        {puzzle}
      </div>
      <div className="game-layout-sidebar">
        {sidebar}
      </div>
    </Card.Body>
  </Card>
);

export default GameLayout;
