// ==========================================================================
// JEV · CHECKERS — Pure Architectural Monochrome Checkers Engine & UI
// Precision Vector Checkers · Multi-Hop Animations · Drag & Drop · AI
// ==========================================================================

import { CheckersGame } from './checkers.js';

// DOM Elements
const boardEl = document.getElementById('checkers-board');
const statusBadge = document.getElementById('status-badge');
const btnNew = document.getElementById('btn-new');

const capturedTopPiecesEl = document.getElementById('captured-top-pieces');
const capturedBottomPiecesEl = document.getElementById('captured-bottom-pieces');
const advTopEl = document.getElementById('adv-top');
const advBottomEl = document.getElementById('adv-bottom');

const valEval = document.getElementById('val-eval');
const valConf = document.getElementById('val-conf');
const valTheme = document.getElementById('val-theme');
const valThought = document.getElementById('val-thought');

const dragGhost = document.getElementById('drag-ghost');
const dragGhostImg = document.getElementById('drag-ghost-img');

const startModal = document.getElementById('start-modal');
const btnChooseWhite = document.getElementById('btn-choose-white');
const btnChooseBlack = document.getElementById('btn-choose-black');

const gameoverModal = document.getElementById('gameover-modal');
const gameoverTitle = document.getElementById('gameover-title');
const gameoverSubtitle = document.getElementById('gameover-subtitle');
const btnPlayAgain = document.getElementById('btn-play-again');

// Game State
let game = new CheckersGame();
let playerColor = 'w'; // 'w' = White, 'b' = Black
let selectedSquare = null;
let legalMovesForSelected = [];
let lastMove = null; // { fromSq, toSq }
let moveHistory = [];
let isWaitingForJev = false;
let isAnimating = false;

// Drag & Drop State
let isDragging = false;
let dragStartSquare = null;
let dragStartPosition = { x: 0, y: 0 };
let hasMovedPointer = false;

const STARTING_COUNT = 12;

// ==========================================================================
// Procedural Web Audio Sound Engine (Zero external dependencies)
// ==========================================================================
let audioCtx = null;

function getAudioContext() {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

function playSound(type) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (type === 'move') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(100, now + 0.04);
      gain.gain.setValueAtTime(0.3, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.045);
    } else if (type === 'capture') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(120, now + 0.07);
      gain.gain.setValueAtTime(0.45, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.075);
    } else if (type === 'king') {
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.05);
        gain.gain.setValueAtTime(0.2, now + i * 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.05 + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.05);
        osc.stop(now + i * 0.05 + 0.23);
      });
    } else if (type === 'gameover') {
      [440, 554.37, 659.25].forEach(freq => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.25, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.65);
      });
    }
  } catch (e) {
    // Audio context error ignore
  }
}

// ==========================================================================
// Board Geometry & Orientation
// ==========================================================================

function getFiles() {
  return playerColor === 'w'
    ? ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
    : ['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a'];
}

function getRanks() {
  return playerColor === 'w'
    ? ['8', '7', '6', '5', '4', '3', '2', '1']
    : ['1', '2', '3', '4', '5', '6', '7', '8'];
}

function getSquareFromPoint(clientX, clientY) {
  const rect = boardEl.getBoundingClientRect();
  if (
    clientX < rect.left ||
    clientX > rect.right ||
    clientY < rect.top ||
    clientY > rect.bottom
  ) {
    return null;
  }
  const files = getFiles();
  const ranks = getRanks();
  const fileIdx = Math.floor(((clientX - rect.left) / rect.width) * 8);
  const rankIdx = Math.floor(((clientY - rect.top) / rect.height) * 8);
  if (fileIdx >= 0 && fileIdx < 8 && rankIdx >= 0 && rankIdx < 8) {
    return files[fileIdx] + ranks[rankIdx];
  }
  return null;
}

// ==========================================================================
// Board Rendering
// ==========================================================================

