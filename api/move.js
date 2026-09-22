const https = require('https');
const { CheckersGame } = require('../lib/checkers');

const API_KEY = process.env.API_KEY;

const httpsAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 50,
  keepAliveMsecs: 60000,
});

const CENTER_SQUARES = new Set(['c5', 'd4', 'e5', 'f4', 'd6', 'e3']);

/**
 * Tactical pre-filter to detect if a move lands on a square where opponent can immediately jump it
 */
function evaluateCheckersTactics(m, currentGame) {
  const sim = new CheckersGame(currentGame.board, currentGame.turn);
  sim.makeMove(m);

  // Check if opponent has immediate jumps in response
  const opponentMoves = sim.getLegalMoves();
  const opponentJumps = opponentMoves.filter(op => op.captures && op.captures.length > 0);

  // Does opponent immediately capture the piece that just moved?
  const isMovedPieceCaptured = opponentJumps.some(op =>
    op.captures.some(cap => cap.r === m.to.r && cap.c === m.to.c)
  );

  let tag = '';
  if (m.captures && m.captures.length > 1) {
    tag = `[MULTI-JUMP: Captures ${m.captures.length} pieces]`;
  } else if (m.captures && m.captures.length === 1) {
    tag = '[MANDATORY JUMP: Captures 1 piece]';
  }

  if (m.isKinging) {
    tag += ' [CROWNS TO KING]';
  }

  if (isMovedPieceCaptured && (!m.captures || m.captures.length === 0)) {
    tag += ' [BLUNDER: Allows immediate capture]';
  }

  return {
    tag: tag.trim(),
    isBlunder: isMovedPieceCaptured && (!m.captures || m.captures.length === 0),
  };
}

function describeCheckersMove(m, tacticalInfo) {
  const parts = [];
  if (tacticalInfo.tag) parts.push(tacticalInfo.tag);

  if (m.captures && m.captures.length > 0) {
    parts.push(`${m.notation}: Jump captures ${m.captures.length} piece(s) landing on ${m.toSq}`);
  } else if (CENTER_SQUARES.has(m.toSq)) {
    parts.push(`${m.notation}: Advances piece to central square ${m.toSq}`);
  } else if (m.piece === 'W' || m.piece === 'B') {
    parts.push(`${m.notation}: Repositions King to ${m.toSq}`);
  } else {
    parts.push(`${m.notation}: Advances man forward to ${m.toSq}`);
  }

  return parts.join(' ');
}

