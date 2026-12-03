export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 4;
const ZOOM_STEP = 1.2;
const WHEEL_ZOOM_SPEED = 0.01;
const CLICK_TOLERANCE = 4; // pixels the mouse can move before a click becomes a drag
const FIT_MARGIN = 40;     // screen pixels left around your notes by the "jump back" button
const FIT_MAX_ZOOM = 1;    // the "jump back" button never zooms in further than this

export function setupCanvas({
  viewport, world, view: firstView, isTyping, isDrawMode, onViewChange, onEmptyClick,
}) {
  let view = firstView;
  let spaceHeld = false;
  let pan = null;

  render();

  function setView(newView) {
    view = newView;
    endPan();
    render();
  }

  function screenToWorld(clientX, clientY) {
    const rect = viewport.getBoundingClientRect();
    return {
      x: (clientX - rect.left - view.x) / view.zoom,
      y: (clientY - rect.top - view.y) / view.zoom,
    };
  }

  // The part of the page on screen, in canvas pixels
  function visibleArea() {
    const rect = viewport.getBoundingClientRect();
    const topLeft = screenToWorld(rect.left, rect.top);
    const bottomRight = screenToWorld(rect.right, rect.bottom);
    return { left: topLeft.x, top: topLeft.y, right: bottomRight.x, bottom: bottomRight.y };
  }

  function render() {
    world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
  }

  function update() {
    render();
    onViewChange(view);
  }

  // Keeps the point under (clientX, clientY) still while zooming
  function zoomAt(clientX, clientY, newZoom) {
    const rect = viewport.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    newZoom = clamp(newZoom, MIN_ZOOM, MAX_ZOOM);
    const ratio = newZoom / view.zoom;
    view.x = px - (px - view.x) * ratio;
    view.y = py - (py - view.y) * ratio;
    view.zoom = newZoom;
    update();
  }

  function zoomAroundCenter(newZoom) {
    const rect = viewport.getBoundingClientRect();
    zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, newZoom);
  }

  // area is in canvas pixels. With nothing on the page, go back to where a new page starts.
  function showArea(area) {
    if (!area) {
      Object.assign(view, { x: 0, y: 0, zoom: 1 });
      update();
      return;
    }
    const rect = viewport.getBoundingClientRect();
    const width = Math.max(area.right - area.left, 1);
    const height = Math.max(area.bottom - area.top, 1);
    const fitZoom = Math.min((rect.width - 2 * FIT_MARGIN) / width, (rect.height - 2 * FIT_MARGIN) / height);
    view.zoom = clamp(fitZoom, MIN_ZOOM, Math.min(FIT_MAX_ZOOM, MAX_ZOOM));
    view.x = rect.width / 2 - (area.left + width / 2) * view.zoom;
    view.y = rect.height / 2 - (area.top + height / 2) * view.zoom;
    update();
  }

  viewport.addEventListener('wheel', (event) => {
    event.preventDefault();

    let { deltaX, deltaY } = event;
    if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) {
      // Some browsers report wheel movement in lines instead of pixels
      deltaX *= 16;
      deltaY *= 16;
    }

    if (event.ctrlKey || event.metaKey) {
      const amount = clamp(deltaY, -25, 25);
      zoomAt(event.clientX, event.clientY, view.zoom * Math.exp(-amount * WHEEL_ZOOM_SPEED));
      return;
    }

    if (event.shiftKey && deltaX === 0) {
      deltaX = deltaY;
      deltaY = 0;
    }
    view.x -= deltaX;
    view.y -= deltaY;
    update();
  }, { passive: false });

  // Capture phase, so this runs before the text boxes and drawing.js see the
  // event. That lets Space+drag and middle-drag pan even over a box, and stops
  // drawing.js from also drawing a line.
  viewport.addEventListener('pointerdown', (event) => {
    if (wantsPanAnywhere(event)) {
      event.preventDefault();
      event.stopPropagation();
      startPan(event, false);
      return;
    }
    const onEmptySpace = !event.target.closest('.note');
    if (event.button === 0 && onEmptySpace && !isDrawMode()) {
      startPan(event, true);
    }
  }, { capture: true });

  // Stops the browser from focusing a text box or starting autoscroll
  // when you Space+drag or middle-drag.
  viewport.addEventListener('mousedown', (event) => {
    if (wantsPanAnywhere(event)) event.preventDefault();
  }, { capture: true });

  viewport.addEventListener('pointermove', (event) => {
    if (!pan || event.pointerId !== pan.pointerId) return;
    const dx = event.clientX - pan.startX;
    const dy = event.clientY - pan.startY;
    if (!pan.moved && Math.hypot(dx, dy) < CLICK_TOLERANCE) return;

    pan.moved = true;
    viewport.classList.add('panning');
    view.x = pan.viewX + dx;
    view.y = pan.viewY + dy;
    update();
  });

  viewport.addEventListener('pointerup', (event) => {
    if (!pan || event.pointerId !== pan.pointerId) return;
    const wasClick = pan.couldBeClick && !pan.moved;
    endPan();
    if (wasClick) {
      const point = screenToWorld(event.clientX, event.clientY);
      onEmptyClick(point.x, point.y);
    }
  });

  viewport.addEventListener('pointercancel', endPan);

  function wantsPanAnywhere(event) {
    return event.button === 1 || (event.button === 0 && spaceHeld);
  }

  function startPan(event, couldBeClick) {
    pan = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      viewX: view.x,
      viewY: view.y,
      couldBeClick,
      moved: false,
    };
    viewport.setPointerCapture(event.pointerId);
  }

  function endPan() {
    pan = null;
    viewport.classList.remove('panning');
  }

  window.addEventListener('keydown', (event) => {
    if (event.code !== 'Space' || isTyping()) return;
    event.preventDefault(); // stops a focused button from being "pressed" by Space
    if (!spaceHeld) {
      spaceHeld = true;
      viewport.classList.add('space-held');
    }
  });

  window.addEventListener('keyup', (event) => {
    if (event.code === 'Space') releaseSpace();
  });

  // If you switch apps while holding Space, the keyup never arrives
  window.addEventListener('blur', releaseSpace);

  function releaseSpace() {
    spaceHeld = false;
    viewport.classList.remove('space-held');
  }

  return {
    setView,
    screenToWorld,
    visibleArea,
    getZoom: () => view.zoom,
    zoomIn: () => zoomAroundCenter(view.zoom * ZOOM_STEP),
    zoomOut: () => zoomAroundCenter(view.zoom / ZOOM_STEP),
    resetZoom: () => zoomAroundCenter(1),
    showArea,
  };
}

// The smallest area that holds all the given areas ({ left, top, right, bottom }), or null if there are none
export function areaAround(areas) {
  if (!areas.length) return null;
  return {
    left: Math.min(...areas.map((a) => a.left)),
    top: Math.min(...areas.map((a) => a.top)),
    right: Math.max(...areas.map((a) => a.right)),
    bottom: Math.max(...areas.map((a) => a.bottom)),
  };
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
