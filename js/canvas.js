const MIN_ZOOM = 0.1;
const MAX_ZOOM = 4;
const ZOOM_STEP = 1.2;
const WHEEL_ZOOM_SPEED = 0.01;
const CLICK_TOLERANCE = 4; // pixels the mouse can move before a click becomes a drag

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
    getZoom: () => view.zoom,
    zoomIn: () => zoomAroundCenter(view.zoom * ZOOM_STEP),
    zoomOut: () => zoomAroundCenter(view.zoom / ZOOM_STEP),
    resetZoom: () => zoomAroundCenter(1),
  };
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
