import { makeId } from './storage.js';
import { COLOR_NAMES } from './colors.js';

// Sizes are in canvas pixels, so lines get thicker when you zoom in, like text
const PEN_SIZES = [
  { name: 'Thin', size: 2 },
  { name: 'Medium', size: 4 },
  { name: 'Thick', size: 8 },
];
const DEFAULT_SIZE = 4;

const ERASER_RADIUS = 8;  // screen pixels
const MIN_POINT_GAP = 2;  // screen pixels: a point this close to the previous one is dropped
const SMOOTHING = 0.4;    // 0 = follow the mouse exactly. Closer to 1 = smoother, but the line lags behind more.
const DECIMALS = 1;

const SVG_NS = 'http://www.w3.org/2000/svg';

export function setupDrawing({
  viewport, layer, toggleButton, tools, page: firstPage,
  screenToWorld, getZoom, isTyping, onChange, recordUndo,
}) {
  let page = null;
  let active = false;
  let tool = 'pen';
  let color = 'default';
  let size = DEFAULT_SIZE;
  let gesture = null;
  const paths = new Map();
  const bounds = new WeakMap();

  const toolButtons = [...tools.querySelectorAll('[data-tool]')];
  const colorButtons = buildColorButtons(tools.querySelector('#pen-colors'));
  const sizeButtons = buildSizeButtons(tools.querySelector('#pen-sizes'));

  viewport.style.setProperty('--eraser-cursor', eraserCursor());
  showPage(firstPage);
  setActive(false);
  updateTools();

  function showPage(newPage) {
    gesture = null;
    for (const path of paths.values()) path.remove();
    paths.clear();
    page = newPage;

    // Skip any saved line that can't be drawn, so one damaged line doesn't break the page
    page.strokes = page.strokes.filter(isValidStroke);
    for (const stroke of page.strokes) addToScreen(stroke);
  }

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

  document.addEventListener('keydown', (event) => {
    if (isTyping() || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key?.toLowerCase() === 'd') {
      event.preventDefault();
      if (!event.repeat) setActive(!active);
    } else if (event.key === 'Escape' && active) {
      setActive(false);
    }
  });

  for (const button of toolButtons) {
    button.addEventListener('click', () => {
      tool = button.dataset.tool;
      updateTools();
    });
  }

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
        tool = 'pen';
        updateTools();
      });
      container.append(button);
      return button;
    });
  }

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

  function updateTools() {
    for (const button of toolButtons) setPressed(button, button.dataset.tool === tool);
    for (const button of colorButtons) setPressed(button, button.dataset.color === color);
    for (const button of sizeButtons) setPressed(button, Number(button.dataset.size) === size);
    document.body.classList.toggle('eraser-mode', tool === 'eraser');
  }

  // canvas.js runs first. It handles Space+drag and middle-drag (and stops the
  // event so it never gets here), and leaves plain left-drags alone in Draw mode.
  viewport.addEventListener('pointerdown', (event) => {
    if (!active || event.button !== 0 || event.defaultPrevented) return;
    event.preventDefault();
    if (isTyping()) document.activeElement.blur(); // for example a box reached with the Tab key
    finishGesture(); // in case the last line never got its mouse-up (for example after switching apps)
    viewport.setPointerCapture(event.pointerId);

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

  function toCanvas(event) {
    const { x, y } = screenToWorld(event.clientX, event.clientY);
    return [x, y];
  }

  function startLine(pointerId, point) {
    const stroke = { id: makeId(), color, size, points: [roundPoint(point)] };
    page.strokes.push(stroke);
    addToScreen(stroke);
    gesture = { kind: 'pen', pointerId, stroke, lastMouse: point };
  }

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

  function startErasing(pointerId, point) {
    gesture = { kind: 'eraser', pointerId, last: point, removed: [] };
    eraseAlong(point);
  }

  function eraseAlong(point) {
    const from = gesture.last;
    gesture.last = point;
    const reach = ERASER_RADIUS / getZoom();
    const touched = page.strokes.filter((stroke) => touches(stroke, from, point, reach + stroke.size / 2));
    if (!touched.length) return;
    for (const stroke of touched) gesture.removed.push({ stroke, index: removeStroke(stroke) });
    onChange();
  }

  function finishErasing({ removed }) {
    if (!removed.length) return;
    recordUndo({
      // Put the lines back in the opposite order they were removed, so each
      // goes back to its old place (which also keeps which line is on top)
      undo: () => [...removed].reverse().forEach(({ stroke, index }) => insertStroke(stroke, index)),
      redo: () => removed.forEach(({ stroke }) => removeStroke(stroke)),
    });
  }

  function touches(stroke, a, b, reach) {
    const box = boundsOf(stroke);
    if (Math.max(a[0], b[0]) < box.left - reach || Math.min(a[0], b[0]) > box.right + reach ||
        Math.max(a[1], b[1]) < box.top - reach || Math.min(a[1], b[1]) > box.bottom + reach) {
      return false;
    }
    const { points } = stroke;
    if (points.length === 1) return distanceToSegment(points[0], a, b) <= reach;
    for (let i = 1; i < points.length; i++) {
      if (segmentDistance(a, b, points[i - 1], points[i]) <= reach) return true;
    }
    return false;
  }

  // Only for finished lines: a line still being drawn would keep its old bounds
  function boundsOf(stroke) {
    let box = bounds.get(stroke);
    if (!box) {
      box = pointsArea(stroke.points);
      bounds.set(stroke, box);
    }
    return box;
  }

  // In canvas pixels, including the line thickness
  function areas() {
    return page.strokes.map((stroke) => {
      const box = pointsArea(stroke.points);
      const half = stroke.size / 2;
      return { left: box.left - half, top: box.top - half, right: box.right + half, bottom: box.bottom + half };
    });
  }

  function removeStroke(stroke) {
    const index = page.strokes.indexOf(stroke);
    if (index === -1) return -1;
    page.strokes.splice(index, 1);
    paths.get(stroke)?.remove();
    paths.delete(stroke);
    return index;
  }

  function insertStroke(stroke, index) {
    const at = Math.min(Math.max(index, 0), page.strokes.length);
    page.strokes.splice(at, 0, stroke);
    const next = page.strokes[at + 1];
    addToScreen(stroke, next ? paths.get(next) : null);
  }

  function addToScreen(stroke, before = null) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.classList.add('stroke');
    path.style.stroke = penColor(stroke.color);
    path.setAttribute('stroke-width', stroke.size);
    layer.insertBefore(path, before);
    paths.set(stroke, path);
    redraw(stroke);
  }

  function redraw(stroke) {
    paths.get(stroke)?.setAttribute('d', pathData(stroke.points));
  }

  return { showPage, isActive: () => active, finishGesture, areas };
}