function postToTypeSafe(payload) {
  return new Promise((resolve, reject) => {
    const dataString = JSON.stringify(payload);
    const options = {
      hostname: 'api.typesafe.ai',
      port: 443,
      path: '/v1/systemone',
      method: 'POST',
      agent: httpsAgent,
      headers: {
        'Authorization': `Bearer ${API_KEY}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(dataString),
      },
    };

    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', chunk => (body += chunk));
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try {
            resolve(JSON.parse(body));
          } catch (err) {
            reject(new Error(`Failed to parse JSON: ${body}`));
          }
        } else {
          reject(new Error(`TypeSafe API error (${res.statusCode}): ${body}`));
        }
      });
    });

    req.on('error', reject);
    req.write(dataString);
    req.end();
  });
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  const body = typeof req.body === 'string'
    ? JSON.parse(req.body || '{}')
    : (req.body || {});

  const board = body.board;
  const turn = body.turn || 'b';
  const history = Array.isArray(body.history) ? body.history : [];

  if (!board || !Array.isArray(board)) {
    res.status(400).json({ error: 'Board 2D array is required.' });
    return;
  }

  const game = new CheckersGame(board, turn);

  if (game.isGameOver()) {
    res.status(200).json({
      isGameOver: true,
      winner: game.getWinner(),
      board: game.board,
    });
    return;
  }

  const legalMoves = game.getLegalMoves();
  if (legalMoves.length === 0) {
    res.status(200).json({
      isGameOver: true,
      winner: game.getWinner(),
      board: game.board,
    });
    return;
  }

  // Edge case: Exactly 1 legal move (forced move or single mandatory jump) -> play instantly
  if (legalMoves.length === 1) {
    const forced = legalMoves[0];
    game.makeMove(forced);
    res.status(200).json({
      move: forced,
      board: game.board,
      turn: game.turn,
      eval: {
        score: '0.00',
        confidence: 1.0,
        theme: 'forced_move',
        description: `${forced.notation}: Only legal move available`,
      },
      isGameOver: game.isGameOver(),
      winner: game.getWinner(),
    });
    return;
  }

  // Pre-filter candidate moves
  const tacticalReports = new Map();
  const criteria = {};
  legalMoves.forEach(m => {
    const report = evaluateCheckersTactics(m, game);
    tacticalReports.set(m.notation, report);
    criteria[m.notation] = describeCheckersMove(m, report);
  });

  const turnColor = turn === 'w' ? 'White' : 'Black';
  const pieceCounts = game.getPieceCounts();
  const state = `Move ${history.length + 1}: ${turnColor} to move.\nWhite: ${pieceCounts.w.men} men, ${pieceCounts.w.kings} kings.\nBlack: ${pieceCounts.b.men} men, ${pieceCounts.b.kings} kings.\nBoard:\n${game.ascii()}`;

  try {
    const payload = {
      model: 'jev-latest',
      state,
      questions: {
        best_move: {
          type: 'choice',
          instructions: `You are playing checkers as ${turnColor}. Given the current board position and candidate moves, select the single best and most principled move for ${turnColor}. Avoid moves tagged with [BLUNDER]. Prioritize multi-jumps, kinging races, and central board control.`,
          criteria,
        },
        position_eval: {
          type: 'score',
          instructions: `How would you evaluate ${turnColor}'s overall position on the checkers board right now?`,
          criteria: [
            `Decisively lost for ${turnColor} (heavily down material or hopelessly blocked)`,
            `Disadvantageous for ${turnColor} (down material or passive)`,
            `Balanced / equal piece counts and mobility`,
            `Advantageous for ${turnColor} (material lead or king advantage)`,
            `Decisively winning for ${turnColor} (dominant material or unstoppable kinging)`,
          ],
        },
        strategic_theme: {
          type: 'choice',
          instructions: `What is the primary strategic or tactical theme guiding this move?`,
          criteria: {
            kinging_race: 'Advancing aggressively toward the opponent back rank to crown a King',
            center_control: 'Contesting or anchoring central squares (c5, d4, e5, f4)',
            tactical_jump: 'Executing mandatory captures or double/triple jumps',
            flank_advance: 'Advancing along the wings to bypass opponent defenses',
            piece_trapping: 'Constricting and blocking opponent pieces against edges',
          },
        },
      },
    };

    const data = await postToTypeSafe(payload);
    const answers = data.answers || {};

    const bestMoveAns = answers.best_move || {};
    const evalAns = answers.position_eval || {};
    const themeAns = answers.strategic_theme || {};

    let chosenNotation = bestMoveAns.choice;
    let chosenMove = legalMoves.find(m => m.notation === chosenNotation);

    // Blunder Guard: if JEV picked a blunder when non-blunder moves exist, pick best safe move
    const chosenReport = chosenMove ? tacticalReports.get(chosenMove.notation) : null;
    if (!chosenMove || (chosenReport && chosenReport.isBlunder)) {
      const safeMoves = legalMoves.filter(m => {
        const r = tacticalReports.get(m.notation);
        return !r || !r.isBlunder;
      });
      const pool = safeMoves.length > 0 ? safeMoves : legalMoves;
      const probs = bestMoveAns.probabilities || {};
      let maxP = -1;
      let maxMove = pool[0];
      pool.forEach(m => {
        const p = probs[m.notation] || 0;
        if (p > maxP) {
          maxP = p;
          maxMove = m;
        }
      });
      chosenMove = maxMove;
      chosenNotation = chosenMove.notation;
    }

    game.makeMove(chosenMove);

    const rawScore = typeof evalAns.score === 'number' ? evalAns.score : 2.0;
    const normalizedEval = (rawScore - 2.0).toFixed(2);

    res.status(200).json({
      move: chosenMove,
      board: game.board,
      turn: game.turn,
      eval: {
        score: normalizedEval,
        rawScore,
        confidence: bestMoveAns.confidence || 0,
        probabilities: bestMoveAns.probabilities || {},
        theme: themeAns.choice || 'center_control',
        description: criteria[chosenMove.notation] || chosenMove.notation,
      },
      isGameOver: game.isGameOver(),
      winner: game.getWinner(),
    });
  } catch (err) {
    console.error('Error in /api/move:', err);

    // Fallback: pick jump first, or central move
    const jumps = legalMoves.filter(m => m.captures && m.captures.length > 0);
    const fallback = jumps.length > 0 ? jumps[0] : legalMoves[0];

    game.makeMove(fallback);

    res.status(200).json({
      move: fallback,
      board: game.board,
      turn: game.turn,
      eval: {
        score: '0.00',
        confidence: 0.5,
        theme: 'center_control',
        description: describeCheckersMove(fallback, tacticalReports.get(fallback.notation) || { tag: '' }),
        note: 'Fallback move applied due to temporary API timeout',
      },
      isGameOver: game.isGameOver(),
      winner: game.getWinner(),
    });
  }
};
