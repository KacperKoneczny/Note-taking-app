/*
 * drawing.js
 * Draw mode: freehand lines with the mouse, and an eraser.
 *
 *   ✎ in the toolbar, or D   turn Draw mode on or off (Escape also turns it off)
 *   Drag                     draw a line, even over text
 *   Click                    draw a dot
 *   Eraser                   drag across a line to remove the whole line
 *   Space+drag, middle-drag  still pan while drawing, and so does the mouse wheel
 *                            (canvas.js handles those)
 *   Cmd+Z / Cmd+Shift+Z      undo / redo a line or an eraser drag, when you're not
 *                            typing (Ctrl on Windows, see history.js). Works with
 *                            Draw mode on or off.
 *
 * While Draw mode is on, the toolbar shows the pen tools (Pen, Eraser, colors,
 * sizes) in place of the formatting buttons (see css/drawing.css).
 * Nothing here is saved except the lines themselves: the app always opens
 * with Draw mode off, the default color and the medium size.
 *
 * Each line in page.strokes looks like:
 *   { id, color, size, points: [[x, y], [x, y], ...] }
 * points are canvas positions (like text box positions), so lines stay lined
 * up with the text at any zoom level. size is the line width in canvas pixels.
 * color is a name ("default", "red", ...). css/themes.css gives each name a
 * shade for each mode (--pen-default, --pen-red, ...), so lines stay visible
 * in dark and light mode.
 *
 * Lines are drawn in the <svg id="drawing-layer"> inside #world, on top of the
 * text boxes. The layer ignores the mouse, so it never gets in the way of
 * clicking text.
 */

import { makeId } from './storage.js';
import { COLOR_NAMES } from './colors.js';

// Line thicknesses offered in the toolbar, in canvas pixels
const PEN_SIZES = [
  { name: 'Thin', size: 2 },
  { name: 'Medium', size: 4 },
  { name: 'Thick', size: 8 },
];
const DEFAULT_SIZE = 4;

const ERASER_RADIUS = 8;  // screen pixels: how close the eraser has to pass to a line to remove it
const MIN_POINT_GAP = 2;  // screen pixels: a point this close to the previous one is dropped
const SMOOTHING = 0.4;    // 0 = follow the mouse exactly. Closer to 1 = smoother, but the line lags behind more.
const DECIMALS = 1;       // saved positions are rounded to this many decimal places

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * recordUndo is history.js's record(): each finished line or eraser drag is
 * handed to it as one step you can undo.
 */
