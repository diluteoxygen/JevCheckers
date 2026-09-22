# JEV · CHECKERS

Pure architectural monochrome Checkers (English Draughts) against [TypeSafe JEV System One](https://typesafe.ai).

Play standard Checkers against Jev. No input bars, no stock emojis — clean centered monochrome checkers board with crisp vector tokens, full draughts rules, mandatory captures, multi-hop jumps, procedural audio, and live Jev telemetry.

## Features

- **Standard Checkers Rules & Mandatory Captures**:
  - 8x8 checkers grid (32 playable dark squares).
  - Forward diagonal moves for men; multi-directional moves and jumps for crowned Kings.
  - **Mandatory Jump Enforcement**: If a jump is available, non-jump moves are disallowed.
  - **Multi-Jump Chaining**: Executes double, triple, and quadruple jumps sequentially with animated hops.
  - **Kinging**: Reaching the furthest opponent rank crowns the man to a King with vector crown insignia.
- **TypeSafe JEV System One Integration**:
  - Evaluates candidate legal moves with `choice` using contextual tactical descriptions (multi-jumps, kinging opportunities, center control, and blunder tags).
  - Generates continuous positional evaluation (`score`) from -2.00 (lost) to +2.00 (winning).
  - Identifies the primary strategic theme (`choice`: kinging race, center control, tactical jump, flank advance, piece trapping).
  - Returns confidence and move reasoning.
- **Architectural Monochrome Aesthetic**:
  - Stark white canvas (`#ffffff`), dark black accents (`#000000`), JetBrains Mono typography.
  - Clean vector circular tokens with concentric grooves and crown emblems.
  - Highlights: selected square, last move markers, legal destination dots, capture rings, and mandatory jump rotating indicator.
  - Captured piece strips with material differential count.
  - Live telemetry strip: EVAL, CONFIDENCE, THEME, and Jev's inner reasoning.
- **Start-Game Side Selection Modal**:
  - Popup modal on load or New Game prompting you to choose **WHITE** (move first) or **BLACK** (JEV moves first).
  - Prevents mid-game side switching.
- **Procedural Web Audio Engine**:
  - Synthesized piece movement ticks, solid capture impacts, kinging chimes, and game-over fanfares with zero external audio files.

## Setup & Local Development

```bash
# 1. Start local development server
node server.js
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Deploy

```bash
vercel
```

## License

MIT