function renderBoard() {
  boardEl.innerHTML = '';

  const files = getFiles();
  const ranks = getRanks();
  const allLegalMoves = game.getLegalMoves();
  const hasMandatoryJumps = allLegalMoves.length > 0 && allLegalMoves[0].captures.length > 0;

  // Find squares with mandatory jumps
  const mandatoryJumpSquares = new Set();
  if (hasMandatoryJumps && game.turn === playerColor) {
    allLegalMoves.forEach(m => mandatoryJumpSquares.add(m.fromSq));
  }

  // Legal destinations set for selected piece
  const legalTargets = new Map();
  legalMovesForSelected.forEach(m => {
    legalTargets.set(m.toSq, m);
  });

  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const file = files[f];
      const rank = ranks[r];
      const square = file + rank;

      const { r: gridR, c: gridC } = CheckersGame.fromSquare(square);
      const isPlayableDark = (gridR + gridC) % 2 === 1;

      const sqEl = document.createElement('div');
      sqEl.className = `square ${isPlayableDark ? 'dark' : 'light'}`;
      sqEl.dataset.square = square;

      // Coordinate indicators
      if (f === 0) {
        const rankLabel = document.createElement('span');
        rankLabel.className = 'coord-rank';
        rankLabel.textContent = rank;
        sqEl.appendChild(rankLabel);
      }
      if (r === 7) {
        const fileLabel = document.createElement('span');
        fileLabel.className = 'coord-file';
        fileLabel.textContent = file;
        sqEl.appendChild(fileLabel);
      }

      // Highlights
      if (selectedSquare === square) {
        sqEl.classList.add('selected');
      }
      if (lastMove && (lastMove.fromSq === square || lastMove.toSq === square)) {
        sqEl.classList.add('last-move');
      }
      if (mandatoryJumpSquares.has(square)) {
        sqEl.classList.add('has-mandatory-jump');
      }

      // Legal move target dots / capture rings
      if (legalTargets.has(square)) {
        const targetMove = legalTargets.get(square);
        if (targetMove.captures && targetMove.captures.length > 0) {
          sqEl.classList.add('legal-capture');
        } else {
          sqEl.classList.add('legal-target');
        }
      }

      // Piece rendering
      const piece = game.getPiece(gridR, gridC);
      if (piece) {
        const img = document.createElement('img');
        img.className = `piece ${piece.toLowerCase() === 'w' ? 'white' : 'black'}`;
        img.src = `pieces/${piece}.svg`;
        img.alt = piece;
        img.draggable = false;
        sqEl.appendChild(img);

        // Make player's pieces draggable if it's their turn
        if (
          piece.toLowerCase() === playerColor &&
          game.turn === playerColor &&
          !isWaitingForJev &&
          !isAnimating &&
          !game.isGameOver()
        ) {
          // If mandatory jumps exist, only pieces with jumps can be dragged
          if (!hasMandatoryJumps || mandatoryJumpSquares.has(square)) {
            sqEl.classList.add('draggable-piece');
          }
        }
      }

      boardEl.appendChild(sqEl);
    }
  }

  updateCapturedAndMaterial();
  updateStatusDisplay();
}

// ==========================================================================
// FLIP Animated Piece Movement & Multi-Hop Chaining
// ==========================================================================

function animateHop(fromSq, toSq, onComplete) {
  const fromEl = boardEl.querySelector(`[data-square="${fromSq}"]`);
  const toEl = boardEl.querySelector(`[data-square="${toSq}"]`);

  if (!fromEl || !toEl) {
    onComplete();
    return;
  }

  const pieceImg = fromEl.querySelector('.piece');
  if (!pieceImg) {
    onComplete();
    return;
  }

  const fromRect = pieceImg.getBoundingClientRect();
  const toRect = toEl.getBoundingClientRect();

  const dx = fromRect.left - toRect.left;
  const dy = fromRect.top - toRect.top;

  // If already at destination, complete immediately
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) {
    onComplete();
    return;
  }

  // Set inverted position before appending
  pieceImg.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
  pieceImg.style.transition = 'none';
  toEl.appendChild(pieceImg);

  // Force synchronous reflow so browser commits initial transform in the new parent!
  void pieceImg.offsetHeight;

  let completed = false;
  let fallbackTimer = null;

  function cleanup() {
    if (completed) return;
    completed = true;
    if (fallbackTimer) clearTimeout(fallbackTimer);
    pieceImg.removeEventListener('transitionend', handleTransitionEnd);
    pieceImg.classList.remove('sliding');
    pieceImg.style.transition = '';
    pieceImg.style.transform = '';
    onComplete();
  }

  function handleTransitionEnd(e) {
    if (e.target === pieceImg && (e.propertyName === 'transform' || !e.propertyName)) {
      cleanup();
    }
  }

  pieceImg.addEventListener('transitionend', handleTransitionEnd);

  // Deterministic fallback timer: CSS animation is 180ms. Timeout at 220ms guarantees resolution.
  fallbackTimer = setTimeout(cleanup, 220);

  // Start transition on next animation frame
  requestAnimationFrame(() => {
    if (completed) return;
    pieceImg.classList.add('sliding');
    pieceImg.style.transition = '';
    pieceImg.style.transform = 'translate3d(0, 0, 0)';
  });
}