export function setupDrawing({
  viewport, layer, toggleButton, tools, page: firstPage,
  screenToWorld, getZoom, isTyping, onChange, recordUndo,
}) {
  let page = null;        // the page on screen. Replaced by showPage when you open another page.
  let active = false;     // is Draw mode on?
  let tool = 'pen';       // 'pen' or 'eraser'
  let color = 'default';
  let size = DEFAULT_SIZE;
  let gesture = null;     // the line being drawn or the eraser drag in progress, or null
  const paths = new Map();          // stroke -> its <path> on screen
  const bounds = new WeakMap();     // stroke -> its bounding box, worked out the first time the eraser needs it

  const toolButtons = [...tools.querySelectorAll('[data-tool]')];
  const colorButtons = buildColorButtons(tools.querySelector('#pen-colors'));
  const sizeButtons = buildSizeButtons(tools.querySelector('#pen-sizes'));

  viewport.style.setProperty('--eraser-cursor', eraserCursor());
  showPage(firstPage);
  setActive(false);
  updateTools();

  // ---------- Showing a page ----------

  /** Clears the drawing layer and shows the lines of `newPage` instead. */
  function showPage(newPage) {
    gesture = null;
    for (const path of paths.values()) path.remove();
    paths.clear();
    page = newPage;

    // Skip any saved line that can't be drawn, so one damaged line doesn't break the page
    page.strokes = page.strokes.filter(isValidStroke);
    for (const stroke of page.strokes) addToScreen(stroke);
  }

  // ---------- Turning Draw mode on and off ----------

  /** Turns Draw mode on or off. */
  function setActive(on) {
    if (!on) finishGesture();
    if (on && isTyping()) document.activeElement.blur(); // stop typing (an empty box deletes itself)
    active = on;
    document.body.classList.toggle('draw-mode', on);
    toggleButton.classList.toggle('active', on);
    toggleButton.setAttribute('aria-pressed', String(on));
    toggleButton.title = on ? 'Stop drawing (D or Escape)' : 'Draw (D)';
  }

  toggleButton.addEventListener('click', () => setActive(!active));

  // D turns Draw mode on and off, Escape turns it off. Not while typing, so you can still type a "d".
  document.addEventListener('keydown', (event) => {
    if (isTyping() || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key?.toLowerCase() === 'd') {
      event.preventDefault();
      if (!event.repeat) setActive(!active);
    } else if (event.key === 'Escape' && active) {
      setActive(false);
    }
  });

  // ---------- Pen tools in the toolbar ----------

  for (const button of toolButtons) {
    button.addEventListener('click', () => {
      tool = button.dataset.tool;
      updateTools();
    });
  }

  /** One round button per pen color, built from COLOR_NAMES in colors.js. */
  function buildColorButtons(container) {
    return ['default', ...COLOR_NAMES].map((name) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'swatch';
      button.dataset.color = name;
      button.style.background = penColor(name);
      button.title = name === 'default'
        ? 'Default (white in dark mode, black in light mode)'
        : name[0].toUpperCase() + name.slice(1);
      button.addEventListener('click', () => {
        color = name;
        tool = 'pen'; // picking a color means you want to draw
        updateTools();
      });
      container.append(button);
      return button;
    });
  }

  /** One button per line thickness, each showing a dot of roughly that size. */
  function buildSizeButtons(container) {
    return PEN_SIZES.map((option) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.size = option.size;
      button.title = `${option.name} line`;
      const dot = document.createElement('span');
      dot.className = 'pen-size-dot';
      dot.style.width = dot.style.height = `${option.size + 3}px`;
      button.append(dot);
      button.addEventListener('click', () => {
        size = option.size;
        tool = 'pen';
        updateTools();
      });
      container.append(button);
      return button;
    });
  }

  /** Lights up the chosen tool, color and size, and sets the matching mouse cursor. */
  function updateTools() {
    for (const button of toolButtons) setPressed(button, button.dataset.tool === tool);
    for (const button of colorButtons) setPressed(button, button.dataset.color === color);
    for (const button of sizeButtons) setPressed(button, Number(button.dataset.size) === size);
    document.body.classList.toggle('eraser-mode', tool === 'eraser');
  }

  // ---------- Drawing and erasing with the mouse ----------

  // canvas.js runs first. It handles Space+drag and middle-drag (and stops the
  // event so it never gets here), and leaves plain left-drags alone in Draw mode.
  viewport.addEventListener('pointerdown', (event) => {
    if (!active || event.button !== 0 || event.defaultPrevented) return;
    event.preventDefault();
    if (isTyping()) document.activeElement.blur(); // for example a box reached with the Tab key
    finishGesture(); // in case the last line never got its mouse-up (for example after switching apps)
    viewport.setPointerCapture(event.pointerId); // keep drawing even if the mouse leaves the canvas

    const point = toCanvas(event);
    if (tool === 'pen') startLine(event.pointerId, point);
    else startErasing(event.pointerId, point);
  });

  viewport.addEventListener('pointermove', (event) => {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    // The browser may group several mouse positions into one event. Using
    // all of them gives smoother lines when you move the mouse quickly.
    const coalesced = event.getCoalescedEvents?.() ?? [];
    for (const each of coalesced.length ? coalesced : [event]) {
      const point = toCanvas(each);
      if (gesture.kind === 'pen') addPoint(point);
      else eraseAlong(point);
    }
  });

  viewport.addEventListener('pointerup', (event) => {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    if (gesture.kind === 'pen') gesture.lastMouse = toCanvas(event);
    finishGesture();
  });

  viewport.addEventListener('pointercancel', (event) => {
    if (gesture && event.pointerId === gesture.pointerId) finishGesture();
  });

  /** Turns a mouse event's screen position into a canvas position: [x, y]. */
  function toCanvas(event) {
    const { x, y } = screenToWorld(event.clientX, event.clientY);
    return [x, y];
  }

  // ---------- Pen ----------

  /** Starts a new line at `point`. A click without moving leaves a dot. */
  function startLine(pointerId, point) {
    const stroke = { id: makeId(), color, size, points: [roundPoint(point)] };
    page.strokes.push(stroke);
    addToScreen(stroke);
    gesture = { kind: 'pen', pointerId, stroke, lastMouse: point };
  }

  /**
   * Adds a mouse position to the line being drawn. The position is pulled
   * part of the way towards the previous point (SMOOTHING) to even out a shaky
   * hand, and dropped if it's very close to the previous point (MIN_POINT_GAP).
   */
  function addPoint(mouse) {
    gesture.lastMouse = mouse;
    const { stroke } = gesture;
    const last = stroke.points[stroke.points.length - 1];
    const point = [
      last[0] + (mouse[0] - last[0]) * (1 - SMOOTHING),
      last[1] + (mouse[1] - last[1]) * (1 - SMOOTHING),
    ];
    if (distance(point, last) < MIN_POINT_GAP / getZoom()) return;
    stroke.points.push(roundPoint(point));
    redraw(stroke);
  }

  /**
   * Finishes the line or eraser drag in progress, if there is one, and adds
   * it to the undo history as one step.
   */
  function finishGesture() {
    if (!gesture) return;
    const finished = gesture;
    gesture = null;
    if (finished.kind === 'pen') finishLine(finished);
    else finishErasing(finished);
  }

  function finishLine({ stroke, lastMouse }) {
    // Smoothing makes the line lag a little behind the mouse, so end it exactly where you let go
    const last = stroke.points[stroke.points.length - 1];
    if (distance(lastMouse, last) > MIN_POINT_GAP / getZoom() / 2) {
      stroke.points.push(roundPoint(lastMouse));
      redraw(stroke);
    }
    onChange();

    const index = page.strokes.indexOf(stroke);
    recordUndo({
      undo: () => removeStroke(stroke),
      redo: () => insertStroke(stroke, index),
    });
  }

  // ---------- Eraser ----------

  function startErasing(pointerId, point) {
    // removed: each line this drag erased, and where it was in the list, so undo can put it back
    gesture = { kind: 'eraser', pointerId, last: point, removed: [] };
    eraseAlong(point);
  }

  /** Removes every line the eraser touched on its way from the last mouse position to `point`. */
  function eraseAlong(point) {
    const from = gesture.last;
    gesture.last = point;
    const reach = ERASER_RADIUS / getZoom();
    const touched = page.strokes.filter((stroke) => touches(stroke, from, point, reach + stroke.size / 2));
    if (!touched.length) return;
    for (const stroke of touched) gesture.removed.push({ stroke, index: removeStroke(stroke) });
    onChange();
  }

  /** One eraser drag is one undo step, however many lines it removed. */
  function finishErasing({ removed }) {
    if (!removed.length) return;
    recordUndo({
      // Put the lines back in the opposite order they were removed, so each
      // goes back to its old place (which also keeps which line is on top)
      undo: () => [...removed].reverse().forEach(({ stroke, index }) => insertStroke(stroke, index)),
      redo: () => removed.forEach(({ stroke }) => removeStroke(stroke)),
    });
  }

  /** True if the line from a to b passes within `reach` of any part of `stroke`. */
  function touches(stroke, a, b, reach) {
    const box = boundsOf(stroke);
    if (Math.max(a[0], b[0]) < box.left - reach || Math.min(a[0], b[0]) > box.right + reach ||
        Math.max(a[1], b[1]) < box.top - reach || Math.min(a[1], b[1]) > box.bottom + reach) {
      return false; // nowhere near it, so skip the detailed check
    }
    const { points } = stroke;
    if (points.length === 1) return distanceToSegment(points[0], a, b) <= reach;
    for (let i = 1; i < points.length; i++) {
      if (segmentDistance(a, b, points[i - 1], points[i]) <= reach) return true;
    }
    return false;
  }

  /** The smallest box around a finished line. Saved so the eraser only works it out once per line. */
  function boundsOf(stroke) {
    let box = bounds.get(stroke);
    if (!box) {
      const xs = stroke.points.map((p) => p[0]);
      const ys = stroke.points.map((p) => p[1]);
      box = { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
      bounds.set(stroke, box);
    }
    return box;
  }

  // ---------- Adding and removing lines (also used by undo and redo) ----------

  /** Removes a line from the page and the screen. Returns where it was in page.strokes (-1 if it wasn't there). */
  function removeStroke(stroke) {
    const index = page.strokes.indexOf(stroke);
    if (index === -1) return -1;
    page.strokes.splice(index, 1);
    paths.get(stroke)?.remove();
    paths.delete(stroke);
    return index;
  }

  /** Puts a line back at position `index` in page.strokes. Later lines are drawn on top, so the screen order matches. */
  function insertStroke(stroke, index) {
    const at = Math.min(Math.max(index, 0), page.strokes.length);
    page.strokes.splice(at, 0, stroke);
    const next = page.strokes[at + 1];
    addToScreen(stroke, next ? paths.get(next) : null);
  }

  // ---------- Drawing lines on screen ----------

  /**
   * Adds a <path> for `stroke` to the drawing layer: on top of every other
   * line, or just below the <path> `before` if that's given.
   */
  function addToScreen(stroke, before = null) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.classList.add('stroke');
    path.style.stroke = penColor(stroke.color); // a named color, so it changes with the mode
    path.setAttribute('stroke-width', stroke.size);
    layer.insertBefore(path, before);
    paths.set(stroke, path);
    redraw(stroke);
  }

  function redraw(stroke) {
    paths.get(stroke)?.setAttribute('d', pathData(stroke.points));
  }

  // ---------- What other files can use ----------

  // finishGesture lets history.js finish a line you're still drawing before it undoes anything
  return { showPage, isActive: () => active, finishGesture };
}

