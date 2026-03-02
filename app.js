/* =========================================================
   AIR DRAW — Main Application (v2 – Freestyle Finger Drawing)
   ========================================================= */

(() => {
  "use strict";

  // ---- DOM refs ----
  const loadingScreen = document.getElementById("loading-screen");
  const loadingStatus = document.getElementById("loading-status");
  const appEl = document.getElementById("app");
  const video = document.getElementById("camera");
  const canvas = document.getElementById("draw-canvas");
  const ctx = canvas.getContext("2d");
  const cursorDot = document.getElementById("cursor-dot");
  const photoInput = document.getElementById("photo-input");
  const statusIndicator = document.getElementById("status-indicator");

  // Toolbar buttons
  const btnPen = document.getElementById("btn-pen");
  const btnEraser = document.getElementById("btn-eraser");
  const btnNeon = document.getElementById("btn-neon");
  const btnStickers = document.getElementById("btn-stickers");
  const btnShapes = document.getElementById("btn-shapes");
  const btnAddPhoto = document.getElementById("btn-add-photo");
  const brushSizeSlider = document.getElementById("brush-size");
  const btnCapture = document.getElementById("btn-capture");
  const btnClear = document.getElementById("btn-clear");
  const btnUndo = document.getElementById("btn-undo");

  // Sub-panels
  const stickersPanel = document.getElementById("stickers-panel");
  const shapesPanel = document.getElementById("shapes-panel");

  // ---- State ----
  const state = {
    tool: "pen",         // pen | eraser | sticker | shape
    color: "#ffffff",
    brushSize: 5,
    neon: false,
    activeSticker: null,
    activeShape: null,
    drawing: false,
    prevX: null,
    prevY: null,
    // Smoothed position (exponential moving average)
    smoothX: null,
    smoothY: null,
    // Undo stack (limited to 10 for memory)
    undoStack: [],
    maxUndo: 10,
    // Shape drawing state
    shapeStart: null,
    shapeDrawing: false,
    // Frame processing lock
    processing: false,
  };

  // Smoothing factor (0 = full smoothing, 1 = no smoothing)
  const SMOOTH_ALPHA = 0.45;

  // ---- Canvas sizing ----
  function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    if (state.undoStack.length > 0) {
      ctx.putImageData(state.undoStack[state.undoStack.length - 1], 0, 0);
    }
  }
  window.addEventListener("resize", resizeCanvas);

  // ---- Undo management ----
  function saveUndoState() {
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    state.undoStack.push(data);
    if (state.undoStack.length > state.maxUndo) state.undoStack.shift();
  }

  function undo() {
    if (state.undoStack.length > 0) {
      state.undoStack.pop();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (state.undoStack.length > 0) {
        ctx.putImageData(state.undoStack[state.undoStack.length - 1], 0, 0);
      }
    }
  }

  // ---- Drawing helpers ----
  function setStrokeStyle() {
    if (state.tool === "eraser") {
      ctx.globalCompositeOperation = "destination-out";
      ctx.strokeStyle = "rgba(0,0,0,1)";
      ctx.shadowBlur = 0;
      ctx.shadowColor = "transparent";
    } else {
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = state.color;
      if (state.neon) {
        ctx.shadowBlur = 20 + state.brushSize;
        ctx.shadowColor = state.color;
      } else {
        ctx.shadowBlur = 0;
        ctx.shadowColor = "transparent";
      }
    }
    ctx.lineWidth = state.brushSize;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  }

  function drawLine(x1, y1, x2, y2) {
    setStrokeStyle();
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function placeSticker(emoji, x, y) {
    ctx.globalCompositeOperation = "source-over";
    ctx.shadowBlur = 0;
    ctx.font = `${40 + state.brushSize}px serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(emoji, x, y);
    saveUndoState();
  }

  function drawShape(shape, x1, y1, x2, y2) {
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = state.color;
    ctx.lineWidth = state.brushSize;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (state.neon) {
      ctx.shadowBlur = 20;
      ctx.shadowColor = state.color;
    } else {
      ctx.shadowBlur = 0;
    }

    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    const w = Math.abs(x2 - x1);
    const h = Math.abs(y2 - y1);
    const r = Math.max(w, h) / 2;

    ctx.beginPath();
    switch (shape) {
      case "circle":
        ctx.ellipse(cx, cy, w / 2 || 1, h / 2 || 1, 0, 0, Math.PI * 2);
        break;
      case "rectangle":
        ctx.rect(Math.min(x1, x2), Math.min(y1, y2), w, h);
        break;
      case "triangle":
        ctx.moveTo(cx, Math.min(y1, y2));
        ctx.lineTo(Math.max(x1, x2), Math.max(y1, y2));
        ctx.lineTo(Math.min(x1, x2), Math.max(y1, y2));
        ctx.closePath();
        break;
      case "line":
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        break;
      case "star": {
        const spikes = 5;
        const outerR = r;
        const innerR = r * 0.4;
        for (let i = 0; i < spikes * 2; i++) {
          const rad = (Math.PI / 2 * 3) + (i * Math.PI / spikes);
          const sr = i % 2 === 0 ? outerR : innerR;
          const sx = cx + Math.cos(rad) * sr;
          const sy = cy + Math.sin(rad) * sr;
          if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        break;
      }
      case "heart": {
        const topY = Math.min(y1, y2);
        ctx.moveTo(cx, Math.max(y1, y2));
        ctx.bezierCurveTo(cx - w, cy - h * 0.5, cx - w * 0.3, topY - h * 0.3, cx, cy);
        ctx.bezierCurveTo(cx + w * 0.3, topY - h * 0.3, cx + w, cy - h * 0.5, cx, Math.max(y1, y2));
        break;
      }
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // ---- Toolbar interactions ----
  function setActiveTool(tool) {
    state.tool = tool;
    state.activeSticker = null;
    state.activeShape = null;

    btnPen.classList.toggle("active", tool === "pen");
    btnEraser.classList.toggle("active", tool === "eraser");

    document.querySelectorAll(".sticker-item").forEach(el => el.classList.remove("active"));
    document.querySelectorAll(".shape-item").forEach(el => el.classList.remove("active"));

    if (tool === "pen" || tool === "eraser") {
      stickersPanel.classList.add("hidden");
      shapesPanel.classList.add("hidden");
    }
  }

  btnPen.addEventListener("click", () => setActiveTool("pen"));
  btnEraser.addEventListener("click", () => setActiveTool("eraser"));

  // Neon toggle
  btnNeon.addEventListener("click", () => {
    state.neon = !state.neon;
    btnNeon.classList.toggle("neon-active", state.neon);
  });

  // Brush size
  brushSizeSlider.addEventListener("input", (e) => {
    state.brushSize = parseInt(e.target.value, 10);
  });

  // Colors
  document.querySelectorAll(".color-swatch").forEach((swatch) => {
    swatch.addEventListener("click", () => {
      document.querySelectorAll(".color-swatch").forEach(s => s.classList.remove("active"));
      swatch.classList.add("active");
      state.color = swatch.dataset.color;
      // Update cursor dot color
      cursorDot.style.setProperty("--dot-color", swatch.dataset.color);
      if (state.tool === "eraser") setActiveTool("pen");
    });
  });

  // Stickers panel toggle
  btnStickers.addEventListener("click", () => {
    shapesPanel.classList.add("hidden");
    stickersPanel.classList.toggle("hidden");
  });
  document.querySelectorAll(".sticker-item").forEach((el) => {
    el.addEventListener("click", () => {
      document.querySelectorAll(".sticker-item").forEach(s => s.classList.remove("active"));
      el.classList.add("active");
      state.tool = "sticker";
      state.activeSticker = el.dataset.sticker;
      state.activeShape = null;
      btnPen.classList.remove("active");
      btnEraser.classList.remove("active");
      document.querySelectorAll(".shape-item").forEach(s => s.classList.remove("active"));
    });
  });

  // Shapes panel toggle
  btnShapes.addEventListener("click", () => {
    stickersPanel.classList.add("hidden");
    shapesPanel.classList.toggle("hidden");
  });
  document.querySelectorAll(".shape-item").forEach((el) => {
    el.addEventListener("click", () => {
      document.querySelectorAll(".shape-item").forEach(s => s.classList.remove("active"));
      el.classList.add("active");
      state.tool = "shape";
      state.activeShape = el.dataset.shape;
      state.activeSticker = null;
      btnPen.classList.remove("active");
      btnEraser.classList.remove("active");
      document.querySelectorAll(".sticker-item").forEach(s => s.classList.remove("active"));
    });
  });

  // Add Photo
  btnAddPhoto.addEventListener("click", () => {
    photoInput.click();
  });
  photoInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      const maxW = canvas.width * 0.4;
      const maxH = canvas.height * 0.4;
      let w = img.width, h = img.height;
      if (w > maxW) { h *= maxW / w; w = maxW; }
      if (h > maxH) { w *= maxH / h; h = maxH; }
      const x = (canvas.width - w) / 2;
      const y = (canvas.height - h) / 2;
      ctx.globalCompositeOperation = "source-over";
      ctx.shadowBlur = 0;
      ctx.drawImage(img, x, y, w, h);
      saveUndoState();
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(file);
    photoInput.value = "";
  });

  // Clear canvas
  btnClear.addEventListener("click", () => {
    saveUndoState();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    saveUndoState();
  });

  // Undo
  btnUndo.addEventListener("click", () => undo());

  // ---- Screenshot / Capture ----
  btnCapture.addEventListener("click", () => {
    const flash = document.createElement("div");
    flash.className = "flash";
    document.body.appendChild(flash);
    flash.addEventListener("animationend", () => flash.remove());

    const offscreen = document.createElement("canvas");
    offscreen.width = canvas.width;
    offscreen.height = canvas.height;
    const octx = offscreen.getContext("2d");

    // Draw mirrored video frame
    octx.save();
    octx.translate(offscreen.width, 0);
    octx.scale(-1, 1);
    octx.drawImage(video, 0, 0, offscreen.width, offscreen.height);
    octx.restore();

    // Draw the drawing canvas on top
    octx.drawImage(canvas, 0, 0);

    // Download
    const link = document.createElement("a");
    link.download = `air-draw-${Date.now()}.png`;
    link.href = offscreen.toDataURL("image/png");
    link.click();
  });

  // ---- Finger gesture detection (NO PINCH) ----
  // Returns true if the index finger is pointing up and other fingers are curled
  function isIndexFingerExtended(landmarks) {
    // Finger tip and PIP (proximal interphalangeal) joint y-coordinates
    // In normalized coords, lower y = higher on screen
    const indexTip = landmarks[8];
    const indexPIP = landmarks[6];
    const middleTip = landmarks[12];
    const middlePIP = landmarks[10];
    const ringTip = landmarks[16];
    const ringPIP = landmarks[14];
    const pinkyTip = landmarks[20];
    const pinkyPIP = landmarks[18];

    // Index finger is extended: tip is above PIP
    const indexUp = indexTip.y < indexPIP.y;

    // Other fingers should be curled (tip below or near PIP)
    const middleCurled = middleTip.y > middlePIP.y - 0.02;
    const ringCurled = ringTip.y > ringPIP.y - 0.02;
    const pinkyCurled = pinkyTip.y > pinkyPIP.y - 0.02;

    return indexUp && middleCurled && ringCurled && pinkyCurled;
  }

  // Returns true if index AND middle are both extended (peace/V sign = idle/move mode)
  function isTwoFingersUp(landmarks) {
    const indexTip = landmarks[8];
    const indexPIP = landmarks[6];
    const middleTip = landmarks[12];
    const middlePIP = landmarks[10];
    const ringTip = landmarks[16];
    const ringPIP = landmarks[14];

    const indexUp = indexTip.y < indexPIP.y;
    const middleUp = middleTip.y < middlePIP.y;
    const ringCurled = ringTip.y > ringPIP.y - 0.02;

    return indexUp && middleUp && ringCurled;
  }

  // Update status indicator
  function setStatus(mode) {
    if (!statusIndicator) return;
    if (mode === "drawing") {
      statusIndicator.textContent = "✏️ Drawing";
      statusIndicator.className = "status-active";
    } else if (mode === "idle") {
      statusIndicator.textContent = "☝️ Move";
      statusIndicator.className = "status-idle";
    } else {
      statusIndicator.textContent = "👋 Show hand";
      statusIndicator.className = "status-none";
    }
  }

  // Smooth position with exponential moving average
  function smoothPosition(rawX, rawY) {
    if (state.smoothX === null) {
      state.smoothX = rawX;
      state.smoothY = rawY;
    } else {
      state.smoothX = SMOOTH_ALPHA * rawX + (1 - SMOOTH_ALPHA) * state.smoothX;
      state.smoothY = SMOOTH_ALPHA * rawY + (1 - SMOOTH_ALPHA) * state.smoothY;
    }
    return { x: state.smoothX, y: state.smoothY };
  }

  // ---- Hand tracking with MediaPipe ----
  let handsInstance = null;
  let cameraStream = null;

  async function initApp() {
    loadingStatus.textContent = "Requesting camera access…";

    // Request camera at LOWER resolution for better performance
    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
    } catch (err) {
      loadingStatus.textContent = "Camera access denied. Please allow camera and refresh.";
      return;
    }

    video.srcObject = cameraStream;
    await video.play();

    resizeCanvas();

    loadingStatus.textContent = "Loading hand tracking model…";

    // Init MediaPipe Hands with LITE model for performance
    handsInstance = new Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
    });

    handsInstance.setOptions({
      maxNumHands: 1,
      modelComplexity: 0,  // Lite model — much faster
      minDetectionConfidence: 0.6,
      minTrackingConfidence: 0.5,
    });

    handsInstance.onResults((results) => {
      state.processing = false; // Unlock for next frame

      if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
        cursorDot.classList.add("hidden");
        cursorDot.classList.remove("drawing");
        setStatus("none");

        if (state.drawing) {
          // Stroke ended because hand disappeared
          if (state.tool === "shape" && state.shapeDrawing && state.shapeStart) {
            // Cancel shape if hand lost
            state.shapeDrawing = false;
            state.shapeStart = null;
          } else if (state.tool === "pen" || state.tool === "eraser") {
            saveUndoState();
          }
          state.drawing = false;
          state.prevX = null;
          state.prevY = null;
          state.smoothX = null;
          state.smoothY = null;
        }
        return;
      }

      // ONLY use the first detected hand (ignore any second hand)
      const landmarks = results.multiHandLandmarks[0];
      const indexTip = landmarks[8];

      // Mirror the x coordinate (video is mirrored)
      const rawX = (1 - indexTip.x) * canvas.width;
      const rawY = indexTip.y * canvas.height;

      // Apply smoothing
      const { x, y } = smoothPosition(rawX, rawY);

      // Update cursor dot position
      cursorDot.classList.remove("hidden");
      cursorDot.style.left = x + "px";
      cursorDot.style.top = y + "px";

      // Determine gesture
      const fingerPointing = isIndexFingerExtended(landmarks);
      const twoFingers = isTwoFingersUp(landmarks);

      // Two fingers up = IDLE / MOVE (no drawing, just show cursor)
      if (twoFingers) {
        cursorDot.classList.remove("drawing");
        setStatus("idle");

        if (state.drawing) {
          // End current stroke
          if (state.tool === "shape" && state.shapeDrawing && state.shapeStart) {
            drawShape(state.activeShape, state.shapeStart.x, state.shapeStart.y, x, y);
            state.shapeDrawing = false;
            state.shapeStart = null;
            saveUndoState();
          } else if (state.tool === "pen" || state.tool === "eraser") {
            saveUndoState();
          }
          state.drawing = false;
          state.prevX = null;
          state.prevY = null;
        }
        return;
      }

      // Single index finger pointing = DRAW
      if (fingerPointing) {
        cursorDot.classList.add("drawing");
        setStatus("drawing");

        if (state.tool === "pen" || state.tool === "eraser") {
          if (!state.drawing) {
            state.drawing = true;
            state.prevX = x;
            state.prevY = y;
          } else {
            drawLine(state.prevX, state.prevY, x, y);
            state.prevX = x;
            state.prevY = y;
          }
        } else if (state.tool === "sticker" && state.activeSticker) {
          if (!state.drawing) {
            state.drawing = true;
            placeSticker(state.activeSticker, x, y);
          }
        } else if (state.tool === "shape" && state.activeShape) {
          if (!state.shapeDrawing) {
            state.shapeDrawing = true;
            state.shapeStart = { x, y };
            state.drawing = true;
          }
        }
      } else {
        // Fist or unrecognized → stop drawing
        cursorDot.classList.remove("drawing");
        setStatus("idle");

        if (state.drawing) {
          if (state.tool === "shape" && state.shapeDrawing && state.shapeStart) {
            drawShape(state.activeShape, state.shapeStart.x, state.shapeStart.y, x, y);
            state.shapeDrawing = false;
            state.shapeStart = null;
            saveUndoState();
          } else if (state.tool === "pen" || state.tool === "eraser") {
            saveUndoState();
          }
          state.drawing = false;
          state.prevX = null;
          state.prevY = null;
        }
      }
    });

    // Start camera loop WITH frame-skip: don't send if still processing
    const processFrame = async () => {
      if (!state.processing && handsInstance) {
        state.processing = true;
        try {
          await handsInstance.send({ image: video });
        } catch (e) {
          state.processing = false;
        }
      }
      requestAnimationFrame(processFrame);
    };

    loadingStatus.textContent = "Starting…";

    // Give model a moment to load, then begin
    try {
      // Send one frame to trigger model loading
      state.processing = true;
      await handsInstance.send({ image: video });
      state.processing = false;
    } catch (e) {
      state.processing = false;
    }

    // Show app
    loadingScreen.classList.add("hidden");
    appEl.classList.remove("hidden");

    // Begin frame loop
    requestAnimationFrame(processFrame);
  }

  // ---- Cleanup on page unload to prevent system hang ----
  window.addEventListener("beforeunload", () => {
    if (handsInstance) {
      try { handsInstance.close(); } catch (e) { }
      handsInstance = null;
    }
    if (cameraStream) {
      cameraStream.getTracks().forEach(track => track.stop());
      cameraStream = null;
    }
  });

  // Also cleanup on visibility change (tab hidden)
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      // Pause processing when tab is hidden
      state.processing = true;
    } else {
      state.processing = false;
    }
  });

  // ---- Kick off ----
  initApp();
})();