/**
 * Animate multi-jump path hop-by-hop
 */
function animateMultiHopMove(move, onComplete) {
  const path = move.path || [move.from, move.to];
  if (path.length <= 2) {
    animateHop(move.fromSq, move.toSq, onComplete);
    return;
  }

  let hopIdx = 0;
  function nextHop() {
    if (hopIdx >= path.length - 1) {
      onComplete();
      return;
    }
    const currentSq = CheckersGame.toSquare(path[hopIdx].r, path[hopIdx].c);
    const targetSq = CheckersGame.toSquare(path[hopIdx + 1].r, path[hopIdx + 1].c);
    hopIdx++;
    animateHop(currentSq, targetSq, nextHop);
  }
  nextHop();
}

// ==========================================================================
// Fluid Drag-and-Drop & Click-to-Move
// ==========================================================================

boardEl.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || isWaitingForJev || isAnimating || game.isGameOver()) return;

  const square = getSquareFromPoint(e.clientX, e.clientY);
  if (!square) return;

  const { r, c } = CheckersGame.fromSquare(square);
  const piece = game.getPiece(r, c);

  // If clicking on a legal destination for currently selected piece
  if (selectedSquare && legalMovesForSelected.some(m => m.toSq === square)) {
    executeSelectedMove(square);
    return;
  }

  // Check if clicked piece belongs to player
  if (piece && piece.toLowerCase() === playerColor && game.turn === playerColor) {
    const allLegalMoves = game.getLegalMoves();
    const hasMandatoryJumps = allLegalMoves.length > 0 && allLegalMoves[0].captures.length > 0;

    // Filter moves for this piece
    const movesForPiece = allLegalMoves.filter(m => m.fromSq === square);

    // If mandatory jumps exist and this piece has no jumps, ignore
    if (hasMandatoryJumps && movesForPiece.length === 0) {
      playSound('move');
      return;
    }

    isDragging = true;
    dragStartSquare = square;
    dragStartPosition = { x: e.clientX, y: e.clientY };
    hasMovedPointer = false;

    selectedSquare = square;
    legalMovesForSelected = movesForPiece;
    renderBoard();

    // Setup floating drag ghost
    const sqEl = boardEl.querySelector(`[data-square="${square}"]`);
    if (sqEl) {
      sqEl.classList.add('is-dragging');
      const sqRect = sqEl.getBoundingClientRect();
      dragGhost.style.width = `${sqRect.width * 0.8}px`;
      dragGhost.style.height = `${sqRect.height * 0.8}px`;
      dragGhostImg.src = `pieces/${piece}.svg`;
      dragGhost.style.transform = `translate3d(${e.clientX - sqRect.width * 0.4}px, ${e.clientY - sqRect.height * 0.4}px, 0)`;
      dragGhost.classList.remove('hidden');
    }
  } else {
    selectedSquare = null;
    legalMovesForSelected = [];
    renderBoard();
  }
});

window.addEventListener('pointermove', (e) => {
  if (!isDragging) return;

  const dx = e.clientX - dragStartPosition.x;
  const dy = e.clientY - dragStartPosition.y;
  if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
    hasMovedPointer = true;
  }

  const ghostW = parseFloat(dragGhost.style.width) || 50;
  const ghostH = parseFloat(dragGhost.style.height) || 50;
  dragGhost.style.transform = `translate3d(${e.clientX - ghostW / 2}px, ${e.clientY - ghostH / 2}px, 0)`;
});

