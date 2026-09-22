/**
 * Pure, Zero-Dependency Standard Checkers Engine
 * Supports American Checkers / English Draughts:
 * - 8x8 grid (dark squares: (r + c) % 2 === 1)
 * - Men move forward diagonally 1 square
 * - Kings move/jump in all 4 diagonal directions
 * - Mandatory capture rule
 * - Multi-jump capture chaining
 * - Kinging on reaching the furthest rank
 */

class CheckersGame {
  constructor(board = null, turn = 'w') {
    this.turn = turn; // 'w' (moves up, rows 5..7) or 'b' (moves down, rows 0..2)
    if (board) {
      this.board = board.map(row => [...row]);
    } else {
      this.reset();
    }
  }

  reset() {
    this.board = Array(8).fill(null).map(() => Array(8).fill(null));
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 8; c++) {
        if ((r + c) % 2 === 1) this.board[r][c] = 'b';
      }
    }
    for (let r = 5; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if ((r + c) % 2 === 1) this.board[r][c] = 'w';
      }
    }
    this.turn = 'w';
  }

  static toSquare(r, c) {
    const files = 'abcdefgh';
    return `${files[c]}${8 - r}`;
  }

  static fromSquare(sq) {
    const files = 'abcdefgh';
    const c = files.indexOf(sq[0].toLowerCase());
    const r = 8 - parseInt(sq[1], 10);
    return { r, c };
  }

  getPiece(r, c) {
    if (r < 0 || r >= 8 || c < 0 || c >= 8) return null;
    return this.board[r][c];
  }

  getDirections(piece) {
    if (piece === 'w') return [[-1, -1], [-1, 1]];
    if (piece === 'b') return [[1, -1], [1, 1]];
    return [[-1, -1], [-1, 1], [1, -1], [1, 1]]; // Kings (W, B)
  }

  getLegalMoves(turn = this.turn) {
    const jumps = [];
    const regularMoves = [];

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = this.board[r][c];
        if (!piece || piece.toLowerCase() !== turn) continue;

        // 1. Explore Jump Sequences
        const pieceJumps = this.findJumps(r, c, piece, this.board);
        jumps.push(...pieceJumps);

        // 2. Explore Regular Moves
        const dirs = this.getDirections(piece);
        for (const [dr, dc] of dirs) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && !this.board[nr][nc]) {
            const isKinging = (turn === 'w' && nr === 0 && piece === 'w') ||
                              (turn === 'b' && nr === 7 && piece === 'b');
            const fromSq = CheckersGame.toSquare(r, c);
            const toSq = CheckersGame.toSquare(nr, nc);
            regularMoves.push({
              from: { r, c },
              to: { r: nr, c: nc },
              fromSq,
              toSq,
              notation: `${fromSq}-${toSq}`,
              captures: [],
              path: [{ r, c }, { r: nr, c: nc }],
              isKinging,
              piece,
            });
          }
        }
      }
    }

    // Mandatory Jump Rule: If any jumps exist, ONLY jumps are legal!
    return jumps.length > 0 ? jumps : regularMoves;
  }

  findJumps(r, c, piece, board, currentPath = [{ r, c }], capturedSoFar = []) {
    const jumps = [];
    const dirs = this.getDirections(piece);
    const opponent = piece.toLowerCase() === 'w' ? 'b' : 'w';

    for (const [dr, dc] of dirs) {
      const midR = r + dr;
      const midC = c + dc;
      const endR = r + 2 * dr;
      const endC = c + 2 * dc;

      if (endR >= 0 && endR < 8 && endC >= 0 && endC < 8) {
        const midPiece = board[midR][midC];
        const endPiece = board[endR][endC];

        if (midPiece && midPiece.toLowerCase() === opponent && !endPiece) {
          // Do not jump over the same piece twice in one chain
          if (capturedSoFar.some(cap => cap.r === midR && cap.c === midC)) continue;

          const newCaptured = [...capturedSoFar, { r: midR, c: midC, piece: midPiece }];
          const newPath = [...currentPath, { r: endR, c: endC }];

          // Clone board to simulate intermediate jump state
          const nextBoard = board.map(row => [...row]);
          nextBoard[r][c] = null;
          nextBoard[midR][midC] = null;
          let nextPiece = piece;
          const isKinging = (piece === 'w' && endR === 0) || (piece === 'b' && endR === 7);
          if (isKinging) nextPiece = piece.toUpperCase();
          nextBoard[endR][endC] = nextPiece;

          // If crowned on this jump, king stops jumping on that turn (standard American rules)
          let furtherJumps = [];
          if (!isKinging || piece === piece.toUpperCase()) {
            furtherJumps = this.findJumps(endR, endC, nextPiece, nextBoard, newPath, newCaptured);
          }

          if (furtherJumps.length > 0) {
            jumps.push(...furtherJumps);
          } else {
            const fromSq = CheckersGame.toSquare(currentPath[0].r, currentPath[0].c);
            const toSq = CheckersGame.toSquare(endR, endC);
            const pathNotation = newPath.map(p => CheckersGame.toSquare(p.r, p.c)).join('x');
            jumps.push({
              from: currentPath[0],
              to: { r: endR, c: endC },
              fromSq,
              toSq,
              notation: pathNotation,
              captures: newCaptured,
              path: newPath,
              isKinging,
              piece,
            });
          }
        }
      }
    }
    return jumps;
  }

  makeMove(move) {
    const { from, to, captures, isKinging } = move;
    const piece = this.board[from.r][from.c];
    if (!piece) return false;

    // Remove from origin
    this.board[from.r][from.c] = null;

    // Remove any captured pieces
    if (captures && captures.length > 0) {
      captures.forEach(cap => {
        this.board[cap.r][cap.c] = null;
      });
    }

    // Place on destination (crown if kinging)
    let finalPiece = piece;
    if (isKinging || (piece === 'w' && to.r === 0) || (piece === 'b' && to.r === 7)) {
      finalPiece = piece.toUpperCase();
    }
    this.board[to.r][to.c] = finalPiece;

    // Toggle turn
    this.turn = this.turn === 'w' ? 'b' : 'w';
    return true;
  }

  isGameOver() {
    return this.getLegalMoves().length === 0;
  }

  getWinner() {
    if (!this.isGameOver()) return null;
    return this.turn === 'w' ? 'b' : 'w';
  }

  getPieceCounts() {
    let wMen = 0, wKings = 0, bMen = 0, bKings = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = this.board[r][c];
        if (p === 'w') wMen++;
        if (p === 'W') wKings++;
        if (p === 'b') bMen++;
        if (p === 'B') bKings++;
      }
    }
    return {
      w: { men: wMen, kings: wKings, total: wMen + wKings },
      b: { men: bMen, kings: bKings, total: bMen + bKings },
    };
  }

  serialize() {
    const rows = this.board.map(r => r.map(c => c || '.').join(''));
    return `${this.turn}:${rows.join('/')}`;
  }

  static deserialize(str) {
    const [turn, boardStr] = str.split(':');
    const board = boardStr.split('/').map(row => row.split('').map(c => c === '.' ? null : c));
    return new CheckersGame(board, turn);
  }

  ascii() {
    const files = '  a b c d e f g h';
    const lines = [files];
    for (let r = 0; r < 8; r++) {
      const row = [8 - r];
      for (let c = 0; c < 8; c++) {
        const p = this.board[r][c];
        row.push(p ? p : ((r + c) % 2 === 1 ? '.' : ' '));
      }
      lines.push(row.join(' '));
    }
    return lines.join('\n');
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CheckersGame };
}
export { CheckersGame };
