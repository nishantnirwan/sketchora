# Sketchora - Collaborative Whiteboard 

A lightweight, feature-rich whiteboard application built with **vanilla JavaScript and HTML5 Canvas** - zero dependencies, runs entirely in the browser.

Inspired by tools like Excalidraw, Sketchora gives you a hand-drawn aesthetic with a clean, modern interface for sketching diagrams, wireframes, flowcharts, and freeform ideas.

## 🚀 Live Preview

👉 **Try Sketchora Online:**  
[Launch Sketchora](https://nishantnirwan.github.io/sketchora/)

![Sketchora Screenshot](screenshot.png)

---

## ✨ Features

### 🖊️ Drawing Tools
| Tool | Shortcut | Description |
|---|---|---|
| Select | `V` | Click or drag to select elements |
| Lasso | `S` | Freeform selection by drawing around elements |
| Pan | `H` | Pan the canvas |
| Rectangle | `R` | Draw rectangles |
| Ellipse | `E` | Draw ellipses/circles |
| Diamond | `D` | Draw diamond shapes |
| Triangle | - | Draw triangles |
| Star | - | Draw stars |
| Hexagon | - | Draw hexagons |
| Parallelogram | - | Draw parallelograms |
| Cylinder | - | Draw cylinders |
| Line | `L` | Draw straight lines |
| Arrow | `A` | Draw arrows |
| Curve | `C` | Draw quadratic bezier curves |
| Freehand | `F` | Freehand/pen drawing |
| Text | `T` | Add text annotations |
| Eraser | `X` | Erase elements |
| Laser Pointer | `P` | Temporary laser trail for presentations |

### 🎨 Style Controls
- **Stroke color** - color picker with swatches and hex input
- **Fill color** - with a "no fill" option
- **Stroke width** - slider (1–20px)
- **Opacity** - slider (10–100%)
- **Roughness** - hand-drawn jitter level (0–10); set to 0 for clean lines
- **Font size** - slider (10–72px) for text elements

### 🗂️ Canvas & Navigation
- **Infinite canvas** with pan and zoom (`Ctrl+Scroll` or pinch on touch devices)
- **Zoom controls** with reset button (5% – 1200%)
- **Grid toggle** (`G`) with snap-to-grid support
- **Canvas background** presets: Dark, Dark Blue, White, Grey, Parchment
- **Light/Dark theme** toggle

### 🏗️ Element Management
- **Undo/Redo** - `Ctrl+Z` / `Ctrl+Y` (60-step history)
- **Select All** - `Ctrl+A`
- **Delete** - `Delete` or `Backspace`
- **Move selected** - Arrow keys (hold `Shift` for 10px steps)
- **Layer ordering** - bring forward / send back
- **Group/Ungroup** - `Ctrl+G` / `Ctrl+U`
- **Clear canvas** - with confirmation dialog

### 📥 Import
- **Images** - drag & drop or import via toolbar (PNG, JPG, etc.)
- **PDF** - renders each page as a canvas image (powered by PDF.js CDN)
- **JSON** - load a previously saved `.sketchora.json` drawing file

### 📤 Export
- **PNG** - rasterized snapshot of the canvas
- **SVG** - vector export
- **PDF** - via the browser's print dialog
- **JSON** - save the full drawing state for later editing

### 💾 Auto-Save
Drawing state is automatically persisted to `localStorage` and restored on the next visit - your work is never lost on accidental refresh.

---

## 🚀 Getting Started

Sketchora has **no build step and no dependencies**. Just open the file.

```bash
git clone https://github.com/nishantnirwan/sketchora.git
cd sketchora
```

Then open `index.html` in your browser:

```bash
# macOS
open index.html

# Linux
xdg-open index.html

# Windows
start index.html
```

Or serve it locally with any static server:

```bash
npx serve .
# or
python3 -m http.server 8080
```

---

## 📁 Project Structure

```
sketchora/
├── index.html      # App shell, toolbar, panels, modals
├── style.css       # All styles - theming, layout, components
└── script.js       # Full whiteboard engine (vanilla JS, no dependencies)
```

### `script.js` Architecture

The engine is organized into self-contained IIFE modules:

| Module | Responsibility |
|---|---|
| `State` | Central data store - elements, selection, camera, undo/redo, auto-save |
| `Utils` | Geometry helpers - bounding boxes, coordinate transforms, seeded random |
| `Rough` | Hand-drawn rendering engine - jittered lines, fills, shapes |
| `Renderer` | Canvas draw loop - elements, selection handles, grid, lasso overlay |
| `Laser` | Laser pointer trail with fade animation on a separate overlay canvas |
| `Tools` | All input handling - mouse, touch, keyboard, drawing state machine |
| `Exporter` | PNG, SVG, and PDF export logic |
| `UI` | Panel bindings, color pickers, sliders, dropdowns |

---

## ⌨️ Keyboard Shortcuts

| Action | Shortcut |
|---|---|
| Select tool | `V` |
| Lasso tool | `S` |
| Pan tool | `H` |
| Freehand | `F` |
| Text | `T` |
| Line | `L` |
| Arrow | `A` |
| Curve | `C` |
| Eraser | `X` |
| Laser pointer | `P` |
| Rectangle | `R` |
| Ellipse | `E` |
| Diamond | `D` |
| Toggle grid | `G` |
| Undo | `Ctrl+Z` |
| Redo | `Ctrl+Y` |
| Select All | `Ctrl+A` |
| Group | `Ctrl+G` |
| Ungroup | `Ctrl+U` |
| Delete selected | `Delete` / `Backspace` |
| Clear all | `Ctrl+Shift+Delete` |
| Nudge (1px) | Arrow keys |
| Nudge (10px) | `Shift+Arrow` |
| Deselect | `Escape` |
| Constrain shape | `Shift` while drawing |
| Draw from center | `Alt` while drawing |
| Confirm text | `Ctrl+Enter` |
| Cancel text | `Escape` |

---

## 🌐 Browser Support

Works in all modern browsers with HTML5 Canvas support:

- Chrome / Edge (recommended)
- Firefox
- Safari

PDF import uses [PDF.js](https://mozilla.github.io/pdf.js/) loaded from CDN on demand.

---

## 🤝 Contributing

Contributions are welcome! Feel free to open issues or submit pull requests.

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/my-feature`
3. Commit your changes: `git commit -m 'Add my feature'`
4. Push to the branch: `git push origin feature/my-feature`
5. Open a Pull Request

---

## 📄 License

MIT License - see [LICENSE](LICENSE) for details.


I want to add live preview in this readme 

This one with clickable link (Don't change anything else) and give me full updated md code
