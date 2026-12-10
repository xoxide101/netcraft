// FlowCraft Core: Unified Touch-Friendly Studio Dock
// Organizes Shapes, Papers & Materials (Post-its, Index Cards, Tracing Paper, Clear Film),
// Pens & Eraser, Lines & Connectors, and the Custom Shape Holder into one tactile Fabric drawer
// designed for tablets, flip phones, and desktop mouse/keyboard.

const HOLDER_KEY = 'flowcraft.holder.v1';

function loadHolder() {
  try {
    const raw = localStorage.getItem(HOLDER_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

function saveHolder(list) {
  try {
    localStorage.setItem(HOLDER_KEY, JSON.stringify(list));
  } catch (e) {}
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

export function initStudioDock(ctx) {
  const {
    dock,
    headerTabsEl,
    titleEl,
    bodyEl,
    toggleBtn,
    SHAPE_PACKS,
    PALETTE,
    INKS,
    stencilPreview,
    beginStencilDrag,
    addFlow,
    addMaterial,
    setTool,
    setNoteColor,
    setPenConfig,
    setRuleConfig,
    styleLinks,
    bundleSelection,
    removeBundleFromBoard,
    stampHolderBundle,
    openHolderMenu,
    toastStatus,
  } = ctx;

  if (!dock || !bodyEl) return null;

  const TAB_TITLES = {
    shapes: '🔷 Shapes',
    papers: '📄 Papers & Materials',
    pens: '✏️ Pens & Tools',
    colors: '🎨 Studio Colors (32)',
    lines: '↗ Lines & Links',
    holder: '⭐ Custom Holder',
  };

  let activeTab = 'shapes';
  let isOpen = true;
  let activePack = 'all';
  let searchQ = '';
  let curPen = 'pen';
  let curInk = 'ink';
  let curRuleStyle = 'straight';
  let curRuleWidth = 2.6;
  let holder = loadHolder();

  const TAB_ICONS = {
    shapes: '🔷',
    papers: '📄',
    pens: '✏️',
    colors: '🎨',
    lines: '↗',
    holder: '⭐',
  };

  function syncHeader() {
    dock.hidden = false;
    dock.classList.toggle('collapsed', !isOpen);
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-expanded', String(isOpen));
      toggleBtn.title = isOpen ? 'Minimize Studio panel to left edge' : 'Expand Studio panel';
      toggleBtn.innerHTML = isOpen
        ? '◀'
        : `<span class="fc-exp-ico">${TAB_ICONS[activeTab] || '🔷'}</span><span class="fc-exp-arr">▶</span>`;
    }
    if (titleEl) {
      const count = activeTab === 'holder' && holder.length ? ` (${holder.length})` : '';
      titleEl.textContent = (TAB_TITLES[activeTab] || 'Studio') + count;
    }
    if (headerTabsEl) {
      for (const btn of headerTabsEl.querySelectorAll('[data-dock-tab]')) {
        const id = btn.dataset.dockTab;
        const active = isOpen && id === activeTab;
        btn.classList.toggle('on', active);
        btn.setAttribute('aria-pressed', String(active));
        if (id === 'holder') {
          const lbl = btn.querySelector('.tool-label');
          if (lbl) lbl.textContent = holder.length ? `Holder (${holder.length})` : 'Holder';
          btn.setAttribute('aria-label', holder.length ? `Custom Shape Holder (${holder.length})` : 'Custom Shape Holder');
        }
      }
    }
  }

  function renderTabs() {
    syncHeader();
  }

  if (headerTabsEl) {
    for (const btn of headerTabsEl.querySelectorAll('[data-dock-tab]')) {
      btn.addEventListener('click', () => {
        const id = btn.dataset.dockTab;
        if (isOpen && activeTab === id) {
          isOpen = false;
          syncHeader();
          return;
        }
        activeTab = id;
        isOpen = true;
        syncHeader();
        renderBody();
      });
    }
  }

  function renderShapesTab() {
    bodyEl.innerHTML = '';
    const searchWrap = document.createElement('div');
    searchWrap.className = 'fc-dock-search-row';
    const inp = document.createElement('input');
    inp.type = 'search';
    inp.id = 'fc-dock-search';
    const totalShapes = SHAPE_PACKS.reduce((n, p) => n + p.shapes.length, 0);
    inp.placeholder = `Search ${totalShapes} shapes…`;
    inp.value = searchQ;
    inp.setAttribute('aria-label', 'Filter shapes');
    searchWrap.appendChild(inp);

    const packRow = document.createElement('div');
    packRow.className = 'fc-dock-tabs';
    const grid = document.createElement('div');
    grid.className = 'fc-dock-grid';
    grid.id = 'fc-dock-grid';

    const drawGrid = () => {
      const q = searchQ.trim().toLowerCase();
      const packs = activePack === 'all' ? SHAPE_PACKS : SHAPE_PACKS.filter((p) => p.id === activePack);
      grid.innerHTML = '';
      for (const pack of packs) {
        for (const [id, name] of pack.shapes) {
          if (q && !name.toLowerCase().includes(q) && !pack.name.toLowerCase().includes(q)) continue;
          const tile = document.createElement('button');
          tile.type = 'button';
          tile.className = 'fc-dock-tile';
          tile.title = `${name} (${pack.name}) — tap or drag onto board`;
          tile.innerHTML = `${stencilPreview(id, 46, 28)}<span>${esc(name)}</span>`;
          tile.addEventListener('pointerdown', (ev) => {
            if (ev.button === 0) beginStencilDrag(ev, id);
          });
          tile.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter' || ev.key === ' ') {
              ev.preventDefault();
              addFlow(id);
            }
          });
          grid.appendChild(tile);
        }
      }
    };

    const packList = [{ id: 'all', name: 'All' }, ...SHAPE_PACKS];
    for (const p of packList) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'fc-pack-tab' + (p.id === activePack ? ' on' : '');
      b.textContent = p.name.replace(' & Infra', '').replace(' & Arch', '').replace(' & Basic', '');
      b.addEventListener('click', () => {
        activePack = p.id;
        for (const el of packRow.children) el.classList.toggle('on', el === b);
        drawGrid();
      });
      packRow.appendChild(b);
    }
    inp.addEventListener('input', () => {
      searchQ = inp.value;
      drawGrid();
    });

    bodyEl.append(searchWrap, packRow, grid);
    drawGrid();
  }

  function renderPapersTab() {
    bodyEl.innerHTML = '';

    // Section 1: Movable Materials (Tracing Paper, Clear Film, Index Card, Frame, Text)
    const secMat = document.createElement('div');
    secMat.className = 'fc-sec';
    secMat.innerHTML = '<div class="fc-sec-title">Materials &amp; Cards</div>';
    const matGrid = document.createElement('div');
    matGrid.className = 'fc-dock-grid';

    const materials = [
      { kind: 'tracing', name: 'Tracing Paper', sub: 'Rippable / Trimmable', cls: 'mat-tracing' },
      { kind: 'film', name: 'Clear Film', sub: 'Acetate Overlay', cls: 'mat-film' },
      { kind: 'indexCard', name: 'Index Card', sub: 'Ruled 3×5 Card', cls: 'mat-index' },
      { kind: 'punched3', name: '3-Hole Paper', sub: 'US Letter · Ruled', cls: 'mat-punched3' },
      { kind: 'punched2', name: '2-Hole Paper', sub: 'A4 · Top Punch', cls: 'mat-punched2' },
      { kind: 'legalPad', name: 'Legal Pad', sub: 'Yellow · Ruled', cls: 'mat-legal' },
      { kind: 'graph', name: 'Graph Paper', sub: '1 cm Squares', cls: 'mat-graph' },
      { kind: 'binder', name: 'Ring Binder', sub: 'Book binder · Lined', cls: 'mat-binder' },
      { kind: 'spiralNotebook', name: 'Spiral Notebook', sub: 'Wire bound · Lined', cls: 'mat-spiral' },
      { kind: 'fileFolder', name: 'File Folder', sub: 'Manila · Holds items', cls: 'mat-folder' },
      { kind: 'tablet', name: 'Tablet 11″', sub: 'iPad / Galaxy Tab', cls: 'mat-tablet' },
      { kind: 'paperStack', name: 'Paper Stack', sub: 'Plain sheets', cls: 'mat-paper' },
      { kind: 'notepadStack', name: 'Notepad Stack', sub: 'White pads', cls: 'mat-notepad' },
      { kind: 'binderStack', name: 'Binder Stack', sub: 'Binders on a shelf', cls: 'mat-binders' },
      { kind: 'frame', name: 'Group Frame', sub: 'Container Box', cls: 'mat-frame' },
      { kind: 'text', name: 'Board Text', sub: 'Write Anywhere (W)', cls: 'mat-text' },
    ];
    for (const m of materials) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `fc-dock-tile fc-mat-tile ${m.cls}`;
      btn.innerHTML = `<span class="fc-mat-swatch ${m.cls}"></span><span>${esc(m.name)}</span><small>${esc(m.sub)}</small>`;
      btn.addEventListener('click', () => addMaterial(m.kind));
      matGrid.appendChild(btn);
    }
    secMat.appendChild(matGrid);

    // Section 2: Post-it Sticky Notes (tactile color cards)
    const secNotes = document.createElement('div');
    secNotes.className = 'fc-sec';
    secNotes.innerHTML = '<div class="fc-sec-title">Post-it Sticky Notes (Tap to Place)</div>';
    const noteGrid = document.createElement('div');
    noteGrid.className = 'fc-swatch-grid';

    for (const pal of PALETTE.slice(0, 12)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fc-note-swatch';
      btn.style.background = pal.bg;
      btn.style.color = pal.ink;
      btn.title = `Place ${pal.name} Post-it note`;
      btn.textContent = pal.name;
      btn.addEventListener('click', () => {
        setNoteColor(pal.id);
        addMaterial('note', pal.id);
      });
      noteGrid.appendChild(btn);
    }
    secNotes.appendChild(noteGrid);

    const tip = document.createElement('p');
    tip.className = 'fc-dock-tip';
    tip.textContent = 'Tip: Select any Tracing Paper or Clear Film on the board to Rip / Trim it, resize it, or save it to ⭐ Holder.';

    bodyEl.append(secMat, secNotes, tip);
  }

  function renderPensTab() {
    bodyEl.innerHTML = '';

    // Section 1: Tips & Eraser
    const secTips = document.createElement('div');
    secTips.className = 'fc-sec';
    secTips.innerHTML = '<div class="fc-sec-title">Drawing Tools</div>';
    const tipGrid = document.createElement('div');
    tipGrid.className = 'fc-dock-grid';

    const tips = [
      { id: 'pen', name: 'Pen', w: 3, op: 1 },
      { id: 'marker', name: 'Marker', w: 6, op: 0.85 },
      { id: 'finetip', name: 'Fine Tip', w: 1.5, op: 1 },
      { id: 'highlighter', name: 'Highlighter', w: 14, op: 0.35 },
      { id: 'smudge', name: 'Smudge / Blend', ico: '💧', special: 'smudge' },
      { id: 'fill', name: 'Fill Bucket', ico: '🪣', special: 'fill' },
      { id: 'eyedropper', name: 'Eyedropper', ico: '💉', special: 'eyedropper' },
      { id: 'lasso', name: 'Lasso Select', ico: '➰', special: 'lasso' },
      { id: 'eraser', name: 'Eraser (E)', ico: '🧼', special: 'eraser' },
    ];
    for (const t of tips) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fc-dock-tile' + (curPen === t.id ? ' on' : '');
      if (t.special) {
        btn.innerHTML = `<span class="fc-pen-ico">${t.ico}</span><span>${t.name}</span>`;
        btn.addEventListener('click', () => {
          curPen = t.id;
          setTool(t.special);
          renderPensTab();
        });
      } else {
        btn.innerHTML = `<svg viewBox="0 0 60 20" width="52" height="18" aria-hidden="true"><path d="M5 14 Q 20 4 35 12 T 55 8" fill="none" stroke="currentColor" stroke-width="${t.w}" stroke-linecap="round" opacity="${t.op}"/></svg><span>${t.name}</span>`;
        btn.addEventListener('click', () => {
          curPen = t.id;
          setPenConfig({ penType: t.id, inkColor: curInk });
          setTool('pen');
          renderPensTab();
        });
      }
      tipGrid.appendChild(btn);
    }
    secTips.appendChild(tipGrid);
    bodyEl.append(secTips);
  }

  function renderColorsTab() {
    bodyEl.innerHTML = '';
    const secInks = document.createElement('div');
    secInks.className = 'fc-sec';
    secInks.innerHTML = '<div class="fc-sec-title">32 Studio Colours</div>';
    const inkRow = document.createElement('div');
    inkRow.className = 'fc-ink-row';
    for (const ink of INKS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fc-ink-dot' + (curInk === ink.id ? ' on' : '');
      btn.style.background = ink.color;
      btn.title = `${ink.name} (${ink.color})`;
      btn.setAttribute('aria-label', ink.name);
      btn.addEventListener('click', () => {
        curInk = ink.id;
        setPenConfig({ inkColor: curInk });
        renderColorsTab();
        toastStatus(`Active colour: ${ink.name}`);
      });
      inkRow.appendChild(btn);
    }
    secInks.appendChild(inkRow);

    const wheelBtn = document.createElement('button');
    wheelBtn.type = 'button';
    wheelBtn.className = 'fc-action-btn';
    wheelBtn.textContent = '🌈 Custom Colour Wheel…';
    wheelBtn.addEventListener('click', () => {
      const picker = document.getElementById('fc-color-input');
      if (picker) picker.click();
    });

    bodyEl.append(secInks, wheelBtn);
  }

  function renderLinesTab() {
    bodyEl.innerHTML = '';

    // Section 1: Smart Connectors
    const secConn = document.createElement('div');
    secConn.className = 'fc-sec';
    secConn.innerHTML = '<div class="fc-sec-title">Visio Connectors</div>';
    const connBtn = document.createElement('button');
    connBtn.type = 'button';
    connBtn.className = 'fc-action-btn primary';
    connBtn.textContent = '🔗 Draw Connector (L)';
    connBtn.addEventListener('click', () => setTool('link'));
    secConn.appendChild(connBtn);

    const styleRow = document.createElement('div');
    styleRow.className = 'fc-pill-row';
    [
      ['Ortho', { line: 'orthogonal' }],
      ['Curve', { line: 'curve' }],
      ['Straight', { line: 'straight' }],
      ['→ One', { ends: 'one' }],
      ['↔ Both', { ends: 'both' }],
      ['• Dot', { ends: 'dot' }],
      ['Solid', { dash: 'solid' }],
      ['Dashed', { dash: 'dashed' }],
      ['Dotted', { dash: 'dotted' }],
      ['No line', { dash: 'none' }],
    ].forEach(([lbl, patch]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'fc-mini-pill';
      b.textContent = lbl;
      b.addEventListener('click', () => styleLinks(patch));
      styleRow.appendChild(b);
    });
    secConn.appendChild(styleRow);

    // A connector can be nothing but its symbol. These write the label at the
    // middle point; the label sizes below make it big enough to read across the
    // board, and "No line" hides the line so only the symbol joins the two.
    const labelTitle = document.createElement('div');
    labelTitle.className = 'fc-sec-title';
    labelTitle.textContent = 'Link label & symbols';
    secConn.appendChild(labelTitle);

    const labelRow = document.createElement('div');
    labelRow.className = 'fc-pill-row';
    [['A S', 11], ['A M', 16], ['A L', 24], ['A XL', 36]].forEach(([lbl, labelSize]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'fc-mini-pill';
      b.textContent = lbl;
      b.title = `Label size ${labelSize}px`;
      b.addEventListener('click', () => styleLinks({ labelSize }));
      labelRow.appendChild(b);
    });
    secConn.appendChild(labelRow);

    const symRow = document.createElement('div');
    symRow.className = 'fc-pill-row';
    ['✓', '✗', '?', '!', '⚡', '★', '⚙', '🔒', '✉', '☎', '⏱', '⇄', '∞', '→'].forEach((sym) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'fc-mini-pill';
      b.textContent = sym;
      b.title = `Label the selected link ${sym}`;
      b.addEventListener('click', () => styleLinks({ label: sym }));
      symRow.appendChild(b);
    });
    secConn.appendChild(symRow);

    const symHint = document.createElement('p');
    symHint.className = 'fc-dock-tip';
    symHint.textContent = 'Select a connector, then pick a symbol and a size. “No line” leaves only the symbol at the middle, so two things can be joined without a visible line. Double-click a connector to type any label.';
    secConn.appendChild(symHint);

    // Section 2: Drawn Lines (point-to-point)
    const secRule = document.createElement('div');
    secRule.className = 'fc-sec';
    secRule.innerHTML = '<div class="fc-sec-title">Drawn Lines</div>';
    const ruleGrid = document.createElement('div');
    ruleGrid.className = 'fc-dock-grid';
    [
      ['straight', 'Straight', 'M4 18 54 4'],
      ['elbow', 'Elbow', 'M4 18h24V4h26'],
      ['round', 'Flowing', 'M4 17c10 0 13-12 25-12s15 10 25 4'],
      ['squiggle', 'Squiggle', 'M4 16c7-8 10 6 17-2s10 5 17-2 9 3 16-6'],
    ].forEach(([id, lbl, d]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fc-dock-tile' + (curRuleStyle === id ? ' on' : '');
      btn.innerHTML = `<svg viewBox="0 0 58 22" width="50" height="18" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg><span>${lbl}</span>`;
      btn.addEventListener('click', () => {
        curRuleStyle = id;
        setRuleConfig({ style: id, width: curRuleWidth });
        setTool('rule');
        renderLinesTab();
      });
      ruleGrid.appendChild(btn);
    });
    secRule.appendChild(ruleGrid);

    const wRow = document.createElement('div');
    wRow.className = 'fc-pill-row';
    [
      ['Thin', 1.6],
      ['Regular', 2.6],
      ['Bold', 4.6],
    ].forEach(([lbl, w]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'fc-mini-pill' + (curRuleWidth === w ? ' on' : '');
      b.textContent = lbl;
      b.addEventListener('click', () => {
        curRuleWidth = w;
        setRuleConfig({ style: curRuleStyle, width: w });
        setTool('rule');
        renderLinesTab();
      });
      wRow.appendChild(b);
    });
    secRule.appendChild(wRow);

    bodyEl.append(secConn, secRule);
  }

  function saveSelectionToHolder(move = false) {
    const bundle = bundleSelection();
    if (!bundle || !bundle.items.length) {
      toastStatus('Select a shape, note, or group first to put it in your Holder.');
      return false;
    }
    const entry = {
      id: 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      name: bundle.name,
      count: bundle.items.length,
      items: bundle.items,
    };
    holder.unshift(entry);
    if (holder.length > 30) holder.pop();
    saveHolder(holder);
    if (move && removeBundleFromBoard) {
      removeBundleFromBoard(bundle.rawIds);
    }
    activeTab = 'holder';
    isOpen = true;
    syncHeader();
    renderBody();
    const verb = move ? 'Moved' : 'Copied';
    const what = bundle.items.length > 1 ? `group “${entry.name}” (${bundle.items.length} items)` : `“${entry.name}”`;
    toastStatus(`${verb} ${what} to Holder.`);
    return true;
  }

  function normalizeEntryItems(entry) {
    if (Array.isArray(entry.items) && entry.items.length) return entry.items;
    if (entry.item) return [entry.item];
    return [];
  }

  function pullFromHolder(entryId, { move = false, at = null } = {}) {
    const idx = entryId ? holder.findIndex((x) => x.id === entryId) : 0;
    if (idx < 0 || !holder[idx]) {
      toastStatus('Holder is empty.');
      return false;
    }
    const entry = holder[idx];
    const items = normalizeEntryItems(entry);
    if (!items.length) return false;
    stampHolderBundle({ ...entry, items }, at);
    if (move) {
      holder.splice(idx, 1);
      saveHolder(holder);
      syncHeader();
      if (activeTab === 'holder') renderBody();
      toastStatus(`Moved “${entry.name}” from Holder to board.`);
    } else {
      toastStatus(`Copied “${entry.name}” from Holder to board.`);
    }
    return true;
  }

  function removeHolderEntry(entryId) {
    holder = holder.filter((x) => x.id !== entryId);
    saveHolder(holder);
    syncHeader();
    if (activeTab === 'holder') renderBody();
  }

  function renderHolderTab() {
    bodyEl.innerHTML = '';
    const actRow = document.createElement('div');
    actRow.className = 'fc-holder-actions';
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'fc-action-btn primary';
    copyBtn.textContent = '📋 Copy to Holder';
    copyBtn.title = 'Save a reusable copy of selected shape(s) or group to Holder';
    copyBtn.addEventListener('click', () => saveSelectionToHolder(false));

    const moveBtn = document.createElement('button');
    moveBtn.type = 'button';
    moveBtn.className = 'fc-action-btn';
    moveBtn.textContent = '📦 Move to Holder';
    moveBtn.title = 'Move selected shape(s) or group off this board into Holder';
    moveBtn.addEventListener('click', () => saveSelectionToHolder(true));

    actRow.append(copyBtn, moveBtn);
    bodyEl.appendChild(actRow);

    if (!holder.length) {
      const empty = document.createElement('p');
      empty.className = 'fc-dock-tip';
      empty.textContent = 'Select any shape, Post-it, Tracing Paper, or Group — Copy or Move it here, switch sheets or boards, and tap (copy) or ↗ (move) to pull it back!';
      bodyEl.appendChild(empty);
      return;
    }

    const grid = document.createElement('div');
    grid.className = 'fc-dock-grid';
    for (const entry of holder) {
      const items = normalizeEntryItems(entry);
      const lead = items[0] || {};
      const wrap = document.createElement('div');
      wrap.className = 'fc-holder-wrap';
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'fc-dock-tile';
      tile.title = `Tap to COPY “${entry.name}” (${items.length} item${items.length > 1 ? 's' : ''}) onto this board · Right-click for Move/Copy options`;

      let preview = '<span class="fc-mat-swatch mat-frame"></span>';
      if (items.length > 1) preview = `<span class="fc-mat-swatch mat-group">${items.length}×</span>`;
      else if (lead.material === 'tracing') preview = '<span class="fc-mat-swatch mat-tracing"></span>';
      else if (lead.material === 'film') preview = '<span class="fc-mat-swatch mat-film"></span>';
      else if (lead.material === 'indexCard') preview = '<span class="fc-mat-swatch mat-index"></span>';
      else if (lead.material === 'punched3') preview = '<span class="fc-mat-swatch mat-punched3"></span>';
      else if (lead.material === 'punched2') preview = '<span class="fc-mat-swatch mat-punched2"></span>';
      else if (lead.material === 'legalPad') preview = '<span class="fc-mat-swatch mat-legal"></span>';
      else if (lead.material === 'graph') preview = '<span class="fc-mat-swatch mat-graph"></span>';
      else if (lead.material === 'binder') preview = '<span class="fc-mat-swatch mat-binder"></span>';
      else if (lead.material === 'spiralNotebook') preview = '<span class="fc-mat-swatch mat-spiral"></span>';
      else if (lead.material === 'tablet') preview = '<span class="fc-mat-swatch mat-tablet"></span>';
      else if (lead.material === 'paperStack') preview = '<span class="fc-mat-swatch mat-paper"></span>';
      else if (lead.material === 'notepadStack') preview = '<span class="fc-mat-swatch mat-notepad"></span>';
      else if (lead.material === 'binderStack') preview = '<span class="fc-mat-swatch mat-binders"></span>';
      else if (lead.shape) preview = stencilPreview(lead.shape, 46, 28);
      else if (lead.type === 'note') {
        const pal = PALETTE.find((p) => p.id === lead.color) || PALETTE[0];
        preview = `<span class="fc-mat-swatch" style="background:${pal.bg}"></span>`;
      }
      tile.innerHTML = `${preview}<span>${esc(entry.name)}</span>`;
      tile.addEventListener('click', () => pullFromHolder(entry.id, { move: false }));
      tile.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (openHolderMenu) {
          openHolderMenu(ev.clientX, ev.clientY, [
            [
              { label: `Copy “${entry.name}” to board`, action: () => pullFromHolder(entry.id, { move: false }) },
              { label: `Move “${entry.name}” to board`, action: () => pullFromHolder(entry.id, { move: true }) },
            ],
            [
              { label: 'Remove from Holder', action: () => removeHolderEntry(entry.id) },
            ],
          ], entry.name);
        }
      });

      const moveOut = document.createElement('button');
      moveOut.type = 'button';
      moveOut.className = 'fc-holder-move';
      moveOut.title = 'Move to board (and remove from Holder)';
      moveOut.textContent = '↗';
      moveOut.addEventListener('click', (ev) => {
        ev.stopPropagation();
        pullFromHolder(entry.id, { move: true });
      });

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'fc-holder-del';
      del.title = 'Remove from Holder';
      del.textContent = '×';
      del.addEventListener('click', (ev) => {
        ev.stopPropagation();
        removeHolderEntry(entry.id);
      });
      wrap.append(tile, moveOut, del);
      grid.appendChild(wrap);
    }
    bodyEl.appendChild(grid);
  }

  function renderBody() {
    if (activeTab === 'shapes') renderShapesTab();
    else if (activeTab === 'papers') renderPapersTab();
    else if (activeTab === 'pens') renderPensTab();
    else if (activeTab === 'colors') renderColorsTab();
    else if (activeTab === 'lines') renderLinesTab();
    else if (activeTab === 'holder') renderHolderTab();
  }

  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      isOpen = !isOpen;
      if (!isOpen) {
        delete dock.dataset.floating;
        dock.style.removeProperty('--fc-dock-left');
        dock.style.removeProperty('--fc-dock-top');
      }
      syncHeader();
    });
  }

  // Draggable floating panel via center ✥ button or header (click ✥ without dragging to re-snap to Center-Left)
  const head = dock.querySelector('.fc-dock-head');
  const dragBtn = dock.querySelector('#fc-dock-drag');
  if (head) {
    let dragDock = null;
    const resetDockPos = () => {
      delete dock.dataset.floating;
      dock.style.removeProperty('--fc-dock-left');
      dock.style.removeProperty('--fc-dock-top');
      if (dragBtn) dragBtn.title = 'Drag to move panel · Click to re-snap to Center-Left';
    };
    const clampDock = () => {
      if (window.innerWidth <= 640) {
        resetDockPos();
        return;
      }
      if (!dock.dataset.floating) return;
      const parent = dock.parentElement;
      if (!parent) return;
      const pr = parent.getBoundingClientRect();
      const dr = dock.getBoundingClientRect();
      const maxL = Math.max(8, pr.width - dr.width - 8);
      const maxT = Math.max(8, pr.height - dr.height - 8);
      const curL = parseFloat(dock.style.getPropertyValue('--fc-dock-left')) || 10;
      const curT = parseFloat(dock.style.getPropertyValue('--fc-dock-top')) || 10;
      dock.style.setProperty('--fc-dock-left', `${Math.round(Math.max(8, Math.min(maxL, curL)))}px`);
      dock.style.setProperty('--fc-dock-top', `${Math.round(Math.max(8, Math.min(maxT, curT)))}px`);
    };

    const startDrag = (ev) => {
      if (ev.target.closest('#fc-dock-toggle, input') || window.innerWidth <= 640) return;
      ev.preventDefault();
      const pr = dock.parentElement.getBoundingClientRect();
      const dr = dock.getBoundingClientRect();
      dragDock = {
        startX: ev.clientX,
        startY: ev.clientY,
        dx: ev.clientX - dr.left,
        dy: ev.clientY - dr.top,
        pr,
        w: dr.width,
        h: dr.height,
        moved: false,
        fromBtn: Boolean(ev.target.closest('#fc-dock-drag')),
      };
      head.setPointerCapture?.(ev.pointerId);
    };

    head.addEventListener('pointerdown', startDrag);
    head.addEventListener('pointermove', (ev) => {
      if (!dragDock) return;
      if (!dragDock.moved && Math.hypot(ev.clientX - dragDock.startX, ev.clientY - dragDock.startY) > 4) {
        dragDock.moved = true;
        dock.dataset.floating = '1';
      }
      if (!dragDock.moved) return;
      const l = Math.max(8, Math.min(dragDock.pr.width - dragDock.w - 8, ev.clientX - dragDock.pr.left - dragDock.dx));
      const t = Math.max(8, Math.min(dragDock.pr.height - dragDock.h - 8, ev.clientY - dragDock.pr.top - dragDock.dy));
      dock.style.setProperty('--fc-dock-left', `${Math.round(l)}px`);
      dock.style.setProperty('--fc-dock-top', `${Math.round(t)}px`);
    });
    const endDockDrag = () => {
      if (!dragDock) return;
      const wasClickOnDragBtn = dragDock.fromBtn && !dragDock.moved;
      dragDock = null;
      if (wasClickOnDragBtn) {
        resetDockPos();
        toastStatus('Studio panel snapped back to Center-Left.');
      }
    };
    head.addEventListener('pointerup', endDockDrag);
    head.addEventListener('pointercancel', endDockDrag);
    head.addEventListener('dblclick', (ev) => {
      if (ev.target.closest('#fc-dock-toggle, input')) return;
      resetDockPos();
    });
    window.addEventListener('resize', clampDock);
    if (typeof ResizeObserver !== 'undefined' && dock.parentElement) {
      new ResizeObserver(clampDock).observe(dock.parentElement);
    }
  }

  renderTabs();
  renderBody();

  return {
    saveSelectedToHolder: () => saveSelectionToHolder(false),
    copyToHolder: () => saveSelectionToHolder(false),
    moveToHolder: () => saveSelectionToHolder(true),
    pullFromHolder,
    getEntries: () => holder.slice(),
    openTab(id) {
      activeTab = id;
      isOpen = true;
      syncHeader();
      renderBody();
    },
  };
}
