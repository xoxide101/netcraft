// FlowCraft Core: Tablet Studio Pro Tools (Procreate / Clip Studio / Ibis Paint UX)
// - Vertical Side-Edge Size & Opacity Sliders (right edge, auto-shown for drawing tools)
// - Active Color Swatch + Full Color Picker
// - Stacked Layers Panel (visibility + per-layer opacity + add layer)
// - 2-Finger Tap Undo / 3-Finger Tap Redo touch gestures

export function initProTools(ctx) {
  const {
    stage,
    getBrush,
    setBrush,
    getActiveColor,
    setActiveColor,
    getTool,
    setTool,
    getSheets,
    getActiveSheetId,
    setActiveSheet,
    toggleSheetVisibility,
    setSheetOpacity,
    addNewSheet,
    commitSheetToBoard,
    carrySheetToHolder,
    onUndo,
    onRedo,
    pushUndo,
    getSelectionItems,
    updateSelectionStyle,
    openColorsPanel,
    toastStatus,
  } = ctx;

  // 1. Right-Edge Procreate-style Brush Size & Opacity Sliders + Quick Tools
  const edge = document.getElementById('fc-edge-sliders');
  const sizeSlider = document.getElementById('fc-brush-size');
  const opSlider = document.getElementById('fc-brush-opacity');
  const sizeVal = document.getElementById('fc-size-val');
  const opVal = document.getElementById('fc-op-val');

  function syncSliders() {
    const b = getBrush();
    if (sizeSlider) sizeSlider.value = String(b.size);
    if (opSlider) opSlider.value = String(Math.round(b.opacity * 100));
    if (sizeVal) sizeVal.textContent = `${b.size}px`;
    if (opVal) opVal.textContent = `${Math.round(b.opacity * 100)}%`;
  }

  if (sizeSlider) {
    sizeSlider.addEventListener('input', () => {
      const size = Math.max(1, Math.min(48, Number(sizeSlider.value) || 3));
      setBrush({ size });
      syncSliders();
    });
  }
  if (opSlider) {
    opSlider.addEventListener('input', () => {
      const opacity = Math.max(0.05, Math.min(1, (Number(opSlider.value) || 100) / 100));
      setBrush({ opacity });
      syncSliders();
    });
  }

  // Quick edge buttons (Fill, Eyedropper, Lasso, Smudge) + collapse toggle
  const edgeToggle = document.getElementById('fc-edge-toggle');
  let edgeUserToggled = false;
  function setEdgeCollapsed(collapsed) {
    if (!edge || !edgeToggle) return;
    edge.classList.toggle('collapsed', collapsed);
    edgeToggle.setAttribute('aria-expanded', String(!collapsed));
    edgeToggle.textContent = collapsed ? '◀' : '▶';
    edgeToggle.title = collapsed ? 'Expand brush controls' : 'Minimize brush controls';
  }
  if (edge && edgeToggle) {
    edgeToggle.addEventListener('click', () => {
      edgeUserToggled = true;
      setEdgeCollapsed(!edge.classList.contains('collapsed'));
    });
    if (window.innerWidth <= 760) setEdgeCollapsed(true);
    window.addEventListener('resize', () => {
      if (!edgeUserToggled) setEdgeCollapsed(window.innerWidth <= 760);
    }, { passive: true });
  }
  if (edge) {
    for (const btn of edge.querySelectorAll('[data-edge-tool]')) {
      btn.addEventListener('click', () => {
        setTool(btn.dataset.edgeTool);
        syncToolButtons();
      });
    }
  }

  function syncToolButtons() {
    const cur = getTool();
    if (edge) {
      for (const btn of edge.querySelectorAll('[data-edge-tool]')) {
        const on = btn.dataset.edgeTool === cur;
        btn.classList.toggle('on', on);
        btn.setAttribute('aria-pressed', String(on));
      }
    }
  }

  // 2. Active Color Swatch + Native Full-Spectrum Color Wheel in Top-Right Header
  const colorChip = document.getElementById('fc-color-chip');
  const colorPicker = document.getElementById('fc-color-input');

  const edgeColorsBtn = document.getElementById('fc-edge-colors');
  if (edgeColorsBtn && openColorsPanel) {
    edgeColorsBtn.addEventListener('click', () => openColorsPanel());
  }

  function syncColor() {
    const hex = getActiveColor();
    if (colorChip) colorChip.style.background = hex;
    if (edgeColorsBtn) edgeColorsBtn.style.boxShadow = `inset 0 -3px 0 ${hex}`;
    if (colorPicker && /^#[0-9a-f]{6}$/i.test(hex)) colorPicker.value = hex;
  }

  if (colorChip && colorPicker) {
    colorChip.addEventListener('click', () => colorPicker.click());
    colorPicker.addEventListener('input', () => {
      setActiveColor(colorPicker.value);
      syncColor();
    });
  }

  // 3. Stacked Layers Panel (Visibility + Opacity + Add Layer)
  const layersBtn = document.getElementById('fc-layers-btn');
  const layersPop = document.getElementById('fc-layers-pop');
  const layersList = document.getElementById('fc-layers-list');
  const addLayerBtn = document.getElementById('fc-add-layer-btn');

  function renderLayers() {
    if (!layersList) return;
    const sheets = getSheets();
    const activeId = getActiveSheetId();
    layersList.innerHTML = '';
    // Render top-most layer first (standard drawing app order)
    for (let i = sheets.length - 1; i >= 0; i -= 1) {
      const s = sheets[i];
      const row = document.createElement('div');
      row.className = 'fc-layer-row' + (s.id === activeId ? ' on' : '');

      const nameBtn = document.createElement('button');
      nameBtn.type = 'button';
      nameBtn.className = 'fc-layer-name';
      nameBtn.textContent = s.name;
      nameBtn.addEventListener('click', () => {
        setActiveSheet(s.id);
        renderLayers();
      });

      const eyeBtn = document.createElement('button');
      eyeBtn.type = 'button';
      eyeBtn.className = 'fc-layer-eye';
      const shown = s.kind === 'board' ? true : Boolean(s.shown);
      eyeBtn.textContent = shown ? '👁' : '🚫';
      eyeBtn.disabled = s.kind === 'board';
      eyeBtn.title = shown ? 'Hide layer' : 'Show layer';
      eyeBtn.addEventListener('click', () => {
        toggleSheetVisibility(s.id);
        renderLayers();
      });

      const opWrap = document.createElement('div');
      opWrap.className = 'fc-layer-op';
      const opIn = document.createElement('input');
      opIn.type = 'range';
      opIn.min = '10';
      opIn.max = '100';
      opIn.value = String(Math.round((s.opacity ?? 1) * 100));
      opIn.setAttribute('aria-label', `${s.name} opacity`);
      const opLbl = document.createElement('span');
      opLbl.textContent = `${opIn.value}%`;
      opIn.addEventListener('input', () => {
        opLbl.textContent = `${opIn.value}%`;
        setSheetOpacity(s.id, Number(opIn.value) / 100);
      });
      opWrap.append(opIn, opLbl);

      row.append(nameBtn, eyeBtn, opWrap);
      if (s.kind !== 'board' && commitSheetToBoard && carrySheetToHolder) {
        const acts = document.createElement('div');
        acts.className = 'fc-layer-acts';
        const mk = (lbl, title, fn) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'fc-mini-pill';
          b.textContent = lbl;
          b.title = title;
          b.addEventListener('click', () => { fn(); renderLayers(); });
          return b;
        };
        acts.append(
          mk('Copy→Board', 'Copy all items on this sheet down to the Board (keeps overlay)', () => commitSheetToBoard(s.id, false)),
          mk('Move→Board', 'Move all items on this sheet down to the Board', () => commitSheetToBoard(s.id, true)),
          mk('⭐ Carry', 'Save this whole overlay sheet to Holder to use on other boards', () => carrySheetToHolder(s.id)),
        );
        row.append(acts);
      }
      layersList.appendChild(row);
    }
  }

  if (layersBtn && layersPop) {
    layersBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const willOpen = layersPop.hidden;
      layersPop.hidden = !willOpen;
      layersBtn.setAttribute('aria-expanded', String(willOpen));
      if (willOpen) renderLayers();
    });
    document.addEventListener('pointerdown', (ev) => {
      if (!layersPop.hidden && !ev.target.closest('#fc-layers-pop, #fc-layers-btn')) {
        layersPop.hidden = true;
        layersBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }
  if (addLayerBtn) {
    addLayerBtn.addEventListener('click', () => {
      addNewSheet();
      renderLayers();
    });
  }

  // 4. Adjustments / Transform Popover (Opacity, Rotation, Blur for selected items)
  const adjBtn = document.getElementById('fc-adjust-btn');
  const adjPop = document.getElementById('fc-adjust-pop');
  const adjOp = document.getElementById('fc-adj-opacity');
  const adjRot = document.getElementById('fc-adj-rotate');
  const adjBlur = document.getElementById('fc-adj-blur');
  const adjOpVal = document.getElementById('fc-adj-op-val');
  const adjRotVal = document.getElementById('fc-adj-rot-val');
  const adjBlurVal = document.getElementById('fc-adj-blur-val');

  function syncAdjustments() {
    const items = getSelectionItems();
    const first = items[0];
    if (!first) return;
    const op = Math.round((first.opacity ?? 1) * 100);
    const rot = Math.round(Number(first.angle) || 0);
    const blur = Math.round(Number(first.blur) || 0);
    if (adjOp) adjOp.value = String(op);
    if (adjRot) adjRot.value = String(rot);
    if (adjBlur) adjBlur.value = String(blur);
    if (adjOpVal) adjOpVal.textContent = `${op}%`;
    if (adjRotVal) adjRotVal.textContent = `${rot}°`;
    if (adjBlurVal) adjBlurVal.textContent = `${blur}px`;
  }

  if (adjBtn && adjPop) {
    adjBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const willOpen = adjPop.hidden;
      adjPop.hidden = !willOpen;
      adjBtn.setAttribute('aria-expanded', String(willOpen));
      if (willOpen) syncAdjustments();
    });
    document.addEventListener('pointerdown', (ev) => {
      if (!adjPop.hidden && !ev.target.closest('#fc-adjust-pop, #fc-adjust-btn')) {
        adjPop.hidden = true;
        adjBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }
  const markAdjustUndo = () => { if (pushUndo) pushUndo(); };
  if (adjOp) {
    adjOp.addEventListener('pointerdown', markAdjustUndo);
    adjOp.addEventListener('input', () => {
      if (adjOpVal) adjOpVal.textContent = `${adjOp.value}%`;
      updateSelectionStyle({ opacity: Number(adjOp.value) / 100 });
    });
  }
  if (adjRot) {
    adjRot.addEventListener('pointerdown', markAdjustUndo);
    adjRot.addEventListener('input', () => {
      if (adjRotVal) adjRotVal.textContent = `${adjRot.value}°`;
      updateSelectionStyle({ angle: Number(adjRot.value) });
    });
  }
  if (adjBlur) {
    adjBlur.addEventListener('pointerdown', markAdjustUndo);
    adjBlur.addEventListener('input', () => {
      if (adjBlurVal) adjBlurVal.textContent = `${adjBlur.value}px`;
      updateSelectionStyle({ blur: Number(adjBlur.value) });
    });
  }

  // 5. Two-Finger Tap = Undo / Three-Finger Tap = Redo (Touchscreens)
  if (stage) {
    let tapStart = 0;
    let maxTouches = 0;
    let moved = false;
    stage.addEventListener('touchstart', (ev) => {
      if (ev.touches.length === 1) {
        tapStart = Date.now();
        maxTouches = 1;
        moved = false;
      } else {
        maxTouches = Math.max(maxTouches, ev.touches.length);
      }
    }, { passive: true });
    stage.addEventListener('touchmove', () => {
      moved = true;
    }, { passive: true });
    stage.addEventListener('touchend', (ev) => {
      if (ev.touches.length !== 0) return;
      const dt = Date.now() - tapStart;
      if (!moved && dt < 280) {
        if (maxTouches === 2) {
          onUndo();
          toastStatus('Two-finger tap: Undone.');
        } else if (maxTouches === 3) {
          onRedo();
          toastStatus('Three-finger tap: Redone.');
        }
      }
      maxTouches = 0;
    }, { passive: true });
  }

  syncSliders();
  syncColor();
  syncToolButtons();

  return {
    syncSliders,
    syncColor,
    syncToolButtons,
    renderLayers,
    syncAdjustments,
  };
}