// ---------- Helpers ----------

/**
 * Turns a list of points into an SVG path. Instead of joining the points with
 * straight lines, it curves through the middle of each pair of points, which
 * hides the corners and makes mouse drawing look smooth.
 */
function pathData(points) {
  const [first] = points;
  if (points.length === 1) return `M${first[0]} ${first[1]}h0.01`; // a dot
  let d = `M${first[0]} ${first[1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const [nextX, nextY] = points[i + 1];
    d += ` Q${x} ${y} ${round((x + nextX) / 2)} ${round((y + nextY) / 2)}`;
  }
  const last = points[points.length - 1];
  return `${d} L${last[0]} ${last[1]}`;
}

/** The CSS color for a pen color name. Unknown names get the default pen. */
function penColor(name) {
  return COLOR_NAMES.includes(name) ? `var(--pen-${name})` : 'var(--pen-default)';
}

/** True if a saved line has everything needed to draw it. */
function isValidStroke(stroke) {
  return !!stroke && Number.isFinite(stroke.size) && stroke.size > 0 &&
    Array.isArray(stroke.points) && stroke.points.length > 0 &&
    stroke.points.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
}

/** Marks a toolbar button as chosen (or not). */
function setPressed(button, on) {
  button.classList.toggle('active', on);
  button.setAttribute('aria-pressed', String(on));
}

/** The eraser's mouse cursor: a circle the size of ERASER_RADIUS. */
function eraserCursor() {
  const r = ERASER_RADIUS;
  const middle = r + 1;
  const svg = `<svg xmlns="${SVG_NS}" width="${middle * 2}" height="${middle * 2}">` +
    `<circle cx="${middle}" cy="${middle}" r="${r}" fill="rgba(128,128,128,0.25)" stroke="#888" stroke-width="1.5"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${middle} ${middle}, cell`;
}

function round(value) {
  const factor = 10 ** DECIMALS;
  return Math.round(value * factor) / factor;
}

function roundPoint([x, y]) {
  return [round(x), round(y)];
}

function distance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** Shortest distance from point p to the straight line between a and b. */
function distanceToSegment(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  // How far along a→b the closest point is: 0 = at a, 1 = at b
  const t = lengthSquared === 0
    ? 0
    : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared));
  return distance(p, [a[0] + t * dx, a[1] + t * dy]);
}

/** Shortest distance between the line from a to b and the line from c to d (0 if they cross). */
function segmentDistance(a, b, c, d) {
  if (segmentsCross(a, b, c, d)) return 0;
  return Math.min(
    distanceToSegment(a, c, d), distanceToSegment(b, c, d),
    distanceToSegment(c, a, b), distanceToSegment(d, a, b),
  );
}

/** True if the line from a to b crosses the line from c to d. */
function segmentsCross(a, b, c, d) {
  const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}