window.addEventListener('pointerup', (e) => {
  if (!isDragging) return;

  isDragging = false;
  dragGhost.classList.add('hidden');

  const startSqEl = boardEl.querySelector(`[data-square="${dragStartSquare}"]`);
  if (startSqEl) {
    startSqEl.classList.remove('is-dragging');
  }

  const destSquare = getSquareFromPoint(e.clientX, e.clientY);

  if (hasMovedPointer && destSquare && destSquare !== dragStartSquare) {
    if (legalMovesForSelected.some(m => m.toSq === destSquare)) {
      executeSelectedMove(destSquare);
      return;
    }
  }

  // Clicked without dragging: keep selection active
  if (!hasMovedPointer) {
    return;
  }

  renderBoard();
});

function executeSelectedMove(destSquare) {
  const matchedMove = legalMovesForSelected.find(m => m.toSq === destSquare);
  if (!matchedMove) return;

  executeUserMove(matchedMove);
}

// ==========================================================================
// Execute User Move & Call JEV
// ==========================================================================

function executeUserMove(move) {
  // Fade out captured pieces
  if (move.captures && move.captures.length > 0) {
    move.captures.forEach(cap => {
      const capSq = CheckersGame.toSquare(cap.r, cap.c);
      const capEl = boardEl.querySelector(`[data-square="${capSq}"] .piece`);
      if (capEl) capEl.classList.add('captured-fade');
    });
    playSound('capture');
  } else {
    playSound('move');
  }

  if (move.isKinging) {
    playSound('king');
  }

  lastMove = { fromSq: move.fromSq, toSq: move.toSq };
  moveHistory.push(move.notation);
  selectedSquare = null;
  legalMovesForSelected = [];

  // Animate user's piece
  isAnimating = true;
  animateMultiHopMove(move, () => {
    isAnimating = false;
    game.makeMove(move);
    renderBoard();

    if (checkAndHandleGameOver()) {
      return;
    }

    triggerJevMove();
  });
}

async function triggerJevMove() {
  isWaitingForJev = true;
  updateStatusDisplay();

  try {
    const res = await fetch('/api/move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        board: game.board,
        turn: game.turn,
        history: moveHistory,
      }),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data = await res.json();

    if (data.isGameOver && !data.move) {
      isWaitingForJev = false;
      isAnimating = false;
      checkAndHandleGameOver();
      renderBoard();
      return;
    }

    const jevMove = data.move;

    if (jevMove.captures && jevMove.captures.length > 0) {
      jevMove.captures.forEach(cap => {
        const capSq = CheckersGame.toSquare(cap.r, cap.c);
        const capEl = boardEl.querySelector(`[data-square="${capSq}"] .piece`);
        if (capEl) capEl.classList.add('captured-fade');
      });
      playSound('capture');
    } else {
      playSound('move');
    }

    if (jevMove.isKinging) {
      playSound('king');
    }

    lastMove = { fromSq: jevMove.fromSq, toSq: jevMove.toSq };
    moveHistory.push(jevMove.notation);

    isAnimating = true;
    animateMultiHopMove(jevMove, () => {
      isAnimating = false;
      game.makeMove(jevMove);
      if (data.board) {
        game.board = data.board.map(row => [...row]);
      }
      if (data.turn) {
        game.turn = data.turn;
      }

      if (data.eval) {
        valEval.textContent = data.eval.score > 0 ? `+${data.eval.score}` : `${data.eval.score}`;
        valConf.textContent = `${Math.round((data.eval.confidence || 0) * 100)}%`;
        valTheme.textContent = (data.eval.theme || 'STRATEGY').replace('_', ' ').toUpperCase();
        valThought.textContent = data.eval.description || jevMove.notation;
      }

      isWaitingForJev = false;
      checkAndHandleGameOver();
      renderBoard();
    });
  } catch (err) {
    console.error('Error getting JEV move:', err);
    isWaitingForJev = false;
    isAnimating = false;
    valThought.textContent = 'Connection interrupted. Please try again.';
    updateStatusDisplay();
    renderBoard();
  }
}

// ==========================================================================
// Status & Material Calculation
// ==========================================================================