function pointsArea(points) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

// Curves through the middle of each pair of points instead of joining them
// with straight lines, which hides the corners and makes mouse drawing smooth.
function pathData(points) {
  const [first] = points;
  if (points.length === 1) return `M${first[0]} ${first[1]}h0.01`; // a tiny line, so the round end shows as a dot
  let d = `M${first[0]} ${first[1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const [nextX, nextY] = points[i + 1];
    d += ` Q${x} ${y} ${round((x + nextX) / 2)} ${round((y + nextY) / 2)}`;
  }
  const last = points[points.length - 1];
  return `${d} L${last[0]} ${last[1]}`;
}

function penColor(name) {
  return COLOR_NAMES.includes(name) ? `var(--pen-${name})` : 'var(--pen-default)';
}

function isValidStroke(stroke) {
  return !!stroke && Number.isFinite(stroke.size) && stroke.size > 0 &&
    Array.isArray(stroke.points) && stroke.points.length > 0 &&
    stroke.points.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
}

function setPressed(button, on) {
  button.classList.toggle('active', on);
  button.setAttribute('aria-pressed', String(on));
}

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

function distanceToSegment(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0
    ? 0
    : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared));
  return distance(p, [a[0] + t * dx, a[1] + t * dy]);
}

function segmentDistance(a, b, c, d) {
  if (segmentsCross(a, b, c, d)) return 0;
  return Math.min(
    distanceToSegment(a, c, d), distanceToSegment(b, c, d),
    distanceToSegment(c, a, b), distanceToSegment(d, a, b),
  );
}

function segmentsCross(a, b, c, d) {
  const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}
