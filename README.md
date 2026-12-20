# CodeAlpha Calculator

A clean, responsive, and modern web calculator built with **HTML5**, **CSS3**, and **Vanilla JavaScript** as part of the **CodeAlpha Web Development Internship**.

## Project Links

- **Project Demo**: https://codealphacalculator-nine.vercel.app
- **GitHub URL**: https://github.com/chandups610-cmd/CodeAlpha_Calculator.git

## Features

- **Core Arithmetic Operations**: Addition (`+`), subtraction (`−`), multiplication (`×`), and division (`÷`).
- **Two-Line Display**: Shows both the previous expression and the current input/result.
- **Utility Controls**: Clear (`C`), delete last digit (`⌫`), percentage (`%`), and decimal point (`.`).
- **Chained Calculations**: Continue calculating seamlessly across multiple operators without pressing `=` after every step.
- **Calculation History**: Stores up to 50 recent calculations in `localStorage` inside a slide-over drawer with click-to-reuse and Clear History controls.
- **Full Keyboard Support**: Perform every operation directly from your keyboard with visual key press feedback.
- **Accessibility**: Screen-reader live display and status announcements, skip link, drawer focus trap, visible focus rings, 44px touch targets, `touch-action: manipulation`, WCAG AA contrast, and `forced-colors` / `prefers-reduced-motion` support.
- **Edge-Case Handling**:
  - Friendly error message when dividing by zero (`Cannot divide by 0`).
  - Prevents multiple decimal points in a single number.
  - Normalizes leading zeros cleanly.
  - Rounds floating-point calculations sensibly (e.g. `0.1 + 0.2 = 0.3`).
- **Responsive & Theme-Friendly UI**: CSS Grid keypad with hover/active states and automatic light/dark color palettes via CSS variables.

## Technologies Used

- **HTML5** — Semantic markup with `data-*` attributes and ARIA accessibility labels
- **CSS3** — CSS Grid, Flexbox, CSS Custom Properties (variables), and responsive media queries
- **Vanilla JavaScript (ES6+)** — Modular state management, event delegation, and keyboard event handling

## Folder Structure

```text
CodeAlpha_Calculator/
├── index.html
├── style.css
├── script.js
├── screenshots/
│   ├── main calculator interface.png
│   ├── basic mathematical operations.png
│   ├── advanced mathematical operations.png
│   └── additional features.png
└── README.md
```

## How to Run

1. Clone the repository:
   ```bash
   git clone https://github.com/chandups610-cmd/CodeAlpha_Calculator.git
   ```
2. Open `index.html` directly in any modern web browser (Chrome, Edge, Firefox, or Safari).
3. Use either the on-screen buttons or your keyboard to perform calculations.

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `0` – `9` | Enter digits |
| `.` | Insert decimal point |
| `+`, `-`, `*`, `/` | Select arithmetic operator |
| `Enter` or `=` | Evaluate expression (`=`) |
| `Backspace` | Delete last digit (`⌫`) |
| `Escape` | Clear all (`C`) |
| `%` | Convert current value to percentage |

## Calculation History

- Stores up to **50** recent calculations in `localStorage` (newest first) and persists across page reloads.
- Open or close the history drawer with the **History** button, the **✕** button, or the **`H`** keyboard shortcut (`Escape` closes the drawer when open).
- Click any history entry to load its result back into the active calculator display, or use **Clear History** to remove all saved entries.

## Accessibility

- **Screen Reader Support**: `aria-live="polite"` with `aria-atomic="true"` on the active display (`aria-live="off"` on the previous line and live preview to prevent spam), plus a dedicated `[data-sr-announcer]` region announcing operators (`"5 plus"`), full results (`"8 plus 2 equals 10"`), `"Cleared"`, errors, history reuse, and drawer/menu state without duplicate announcements.
- **Skip Link & Focus Management**: Includes a `"Skip to keypad"` link, logical Tab order, focus movement and `Tab`/`Shift+Tab` trapping inside the open History drawer (`inert` when closed), and focus restoration when closing overlays.
- **Keyboard & Touch Polish**: Supports `Enter`/`=`, `Backspace`, `Escape`, `H` (History), and `T` (Theme), ignores IME composition and modifier combos, prevents double-triggering on focused buttons, uses `touch-action: manipulation` (pinch zoom preserved), provides `>= 44×44 px` touch targets on coarse pointers, and supports WCAG AA contrast, Windows `forced-colors`, and `prefers-reduced-motion`.

## Screenshots

### Main Calculator Interface
![Main Calculator Interface](screenshots/main%20calculator%20interface.png)

### Basic Mathematical Operations
![Basic Mathematical Operations](screenshots/basic%20mathematical%20operations.png)

### Advanced Mathematical Operations
![Advanced Mathematical Operations](screenshots/advanced%20mathematical%20operations.png)

### Additional Features
![Additional Features](screenshots/additional%20features.png)

## Author

- **Name**: Chandana P S
- **Internship**: Built as part of the **CodeAlpha** internship program.