function updateCapturedAndMaterial() {
  const counts = game.getPieceCounts();
  const opponentColor = playerColor === 'w' ? 'b' : 'w';

  // Opponent pieces captured by player (rendered at top)
  capturedTopPiecesEl.innerHTML = '';
  const opponentLost = STARTING_COUNT - counts[opponentColor].total;
  for (let i = 0; i < opponentLost; i++) {
    const img = document.createElement('img');
    img.className = 'captured-icon';
    img.src = `pieces/${opponentColor}.svg`;
    capturedTopPiecesEl.appendChild(img);
  }

  // Player pieces captured by opponent (rendered at bottom)
  capturedBottomPiecesEl.innerHTML = '';
  const playerLost = STARTING_COUNT - counts[playerColor].total;
  for (let i = 0; i < playerLost; i++) {
    const img = document.createElement('img');
    img.className = 'captured-icon';
    img.src = `pieces/${playerColor}.svg`;
    capturedBottomPiecesEl.appendChild(img);
  }

  // Material differential
  const playerVal = counts[playerColor].men + counts[playerColor].kings * 1.8;
  const opponentVal = counts[opponentColor].men + counts[opponentColor].kings * 1.8;
  const diff = Math.round((playerVal - opponentVal) * 10) / 10;

  if (diff > 0) {
    advBottomEl.textContent = `+${diff}`;
    advTopEl.textContent = '';
  } else if (diff < 0) {
    advBottomEl.textContent = '';
    advTopEl.textContent = `+${Math.abs(diff)}`;
  } else {
    advBottomEl.textContent = '';
    advTopEl.textContent = '';
  }
}

function updateStatusDisplay() {
  statusBadge.className = 'status-badge';

  if (game.isGameOver()) {
    const winner = game.getWinner() === playerColor ? 'YOU WIN' : 'JEV WINS';
    statusBadge.textContent = `GAME OVER — ${winner}`;
    statusBadge.classList.add('alert');
    return;
  }

  if (isWaitingForJev) {
    statusBadge.textContent = 'JEV THINKING...';
    statusBadge.classList.add('thinking');
    return;
  }

  const allLegalMoves = game.getLegalMoves();
  const hasMandatoryJumps = allLegalMoves.length > 0 && allLegalMoves[0].captures.length > 0;

  if (hasMandatoryJumps && game.turn === playerColor) {
    statusBadge.textContent = 'MANDATORY JUMP';
    statusBadge.classList.add('alert');
    return;
  }

  const isPlayerTurn = game.turn === playerColor;
  statusBadge.textContent = isPlayerTurn ? 'YOUR TURN' : 'JEV TO MOVE';
}

function checkAndHandleGameOver() {
  if (!game.isGameOver()) return false;

  playSound('gameover');

  const winner = game.getWinner() === playerColor ? 'YOU' : 'JEV';
  gameoverTitle.textContent = `${winner} WON!`;
  gameoverSubtitle.textContent = `Game concluded in ${moveHistory.length} moves.`;

  gameoverModal.classList.remove('hidden');
  return true;
}

// ==========================================================================
// Start Modal Color Selection (White / Black) & New Game
// ==========================================================================

btnChooseWhite.addEventListener('click', () => {
  startModal.classList.add('hidden');
  startNewGame('w');
});

btnChooseBlack.addEventListener('click', () => {
  startModal.classList.add('hidden');
  startNewGame('b');
});

btnNew.addEventListener('click', () => {
  startModal.classList.remove('hidden');
});

btnPlayAgain.addEventListener('click', () => {
  gameoverModal.classList.add('hidden');
  startModal.classList.remove('hidden');
});

function startNewGame(chosenColor = 'w') {
  playerColor = chosenColor;
  game = new CheckersGame();
  selectedSquare = null;
  legalMovesForSelected = [];
  lastMove = null;
  moveHistory = [];
  isWaitingForJev = false;
  isAnimating = false;

  valEval.textContent = '0.00';
  valConf.textContent = '--';
  valTheme.textContent = '--';
  valThought.textContent = playerColor === 'w' ? "Waiting for White's opening move..." : 'JEV is opening the game...';

  gameoverModal.classList.add('hidden');
  renderBoard();

  // If player chose Black, Jev plays opening move as White
  if (playerColor === 'b') {
    triggerJevMove();
  }
}

// Initial Board Render (Start Modal shown by default on page load)
renderBoard();
