// FlowCraft Visio Studio Shell:
// Authentic Microsoft Visio / Office Fluent Ribbon (crisp SVG Office icons, zero emojis),
// Shape Styles gallery, Font controls, Live Rulers, Page Sheet Frame, Right Format/Data/Minimap Pane,
// 6 Visio Themes, 5 Templates, Cycle-Safe Auto-Layout, Process Validator, AutoConnect, and Real .vsdx Export.

import {
  VISIO_THEMES,
  PAGE_SIZES,
  TEMPLATE_CATALOG,
  makeTemplateItems,
  autoLayoutItems,
  validateDiagram,
} from './themes-templates.js?v=3';
import { exportVsdxBytes } from './vsdx-export.js?v=1';
import {
  MM_STATUSES,
  DEFAULT_SMART_RULES,
  ensureMM,
  buildTopicTree,
  addSubtopic,
  addSiblingTopic,
  createBoundaryForBranch,
  layoutMindMap,
  computeTaskRollups,
  applySmartRules,
  makeMindMapTemplate,
  exportOpml,
  parseOpml,
  exportMarkdownOutline,
  parseMarkdownOutline,
  exportHtml5Interactive,
} from './mindmap-engine.js?v=2';
import {
  addYesNoBranch,
  findEntryNode,
  getOutgoingChoices,
  makeLogicTemplate,
} from './logic-engine.js?v=1';
import {
  evaluateBoardLogic,
  makeFormulaLogicTemplate,
  buildTruthTable,
} from '../core/logic.js?v=2';
import {
  buildGroupExplorerModel,
  createGroupAroundItems,
  ungroupContainer,
  itemLabel,
} from '../core/groups.js?v=1';

// Crisp monochrome Microsoft Office Fluent SVG icon paths (20x20 viewBox)
const ICO = {
  pointer: '<path d="M5 3l10 6.5-4.3 1.1-2.2 4.4z"/>',
  connector: '<path d="M4 5h5v10h7"/><path d="M13.5 12.5L16 15l-2.5 2.5"/>',
  text: '<path d="M4 5h12M10 5v11M7 16h6"/>',
  rect: '<rect x="3.5" y="5" width="13" height="10" rx="1.5"/>',
  line: '<path d="M4 16L16 4"/><circle cx="4" cy="16" r="1.4"/><circle cx="16" cy="4" r="1.4"/>',
  pen: '<path d="M4 16l1.4-4.2 7.2-7.2 2.8 2.8-7.2 7.2z"/>',
  fill: '<path d="M4 11l6-6 5 5-6 6z"/><path d="M15.5 12.5c1 1.3 1.5 2.2 1.5 3a1.5 1.5 0 0 1-3 0c0-.8.5-1.7 1.5-3z"/>',
  pan: '<path d="M7 10V5.5a1 1 0 0 1 2 0V9M9 9V4.8a1 1 0 0 1 2 0V9M11 9V6a1 1 0 0 1 2 0v5c0 3-1.7 5-4.4 5-1.8 0-3-1-4-2.5l-1-1.7a1 1 0 0 1 1.7-1.1l1.2 1.3"/>',
  undo: '<path d="M7.5 4.5L3.5 8.5l4 4"/><path d="M4 8.5h7a4.5 4.5 0 0 1 4.5 4.5v2"/>',
  redo: '<path d="M12.5 4.5l4 4-4 4"/><path d="M16 8.5H9A4.5 4.5 0 0 0 4.5 13v2"/>',
  dup: '<rect x="3.5" y="3.5" width="8.5" height="8.5" rx="1"/><rect x="8" y="8" width="8.5" height="8.5" rx="1"/>',
  del: '<path d="M4.5 6h11M8 6V4h4v2M6 6l.8 10h6.4L14 6"/>',
  alignL: '<path d="M4 3.5v13M7 6h9v3H7zM7 11h6v3H7z"/>',
  alignC: '<path d="M10 3.5v13M5 6h10v3H5zM6.5 11h7v3h-7z"/>',
  alignT: '<path d="M3.5 4h13M6 7h3v9H6zM11 7h3v6h-3z"/>',
  alignM: '<path d="M3.5 10h13M6 5h3v10H6zM11 6.5h3v7h-3z"/>',
  distH: '<path d="M4 4v12M16 4v12M8.5 6.5h3v7h-3z"/>',
  distV: '<path d="M4 4h12M4 16h12M6.5 8.5h7v3h-7z"/>',
  size: '<rect x="3.5" y="4.5" width="6" height="5" rx="1"/><rect x="10.5" y="10.5" width="6" height="5" rx="1"/><path d="M9.5 7h4v3.5"/>',
  front: '<rect x="8" y="3.5" width="8.5" height="8.5" rx="1"/><path d="M8 12H4.5V8.5"/>',
  back: '<rect x="3.5" y="8" width="8.5" height="8.5" rx="1"/><path d="M12 8h3.5v3.5"/>',
  format: '<rect x="3.5" y="3.5" width="13" height="13" rx="2"/><path d="M11 3.5v13"/>',
  open: '<path d="M3 6.5h5l1.5 2H17v8H3z"/>',
  save: '<path d="M4 3.5h9.5l3 3v10H4z"/><path d="M7 3.5v4.5h6V3.5M7 12h6v4.5H7z"/>',
  svg: '<path d="M4 15L9 5l3 6 4-4v8z"/>',
  png: '<rect x="3.5" y="4.5" width="13" height="11" rx="1.5"/><path d="M4.5 13l3.5-3.5 2.5 2.5 2.5-2.5 2.5 3.5"/>',
  print: '<path d="M6 7V3.5h8V7M5 13.5H3.5v-5h13v5H15M6 11.5h8v5H6z"/>',
  flow: '<rect x="3" y="3.5" width="6" height="4" rx="1"/><path d="M10 10l4 2.5-4 2.5-4-2.5z"/><path d="M6 7.5v5"/>',
  swim: '<rect x="3" y="4" width="14" height="12" rx="1"/><path d="M3 8h14M3 12h14"/>',
  net: '<circle cx="10" cy="5.5" r="2"/><circle cx="5" cy="14.5" r="2"/><circle cx="15" cy="14.5" r="2"/><path d="M9 7.2L6 12.8M11 7.2l3 5.6"/>',
  org: '<rect x="7" y="3.5" width="6" height="3.5" rx="1"/><rect x="3" y="13" width="5" height="3.5" rx="1"/><rect x="12" y="13" width="5" height="3.5" rx="1"/><path d="M10 7v3M5.5 10h9M5.5 10v3M14.5 10v3"/>',
  uml: '<rect x="4" y="3.5" width="12" height="13" rx="1"/><path d="M4 7.5h12M4 12h12"/>',
  page: '<path d="M5 3.5h7l3.5 3.5v9.5H5z"/><path d="M12 3.5V7h3.5"/>',
  layoutTB: '<rect x="7.5" y="3" width="5" height="3.5" rx="1"/><rect x="3" y="13.5" width="5" height="3.5" rx="1"/><rect x="12" y="13.5" width="5" height="3.5" rx="1"/><path d="M10 6.5v3.5M5.5 10h9M5.5 10v3.5M14.5 10v3.5"/>',
  layoutLR: '<rect x="3" y="7.5" width="3.5" height="5" rx="1"/><rect x="13.5" y="3" width="3.5" height="5" rx="1"/><rect x="13.5" y="12" width="3.5" height="5" rx="1"/><path d="M6.5 10h3.5M10 5.5v9M10 5.5h3.5M10 14.5h3.5"/>',
  data: '<ellipse cx="10" cy="5.5" rx="6" ry="2.2"/><path d="M4 5.5v9c0 1.2 2.7 2.2 6 2.2s6-1 6-2.2v-9M4 10c0 1.2 2.7 2.2 6 2.2s6-1 6-2.2"/>',
  check: '<circle cx="10" cy="10" r="6.5"/><path d="M7 10.2l2.1 2.1 4-4.2"/>',
  stepR: '<rect x="3" y="7" width="6" height="6" rx="1"/><path d="M9 10h7.5M14 7.5L16.5 10 14 12.5"/>',
  stepD: '<rect x="7" y="3" width="6" height="6" rx="1"/><path d="M10 9v7.5M7.5 14L10 16.5 12.5 14"/>',
  ruler: '<rect x="3.5" y="6.5" width="13" height="7" rx="1"/><path d="M6.5 6.5v3M9.5 6.5v2M12.5 6.5v3"/>',
  fit: '<path d="M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4"/>',
  map: '<rect x="3.5" y="4.5" width="13" height="11" rx="1.5"/><rect x="6" y="7" width="5" height="4" rx="0.5"/>',
  shapes: '<rect x="3.5" y="4" width="5.5" height="5.5" rx="1"/><circle cx="13.5" cy="13" r="3"/>',
  star: '<path d="M10 3.5l2 4.2 4.5.6-3.3 3.2.8 4.5L10 13.8 6 16l.8-4.5-3.3-3.2 4.5-.6z"/>',
  layers: '<path d="M10 3.5L16.5 7 10 10.5 3.5 7zM3.5 10.5L10 14l6.5-3.5M3.5 14L10 17.5 16.5 14"/>',
  theme: '<circle cx="10" cy="10" r="6.5"/><path d="M10 3.5v13a6.5 6.5 0 0 0 0-13z" fill="currentColor"/>',
  rotate: '<path d="M15.5 8.5A6 6 0 1 0 16 12"/><path d="M15.5 4.5v4h-4"/>',
  comment: '<path d="M3.5 4.5h13v8.5h-7l-3.5 3v-3h-2.5z"/>',
  commit: '<path d="M5 10.5l3.5 3.5L15.5 6.5"/><path d="M4 16h12"/>',
  image: '<rect x="3" y="4" width="14" height="12" rx="1.5"/><circle cx="7.5" cy="8" r="1.4"/><path d="M3.5 14l3.5-3.5 2.5 2.5 3-3 4 4"/>',
  linkUrl: '<path d="M8.5 11.5l3-3"/><path d="M7 13l-1.5 1.5a2.5 2.5 0 0 1-3.5-3.5L3.5 9.5"/><path d="M13 7l1.5-1.5a2.5 2.5 0 0 1 3.5 3.5L16.5 10.5"/>',
  copyImg: '<rect x="5" y="5" width="10" height="11" rx="1.5"/><path d="M7.5 5V3.5h5V5"/>',
  chain: '<circle cx="4.5" cy="10" r="2"/><circle cx="15.5" cy="10" r="2"/><path d="M6.5 10h7M11.5 7.5L14 10l-2.5 2.5"/>',
  curved: '<path d="M4 15C4 6 16 14 16 5"/><path d="M13.5 5H16v2.5"/>',
  badge: '<rect x="3" y="6.5" width="14" height="7" rx="3.5"/><circle cx="6.5" cy="10" r="1.2" fill="currentColor"/><path d="M9.5 10h4.5"/>',
  mindmap: '<ellipse cx="10" cy="10" rx="3" ry="2.2"/><path d="M7.2 9L4 6.5M7.2 11L4 13.5M12.8 9L16 6.5M12.8 11L16 13.5"/><circle cx="3.5" cy="6" r="1.2"/><circle cx="3.5" cy="14" r="1.2"/><circle cx="16.5" cy="6" r="1.2"/><circle cx="16.5" cy="14" r="1.2"/>',
  subtopic: '<rect x="3" y="7" width="5" height="6" rx="1"/><path d="M8 10h4M12 6.5h5M12 13.5h5M12 6.5v7"/>',
  kanban: '<rect x="3" y="4" width="4" height="12" rx="1"/><rect x="8" y="4" width="4" height="9" rx="1"/><rect x="13" y="4" width="4" height="11" rx="1"/>',
  gantt: '<path d="M3.5 5h7M6 10h9M9 15h7.5M3.5 3.5v13"/>',
  outline: '<path d="M4 5h12M7 10h9M10 15h6"/>',
  rules: '<path d="M11 3L5.5 11H10l-1 6 5.5-8H10z"/>',
  rollup: '<path d="M10 16V4.5M6 8.5L10 4.5l4 4"/><path d="M4 16h12"/>',
  html5: '<path d="M7 6L3.5 10 7 14M13 6l3.5 4-3.5 4M11 4.5l-2 11"/>',
  play: '<path d="M6.5 4.5l9 5.5-9 5.5z"/>',
  pause: '<path d="M7 4.5v11M13 4.5v11"/>',
  yesno: '<path d="M10 3.5l4.5 3.5-4.5 3.5-4.5-3.5z"/><path d="M14.5 7h2.5v8M5.5 7H3v8"/>',
};

function svgIco(name) {
  const d = ICO[name] || ICO.rect;
  const wrap = document.createElement('span');
  wrap.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">${d}</svg>`;
  return wrap.firstChild;
}

function el(tag, attrs, ...kids) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === false || v == null) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const kid of kids.flat()) {
    if (kid != null && kid !== false) {
      node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
  }
  return node;
}

const SHAPE_STYLES = [
  { name: 'Classic Blue', fill: '#d9e2f3', stroke: '#2f5597', ink: '#1f2d4a' },
  { name: 'Accent Blue', fill: '#3955a3', stroke: '#2b4182', ink: '#ffffff' },
  { name: 'Soft Green', fill: '#e8f5e9', stroke: '#107c10', ink: '#1b3a1b' },
  { name: 'Warm Amber', fill: '#fff2cc', stroke: '#bf9000', ink: '#3b2f05' },
  { name: 'Coral Accent', fill: '#fbe5d6', stroke: '#c55a11', ink: '#3d1c00' },
  { name: 'Outline Only', fill: 'transparent', stroke: '#2f5597', ink: '#1f2d4a' },
];

export function initVisioStudio(api) {
  const {
    stage,
    world,
    getState,
    board,
    uid,
    pushUndo,
    undo,
    redo,
    save,
    render,
    fitView,
    setTool,
    setSurface,
    addItem,
    addFlow,
    addMaterial,
    runArrange,
    getSelection,
    setSelection,
    itemById,
    studioDock,
    exportSvg,
    exportPng,
    exportSelection,
    boardPng,
    openImageFile,
    linkImage,
    openBoardFile,
    saveBoardJson,
    newBoard,
    setStatus,
    duplicateSelection,
    deleteSelection,
    reorderSelection,
    shapePacks = [],
    allShapes = {},
    setSheet,
    toggleSheet,
    addSheet,
    copySelectionToSheet,
    moveSelectionToSheet,
    flipSheetSide,
    commitSheetToBoard,
    carrySheetToHolder,
    editLinkLabel,
  } = api;

  const ui = {
    tab: 'network',
    ribbonCollapsed: false,
    showRulers: true,
    showPageFrame: false,
    pageSize: 'letter',
    landscape: true,
    rightOpen: false,
    rightTab: 'format',
    touchMode: false,
    showAutoConnect: true,
    showDataBadges: true,
    mmView: 'map',
    focusMode: false,
  };

  document.body.classList.add('visio-studio');

  // ------------------------------------------------------- 0. Touch / Slim Desktop Mode Toggle
  function readSavedTouch() {
    try {
      const saved = localStorage.getItem('flowcraft.touch');
      if (saved === '1') return true;
      if (saved === '0') return false;
    } catch {}
    return Boolean(window.matchMedia?.('(pointer: coarse)')?.matches && window.innerWidth <= 900);
  }
  ui.touchMode = readSavedTouch();

  const touchBtn = el('button', {
    type: 'button',
    id: 'vs-touch-toggle',
    'aria-pressed': String(ui.touchMode),
    title: 'Toggle Touch Mode (spacious touch controls vs. slim desktop ribbon)',
    onclick: () => setTouchMode(!ui.touchMode),
  },
    el('span', { class: 'vs-touch-dot', 'aria-hidden': 'true' }),
    el('span', { text: 'TOUCH' }),
  );

  function setTouchMode(on, silent = false) {
    ui.touchMode = Boolean(on);
    document.body.classList.toggle('vs-touch', ui.touchMode);
    touchBtn.classList.toggle('on', ui.touchMode);
    touchBtn.setAttribute('aria-pressed', String(ui.touchMode));
    try { localStorage.setItem('flowcraft.touch', ui.touchMode ? '1' : '0'); } catch {}
    requestAnimationFrame(() => {
      updateRibbonArrows();
      updateTabArrows();
      syncRulers();
    });
    if (!silent) setStatus(ui.touchMode ? 'Touch Mode ON — spacious touch controls enabled.' : 'Touch Mode OFF — slim desktop Office ribbon enabled.');
  }

  // ------------------------------------------------------- 1. Office Menu Bar + Ribbon (< > Scroll Chevrons, No Scrollbars)
  const ribbonShell = el('section', { id: 'vs-ribbon-shell', 'aria-label': 'Visio Ribbon' });
  const tabBarWrap = el('div', { id: 'vs-tabbar-wrap' });
  const tabPrev = el('button', { type: 'button', id: 'vs-tab-prev', class: 'vs-tab-scroll', 'aria-label': 'Scroll tabs left', text: '‹', hidden: true });
  const tabNext = el('button', { type: 'button', id: 'vs-tab-next', class: 'vs-tab-scroll', 'aria-label': 'Scroll tabs right', text: '›', hidden: true });
  const tabBar = el('nav', { id: 'vs-tabbar', role: 'tablist', 'aria-label': 'Office menu tabs' });
  tabBarWrap.append(tabPrev, tabBar, tabNext);

  const ribbonWrap = el('div', { id: 'vs-ribbon-wrap' });
  const ribPrev = el('button', { type: 'button', id: 'vs-rib-prev', class: 'vs-scroll-btn prev', 'aria-label': 'Scroll ribbon left', text: '‹', hidden: true });
  const ribNext = el('button', { type: 'button', id: 'vs-rib-next', class: 'vs-scroll-btn next', 'aria-label': 'Scroll ribbon right', text: '›', hidden: true });
  const ribbonBody = el('div', { id: 'vs-ribbon', role: 'toolbar', 'aria-label': 'Ribbon commands' });
  ribbonWrap.append(ribPrev, ribbonBody, ribNext);

  function wireScrollChevrons(scroller, prevBtn, nextBtn, step) {
    const update = () => {
      const overflow = scroller.scrollWidth - scroller.clientWidth > 4;
      prevBtn.hidden = !overflow || scroller.scrollLeft <= 2;
      nextBtn.hidden = !overflow || scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 2;
    };
    prevBtn.addEventListener('click', () => {
      scroller.scrollBy({ left: -step, behavior: 'smooth' });
      setTimeout(update, 260);
    });
    nextBtn.addEventListener('click', () => {
      scroller.scrollBy({ left: step, behavior: 'smooth' });
      setTimeout(update, 260);
    });
    scroller.addEventListener('scroll', update, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(update).observe(scroller);
    }
    window.addEventListener('resize', update, { passive: true });
    return update;
  }

  const updateRibbonArrows = wireScrollChevrons(ribbonBody, ribPrev, ribNext, 240);
  const updateTabArrows = wireScrollChevrons(tabBar, tabPrev, tabNext, 160);

  // One switch for every FlowCraft-only part of the ribbon: the hidden groups,
  // the hidden buttons, the quick bar and the Process and Mind Map tabs. Set
  // it to false and the full FlowCraft ribbon comes back.
  const NETCRAFT_CLEAN_RIBBON = true;

  const TABS = [
    ['file', 'File'],
    ['network', 'Network'],
    ['scan', 'Scan'],
    ['import', 'Import'],
    ['defaults', 'Defaults'],
    ['home', 'Home'],
    ['insert', 'Insert'],
    ['design', 'Design'],
    ['data', 'Data'],
    // NetCraft: Process and Mind Map are FlowCraft work; the one switch above
    // keeps them off. Their render code still sits in renderRibbon below.
    ...(NETCRAFT_CLEAN_RIBBON ? [] : [['process', 'Process'], ['mindmap', 'Mind Map']]),
    ['review', 'Review'],
    ['view', 'View'],
  ];

  function rotateSelection(delta = 90) {
    const sel = [...getSelection()].map(itemById).filter((i) => i && (i.type === 'box' || i.type === 'note' || i.type === 'text' || i.type === 'image'));
    if (!sel.length) return setStatus('Select a shape or note to rotate.');
    pushUndo();
    for (const it of sel) {
      it.angle = (((Number(it.angle) || 0) + delta) % 360 + 360) % 360;
    }
    save();
    render();
    setStatus(`Rotated selection ${delta > 0 ? '+' : ''}${delta}°.`);
  }

  function applyTheme(theme) {
    const b = board();
    if (!b) return;
    pushUndo();
    let idx = 0;
    for (const it of b.items) {
      if (it.type === 'box' && !it.material) {
        it.fill = it.container ? 'transparent' : theme.fills[idx % theme.fills.length];
        it.stroke = theme.stroke;
        it.ink = theme.ink;
        idx += 1;
      } else if (it.type === 'arrow') {
        it.color = theme.link;
      }
    }
    save();
    render();
    setStatus(`Applied Visio theme: ${theme.name}.`);
  }

  function applyShapeStyle(st) {
    const items = [...getSelection()].map(itemById).filter((i) => i && i.type === 'box');
    if (!items.length) return setStatus('Select one or more shapes to apply a Visio style.');
    pushUndo();
    for (const it of items) {
      it.fill = st.fill;
      it.stroke = st.stroke;
      it.ink = st.ink;
      delete it.color;
      delete it.material;
    }
    save();
    render();
    setStatus(`Applied style: ${st.name}.`);
  }

  function styleSelectedText(patch) {
    const items = [...getSelection()].map(itemById).filter((i) => i && ['box', 'note', 'text'].includes(i.type));
    if (!items.length) return setStatus('Select a shape or note to format its text.');
    pushUndo();
    for (const it of items) {
      if (patch.toggleBold) it.fontWeight = it.fontWeight === 700 ? 400 : 700;
      if (patch.toggleItalic) it.fontStyle = it.fontStyle === 'italic' ? '' : 'italic';
      if (patch.toggleUnderline) it.underline = !it.underline;
      if (patch.sizeDelta) {
        const cur = Number(it.fontSize || it.size || 14);
        const next = Math.max(9, Math.min(48, cur + patch.sizeDelta));
        if (it.type === 'text') it.size = next;
        else it.fontSize = next;
      }
      if (patch.align) it.align = patch.align;
    }
    save();
    render();
  }

  function targetBoardForTemplate(defaultName = 'Diagram') {
    let b = board();
    if (b && b.items && b.items.length > 0 && typeof newBoard === 'function') {
      newBoard(defaultName);
      b = board();
    }
    if (b) delete b._origLayout;
    return b;
  }

  function loadTemplate(tplId) {
    const tpl = makeTemplateItems(tplId, uid);
    const b = targetBoardForTemplate(tpl.name);
    pushUndo();
    b.name = tpl.name;
    b.items = tpl.items;
    b.sheet = 'base';
    for (const s of (b.sheets || [])) { if (s.kind !== 'board') s.shown = false; }
    setSelection([]);
    save();
    render();
    fitView();
    setStatus(`Opened Visio template on a clean page: ${tpl.name}.`);
  }

  function downloadVsdx() {
    const st = getState();
    const bytes = exportVsdxBytes(st.boards);
    const blob = new Blob([bytes], { type: 'application/vnd.ms-visio.drawing' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = (board().name || 'diagram').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'diagram';
    a.download = `flowcraft-${slug}.vsdx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    setStatus(`Exported real Visio .vsdx (${st.boards.length} page${st.boards.length > 1 ? 's' : ''}).`);
  }

  function exportShapeDataCsv() {
    const shapes = board().items.filter((it) => it.type === 'box' || it.type === 'note');
    const keys = new Set(['id', 'type', 'shape', 'label']);
    for (const s of shapes) {
      if (s.data) Object.keys(s.data).forEach((k) => keys.add(k));
    }
    const cols = [...keys];
    const escCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [cols.map(escCsv).join(',')];
    for (const s of shapes) {
      rows.push(cols.map((c) => {
        if (c === 'id') return escCsv(s.id);
        if (c === 'type') return escCsv(s.type);
        if (c === 'shape') return escCsv(s.shape || '');
        if (c === 'label') return escCsv(s.label ?? s.text ?? '');
        return escCsv(s.data?.[c] ?? '');
      }).join(','));
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'flowcraft-shape-data.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    setStatus(`Exported Shape Data CSV (${shapes.length} shapes).`);
  }

  function autoConnectNext(dir = 'e', shape = 'process') {
    const sel = [...getSelection()].map(itemById).filter((it) => it && (it.type === 'box' || it.type === 'note' || it.type === 'image'));
    const src = sel[0];
    if (!src) {
      addFlow(shape);
      return;
    }
    const b = board();
    const scx = src.x + (src.w || 160) / 2;
    const scy = src.y + (src.h || 68) / 2;
    const opp = { n: 's', s: 'n', e: 'w', w: 'e' }[dir] || 'w';

    // Check if an existing unlinked shape already lies in that direction (Visio smart connect!)
    let bestTarget = null;
    let bestDist = 420;
    for (const cand of b.items) {
      if (cand.id === src.id || (cand.type !== 'box' && cand.type !== 'note' && cand.type !== 'image')) continue;
      if (cand.container) continue;
      const ccx = cand.x + (cand.w || 160) / 2;
      const ccy = cand.y + (cand.h || 68) / 2;
      const dx = ccx - scx;
      const dy = ccy - scy;
      const aligned =
        (dir === 'e' && dx > 40 && Math.abs(dy) < Math.max(90, dx * 0.7)) ||
        (dir === 'w' && dx < -40 && Math.abs(dy) < Math.max(90, -dx * 0.7)) ||
        (dir === 's' && dy > 40 && Math.abs(dx) < Math.max(90, dy * 0.7)) ||
        (dir === 'n' && dy < -40 && Math.abs(dx) < Math.max(90, -dy * 0.7));
      if (!aligned) continue;
      const dist = Math.hypot(dx, dy);
      const alreadyLinked = b.items.some((a) => a.type === 'arrow' && ((a.from === src.id && a.to === cand.id) || (a.from === cand.id && a.to === src.id)));
      if (!alreadyLinked && dist < bestDist) {
        bestDist = dist;
        bestTarget = cand;
      }
    }

    pushUndo();
    if (bestTarget) {
      addItem({
        id: uid(),
        type: 'arrow',
        from: src.id,
        fromPort: dir,
        to: bestTarget.id,
        toPort: opp,
        line: 'orthogonal',
        color: src.stroke || '#2f5597',
      });
      setSelection([bestTarget.id]);
      save();
      render();
      setStatus(`Connected to ${bestTarget.label || bestTarget.text || 'shape'}.`);
      return;
    }

    const w = shape === 'decision' ? 140 : (src.w || 160);
    const h = shape === 'decision' ? 92 : (src.h || 68);
    const gap = 80;
    let x = src.x + Math.round(((src.w || 160) - w) / 2);
    let y = src.y + Math.round(((src.h || 68) - h) / 2);
    if (dir === 'e') x = src.x + (src.w || 160) + gap;
    else if (dir === 'w') x = src.x - w - gap;
    else if (dir === 's') y = src.y + (src.h || 68) + gap;
    else if (dir === 'n') y = src.y - h - gap;

    const next = {
      id: uid(),
      type: 'box',
      shape: src.type === 'box' && shape === 'process' ? (src.shape || 'process') : shape,
      x,
      y,
      w,
      h,
      label: shape === 'decision' ? 'Decision?' : 'Next Step',
      fill: src.fill || '#edf2fa',
      stroke: src.stroke || '#2f5597',
      ink: src.ink || '#1f2d4a',
    };
    const arrow = {
      id: uid(),
      type: 'arrow',
      from: src.id,
      fromPort: dir,
      to: next.id,
      toPort: opp,
      line: 'orthogonal',
      color: src.stroke || '#2f5597',
    };
    addItem(next);
    addItem(arrow);
    setSelection([next.id]);
    save();
    render();
    setStatus(`AutoConnected ${next.label}.`);
  }

  function linkSelectedChain() {
    const items = [...getSelection()].map(itemById).filter((it) => it && (it.type === 'box' || it.type === 'note' || it.type === 'image'));
    if (items.length < 2) return setStatus('Select 2 or more shapes, notes, or images to link them in sequence.');
    const spanX = Math.max(...items.map((i) => i.x)) - Math.min(...items.map((i) => i.x));
    const spanY = Math.max(...items.map((i) => i.y)) - Math.min(...items.map((i) => i.y));
    const horizontal = spanX >= spanY;
    items.sort((a, b) => (horizontal ? (a.x - b.x || a.y - b.y) : (a.y - b.y || a.x - b.x)));
    const b = board();
    pushUndo();
    let created = 0;
    for (let i = 0; i < items.length - 1; i++) {
      const a = items[i];
      const c = items[i + 1];
      const exists = b.items.some((x) => x.type === 'arrow' && ((x.from === a.id && x.to === c.id) || (x.from === c.id && x.to === a.id)));
      if (exists) continue;
      const dx = (c.x + (c.w || 120) / 2) - (a.x + (a.w || 120) / 2);
      const dy = (c.y + (c.h || 60) / 2) - (a.y + (a.h || 60) / 2);
      const fromPort = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'e' : 'w') : (dy >= 0 ? 's' : 'n');
      const toPort = { e: 'w', w: 'e', s: 'n', n: 's' }[fromPort];
      addItem({
        id: uid(),
        type: 'arrow',
        from: a.id,
        fromPort,
        to: c.id,
        toPort,
        line: 'orthogonal',
        color: a.stroke || '#2f5597',
      });
      created += 1;
    }
    save();
    render();
    setStatus(created ? `Linked ${created} connector${created === 1 ? '' : 's'} across ${items.length} objects.` : 'Selected objects are already linked.');
  }

  function setConnectorRouting(mode) {
    const b = board();
    const selArrows = [...getSelection()].map(itemById).filter((i) => i && i.type === 'arrow');
    const targets = selArrows.length ? selArrows : b.items.filter((i) => i.type === 'arrow');
    if (!targets.length) return setStatus('No connectors on this page to restyle.');
    pushUndo();
    for (const a of targets) {
      a.line = mode;
    }
    save();
    render();
    setStatus(`Set ${targets.length} connector${targets.length === 1 ? '' : 's'} to ${mode} routing.`);
  }

  async function copyDiagramPng() {
    if (!boardPng) return setStatus('PNG export not available.');
    try {
      const png = await boardPng();
      const res = await fetch(png.dataUrl);
      const blob = await res.blob();
      if (navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setStatus(`Copied ${png.width}×${png.height} diagram PNG to clipboard.`);
      } else {
        exportPng?.();
        setStatus('Clipboard image API unavailable — downloaded PNG instead.');
      }
    } catch {
      setStatus('Could not copy diagram PNG (board may be empty or clipboard blocked).');
    }
  }

  function printDiagram() {
    fitView();
    setStatus('Preparing clean full-page Visio print…');
    setTimeout(() => window.print(), 120);
  }

  function exportSummaryReport() {
    const b = board();
    const boxes = b.items.filter((i) => i.type === 'box' && !i.container && !i.material);
    const arrows = b.items.filter((i) => i.type === 'arrow');
    const formulas = boxes.filter((i) => i.data?.Formula || i.data?.Expr);
    const inputs = boxes.filter((i) => i.data?.Value != null && !i.data?.Formula);
    const tasks = boxes.filter((i) => i.mm && (i.mm.priority || i.mm.progress || i.mm.cost || i.mm.owner));
    const lines = [
      `# ${b.name || 'FlowCraft Board'} — Summary Report`,
      '',
      `- **Shapes:** ${boxes.length}  |  **Connectors:** ${arrows.length}  |  **Generated:** ${new Date().toLocaleString()}`,
      '',
    ];
    if (inputs.length) {
      lines.push('## Inputs & Variables', '| Variable | Node | Value |', '| --- | --- | --- |');
      for (const n of inputs) {
        lines.push(`| ${n.data.Var || '—'} | ${(n.label || '').replace(/\n/g, ' ')} | ${n.data.Value} |`);
      }
      lines.push('');
    }
    if (formulas.length) {
      lines.push('## Evaluated Logic & Formulas', '| Node | Formula | Result |', '| --- | --- | --- |');
      for (const f of formulas) {
        lines.push(`| ${(f.label || '').replace(/\n/g, ' ')} | \`${f.data.Formula || f.data.Expr}\` | **${f.data.Result ?? '—'}** |`);
      }
      lines.push('');
    }
    if (tasks.length) {
      lines.push('## Project Tasks & Roll-Ups', '| Topic | Status | Progress | Owner | Due | Cost |', '| --- | --- | --- | --- | --- | --- |');
      for (const t of tasks) {
        const m = t.mm;
        lines.push(`| ${(t.label || '').replace(/\n/g, ' ')} | ${m.status || 'Todo'} | ${m.progress || 0}% | ${m.owner || '—'} | ${m.due || '—'} | ${m.cost ? '$' + Number(m.cost).toLocaleString() : '—'} |`);
      }
      lines.push('');
    }
    const slug = (b.name || 'report').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'report';
    downloadTextFile(`flowcraft-${slug}-report.md`, lines.join('\n'), 'text/markdown;charset=utf-8');
    setStatus('Exported Markdown Summary Report (.md).');
  }

  async function snapshotScenario() {
    const b = board();
    const baseItems = b.items.filter((i) => !i.layer || i.layer === 'base');
    if (!baseItems.length) return setStatus('Nothing on the base board to snapshot as a scenario.');
    const existingCount = (b.sheets || []).filter((s) => /^Scenario /i.test(s.name || '')).length;
    const label = await window.askText('Scenario name', `Scenario ${existingCount + 1}`, {
      hint: 'It is saved on a Tracing Paper overlay that you can turn on and off.',
    });
    if (!label || !label.trim()) return;
    if (addSheet) addSheet(label.trim());
    const sheet = (b.sheets || [])[b.sheets.length - 1];
    if (!sheet) return;
    pushUndo();
    const idMap = new Map(baseItems.map((it) => [it.id, uid()]));
    for (const orig of baseItems) {
      const copy = JSON.parse(JSON.stringify(orig));
      copy.id = idMap.get(orig.id);
      copy.layer = sheet.id;
      if (copy.boxId && idMap.has(copy.boxId)) copy.boxId = idMap.get(copy.boxId);
      if (copy.type === 'arrow') {
        if (copy.from && idMap.has(copy.from)) copy.from = idMap.get(copy.from);
        if (copy.to && idMap.has(copy.to)) copy.to = idMap.get(copy.to);
      }
      b.items.push(copy);
    }
    sheet.shown = false;
    b.sheet = 'base';
    save();
    render();
    setStatus(`Saved "${sheet.name}" (${baseItems.length} items) — tweak board inputs & toggle the sheet tab to compare!`);
  }

  const focusExitBtn = el('button', {
    type: 'button',
    id: 'vs-focus-exit',
    text: '✕ Exit Focus Mode',
    hidden: true,
    onclick: () => setFocusMode(false),
  });
  stage.append(focusExitBtn);

  function setFocusMode(on) {
    ui.focusMode = Boolean(on);
    ui.ribbonCollapsed = ui.focusMode;
    document.body.classList.toggle('vs-focus', ui.focusMode);
    focusExitBtn.hidden = !ui.focusMode;
    renderRibbon();
    requestAnimationFrame(() => {
      syncRulers();
      syncAutoConnect();
      syncDataBadges();
      syncLogicSimulator();
    });
    setStatus(ui.focusMode ? 'Focus Mode ON — distraction-free canvas.' : 'Returned to full Visio Studio.');
  }

  function goToStartPoint() {
    const b = board();
    if (!b) return;
    const dockEl = document.getElementById('fc-stencil-dock');
    const leftInset = (dockEl && !dockEl.hidden && !dockEl.classList.contains('collapsed') && !dockEl.dataset.floating && window.innerWidth > 640)
      ? Math.round(dockEl.getBoundingClientRect().width + 36)
      : 36;
    b.view = { x: leftInset, y: 36, scale: 1, fitted: true };
    save();
    render();
    setStatus('Returned to original start point (0, 0) at 100%.');
  }

  function startPresentation() {
    setFocusMode(true);
    fitView();
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }

  // ------------------------------------------------------- MindManager Enterprise Actions
  function downloadTextFile(filename, content, mime = 'text/plain;charset=utf-8') {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function loadMindMapTemplate(kind) {
    const tpl = makeMindMapTemplate(kind, uid);
    const b = targetBoardForTemplate(tpl.name);
    pushUndo();
    b.name = tpl.name;
    b.items = tpl.items;
    b.sheet = 'base';
    for (const s of (b.sheets || [])) { if (s.kind !== 'board') s.shown = false; }
    setSelection([]);
    ui.mmView = 'map';
    save();
    render();
    fitView();
    syncMindView();
    setStatus(`Opened MindManager template on a clean page: ${tpl.name}.`);
  }

  function addMindSubtopic(label = 'Subtopic') {
    const b = board();
    const sel = [...getSelection()].map(itemById).filter((i) => i && i.type === 'box' && !i.container);
    const parent = sel[0] || buildTopicTree(b.items).roots[0];
    if (!parent) {
      loadMindMapTemplate('project');
      return;
    }
    const res = addSubtopic(b.items, parent.id, uid, label);
    if (!res) return;
    pushUndo();
    addItem(res.topic);
    addItem(res.branch);
    computeTaskRollups(b.items);
    setSelection([res.topic.id]);
    save();
    render();
    setStatus(`Added subtopic under "${parent.label || 'Topic'}".`);
  }

  function addMindSibling(label = 'Sibling Topic') {
    const b = board();
    const sel = [...getSelection()].map(itemById).filter((i) => i && i.type === 'box' && !i.container);
    const cur = sel[0];
    if (!cur) return addMindSubtopic(label);
    const res = addSiblingTopic(b.items, cur.id, uid, label);
    if (!res) return;
    pushUndo();
    addItem(res.topic);
    addItem(res.branch);
    computeTaskRollups(b.items);
    setSelection([res.topic.id]);
    save();
    render();
    setStatus('Added sibling topic.');
  }

  function addMindBoundary() {
    const b = board();
    const sel = [...getSelection()].map(itemById).filter((i) => i && i.type === 'box' && !i.container);
    const root = sel[0];
    if (!root) return setStatus('Select a topic to wrap its branch in a MindManager Boundary.');
    const boundary = createBoundaryForBranch(b.items, root.id, uid);
    if (!boundary) return;
    pushUndo();
    b.items.unshift(boundary);
    save();
    render();
    setStatus(`Added boundary around "${root.label || 'Branch'}".`);
  }

  function runMindLayout(mode) {
    const b = board();
    snapshotOriginalLayout(b);
    ui.mmView = 'map';
    syncMindView();
    pushUndo();
    const ok = layoutMindMap(b.items, mode);
    if (!ok) return setStatus('Add topics or load a Mind Map template first.');
    save();
    render();
    fitView();
    renderRibbon();
    setStatus(`Applied MindManager layout: ${mode} — click Original anytime to return to your Visio layout.`);
  }

  function runRollups() {
    const b = board();
    pushUndo();
    const n = computeTaskRollups(b.items);
    save();
    render();
    syncMindView();
    setStatus(`Task Roll-Up updated ${n} topics (progress %, cost $, effort, dates).`);
  }

  function runSmartRules() {
    const b = board();
    pushUndo();
    computeTaskRollups(b.items);
    const matched = applySmartRules(b.items, DEFAULT_SMART_RULES);
    save();
    render();
    syncMindView();
    setStatus(`SmartRules™ formatted ${matched} topic${matched === 1 ? '' : 's'} by priority, status, deadline & budget.`);
  }

  function downloadOpml() {
    const b = board();
    const slug = (b.name || 'mindmap').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mindmap';
    downloadTextFile(`flowcraft-${slug}.opml`, exportOpml(b), 'text/x-opml+xml;charset=utf-8');
    setStatus('Exported OPML 2.0 outline (.opml).');
  }

  function downloadMarkdown() {
    const b = board();
    const slug = (b.name || 'mindmap').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mindmap';
    downloadTextFile(`flowcraft-${slug}.md`, exportMarkdownOutline(b), 'text/markdown;charset=utf-8');
    setStatus('Exported Markdown outline (.md).');
  }

  function downloadHtml5() {
    const b = board();
    const slug = (b.name || 'mindmap').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mindmap';
    downloadTextFile(`flowcraft-${slug}-interactive.html`, exportHtml5Interactive(b), 'text/html;charset=utf-8');
    setStatus('Published standalone Interactive HTML5 Mind Map (.html).');
  }

  const opmlInput = el('input', { type: 'file', accept: '.opml,.xml,.md,.txt', hidden: true });
  document.body.append(opmlInput);
  opmlInput.addEventListener('change', () => {
    const file = opmlInput.files?.[0];
    opmlInput.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const parsed = /<opml\b/i.test(text) ? parseOpml(text, uid) : parseMarkdownOutline(text, uid);
      if (!parsed.items.length) return setStatus('No outline topics found in that file.');
      const b = board();
      pushUndo();
      b.name = parsed.name || file.name.replace(/\.[^.]+$/, '');
      b.items = parsed.items;
      setSelection([]);
      ui.mmView = 'map';
      save();
      render();
      fitView();
      syncMindView();
      setStatus(`Imported ${parsed.items.filter((i) => i.type === 'box').length} topics from ${file.name}.`);
    };
    reader.readAsText(file);
  });

  function setMindView(view) {
    ui.mmView = view;
    syncMindView();
    renderRibbon();
  }

  // ------------------------------------------------------- Interactive YES / NO Logic Builder & Simulator
  const sim = {
    active: false,
    currentId: null,
    history: [], // [{ id, via }]
  };

  function runAddYesNo() {
    const b = board();
    const sel = [...getSelection()].map(itemById).filter((i) => i && i.type === 'box' && !i.container);
    const src = sel[0];
    if (!src) {
      loadLogicTemplate('server');
      return;
    }
    const res = addYesNoBranch(b.items, src.id, uid);
    if (!res) return;
    pushUndo();
    for (const it of res.items) addItem(it);
    setSelection([res.decisionId]);
    save();
    render();
    setStatus('Added YES / NO boolean decision branch.');
  }

  function loadLogicTemplate(kind) {
    const tpl = makeLogicTemplate(kind, uid);
    const b = targetBoardForTemplate(tpl.name);
    pushUndo();
    b.name = tpl.name;
    b.items = tpl.items;
    b.sheet = 'base';
    for (const s of (b.sheets || [])) { if (s.kind !== 'board') s.shown = false; }
    sim.active = false;
    sim.currentId = null;
    sim.history = [];
    setSelection([]);
    ui.mmView = 'map';
    save();
    render();
    fitView();
    syncMindView();
    syncLogicSimulator();
    setStatus(`Opened Logic Template on a clean page: ${tpl.name} — click Simulate to walk YES / NO paths!`);
  }

  function startLogicSim() {
    const b = board();
    const sel = [...getSelection()].map(itemById).filter((i) => i && i.type === 'box' && !i.container);
    const entry = sel[0] || findEntryNode(b.items);
    if (!entry) return setStatus('Add shapes or load a Logic Template to simulate.');
    ui.mmView = 'map';
    syncMindView();
    sim.active = true;
    sim.currentId = entry.id;
    sim.history = [{ id: entry.id, via: '' }];
    setSelection([entry.id]);
    syncLogicSimulator();
    renderRibbon();
    setStatus(`Logic Simulator started at "${(entry.label || 'Start').replace(/\n/g, ' ')}".`);
  }

  function stopLogicSim() {
    sim.active = false;
    sim.currentId = null;
    sim.history = [];
    syncLogicSimulator();
    renderRibbon();
  }

  function runEvaluateBoardLogic() {
    const b = board();
    pushUndo();
    const count = evaluateBoardLogic(b.items);
    save();
    render();
    syncDataBadges();
    setStatus(count ? `Evaluated ${count} logic/formula node${count === 1 ? '' : 's'} — results updated live.` : 'No Formula nodes yet — click "+ Formula" or load Formula Lab.');
  }

  async function addFormulaNode() {
    const b = board();
    const sel = [...getSelection()].map(itemById).filter((i) => i && i.type === 'box' && !i.container);
    const expr = await window.askText('Formula or logic', 'IF(A == B, YES, NO)', {
      hint: 'A + B, A - B, A x B, A / B, A AND B, A OR B, IF(A == B, YES, NO).',
      multiline: true,
      okLabel: 'Set',
    });
    if (!expr || !expr.trim()) return;
    pushUndo();
    if (sel.length) {
      const it = sel[0];
      if (!it.data || typeof it.data !== 'object') it.data = {};
      it.data.Formula = expr.trim();
    } else {
      const node = {
        id: uid(),
        type: 'box',
        shape: /\b(IF|AND|OR|XOR|==|!=|>|<)\b/i.test(expr) ? 'decision' : 'process',
        x: 320,
        y: 180,
        w: 170,
        h: 72,
        label: expr.trim(),
        fill: '#f3e8fd',
        stroke: '#7719aa',
        ink: '#310b47',
        data: { Formula: expr.trim() },
      };
      addItem(node);
      setSelection([node.id]);
    }
    evaluateBoardLogic(b.items);
    save();
    render();
    syncDataBadges();
    setStatus(`Applied formula: ${expr.trim()}`);
  }

  async function openTruthTable() {
    const sel = [...getSelection()].map(itemById).filter((i) => i && i.type === 'box');
    const existing = sel[0]?.data?.Formula || sel[0]?.data?.Expr || '';
    const expr = existing || await window.askText('Boolean expression', 'A XOR B', {
      hint: 'A AND B, A NAND B, A XOR B, A IMPLIES B, MAJORITY(A, B, C), ATLEAST(2, A, B, C).',
      multiline: true,
      okLabel: 'Set',
    });
    if (!expr || !expr.trim()) return;
    const tbl = buildTruthTable(expr.trim());
    mmViewEl.hidden = false;
    mmViewEl.innerHTML = '';
    const bar = el('div', { class: 'vs-mm-bar' },
      el('div', { class: 'vs-mm-title', text: `Truth Table — ${tbl.expr}` }),
      el('div', { class: 'vs-mm-pills' },
        ...['A AND B', 'A OR B', 'A NAND B', 'A NOR B', 'A XOR B', 'A XNOR B', 'A IMPLIES B', 'MAJORITY(A, B, C)'].map((preset) => el('button', {
          type: 'button',
          class: 'fc-pack-tab' + (tbl.expr === preset ? ' on' : ''),
          text: preset,
          onclick: () => {
            setSelection([]);
            renderTruthTableOverlay(preset);
          },
        })),
        el('button', { type: 'button', class: 'fc-pack-tab on', text: '✕ Back to Map', onclick: () => { mmViewEl.hidden = true; } }),
      ),
    );
    const renderTruthTableOverlay = (nextExpr) => {
      const t = buildTruthTable(nextExpr);
      const body = mmViewEl.querySelector('.vs-mm-body');
      const titleEl = mmViewEl.querySelector('.vs-mm-title');
      if (titleEl) titleEl.textContent = `Truth Table — ${t.expr}`;
      if (!body) return;
      body.innerHTML = '';
      const table = el('table', { class: 'vs-gantt' },
        el('thead', null, el('tr', null,
          ...t.vars.map((v) => el('th', { text: v })),
          el('th', { text: `Result (${t.expr})` }),
        )),
      );
      const tbody = el('tbody');
      for (const r of t.rows) {
        const isYes = r.display === 'YES';
        const isNo = r.display === 'NO';
        tbody.append(el('tr', null,
          ...t.vars.map((v) => el('td', { text: r.inputs[v] ? '1 (YES)' : '0 (NO)' })),
          el('td', {
            style: `font-weight:700;color:${isYes ? '#107c10' : isNo ? '#c53929' : '#bf9000'}`,
            text: r.display,
          }),
        ));
      }
      table.append(tbody);
      body.append(table);
    };
    const body = el('div', { class: 'vs-mm-body' });
    mmViewEl.append(bar, body);
    renderTruthTableOverlay(tbl.expr);
  }

  function loadFormulaTemplate() {
    const tpl = makeFormulaLogicTemplate(uid);
    const b = targetBoardForTemplate(tpl.name);
    pushUndo();
    b.name = tpl.name;
    b.items = tpl.items;
    b.sheet = 'base';
    for (const s of (b.sheets || [])) { if (s.kind !== 'board') s.shown = false; }
    sim.active = false;
    setSelection([]);
    ui.mmView = 'map';
    save();
    render();
    fitView();
    syncMindView();
    syncLogicSimulator();
    setStatus('Opened Formula & Boolean Logic Lab on a clean page (A=12, B=4 -> A+B, A×B, A/B, IF A>B).');
  }

  function snapshotOriginalLayout(b) {
    if (!b || b._origLayout) return;
    b._origLayout = b.items.map((it) => (it.type === 'arrow'
      ? { id: it.id, fromPort: it.fromPort, toPort: it.toPort, line: it.line }
      : { id: it.id, x: it.x, y: it.y, w: it.w, h: it.h }));
  }

  function restoreOriginalLayout() {
    const b = board();
    ui.mmView = 'map';
    syncMindView();
    if (!b || !Array.isArray(b._origLayout) || !b._origLayout.length) {
      renderRibbon();
      fitView();
      return setStatus('Already on the original Visio layout.');
    }
    const snap = new Map(b._origLayout.map((s) => [s.id, s]));
    pushUndo();
    for (const it of b.items) {
      const s = snap.get(it.id);
      if (!s) continue;
      if (it.type === 'arrow') {
        it.fromPort = s.fromPort;
        it.toPort = s.toPort;
        it.line = s.line;
      } else {
        it.x = s.x;
        it.y = s.y;
        if (s.w != null) it.w = s.w;
        if (s.h != null) it.h = s.h;
      }
    }
    delete b._origLayout;
    save();
    render();
    fitView();
    renderRibbon();
    setStatus('Restored original Visio layout and connector routing.');
  }

  function runAutoLayout(dir) {
    const b = board();
    snapshotOriginalLayout(b);
    pushUndo();
    const ok = autoLayoutItems(b.items, dir);
    if (!ok) return setStatus('Place at least 2 shapes to auto-layout.');
    save();
    render();
    fitView();
    renderRibbon();
    setStatus(`Re-laid out diagram (${dir === 'TB' ? 'Top-Down' : 'Left-Right'}) — click Original anytime to restore.`);
  }

  function runValidate() {
    const issues = validateDiagram(board().items);
    if (!issues.length) {
      setStatus('Diagram check passed — all shapes connected and decision branches labelled.');
    } else {
      setStatus(`${issues.length} diagram issue${issues.length > 1 ? 's' : ''}: ${issues[0]}`);
      window.alert(`FlowCraft Diagram Check (${issues.length} issue${issues.length > 1 ? 's' : ''}):\n\n• ${issues.join('\n• ')}`);
    }
  }

  function grp(title, ...items) {
    return el('div', { class: 'vs-group' },
      el('div', { class: 'vs-group-btns' }, ...items),
      el('div', { class: 'vs-group-lbl', text: title }),
    );
  }

  function rbtn(icoName, lbl, onclick, opts = {}) {
    return el('button', {
      type: 'button',
      class: 'vs-rbtn' + (opts.on ? ' on' : '') + (opts.primary ? ' primary' : ''),
      title: opts.tip || lbl,
      onclick,
    },
      svgIco(icoName),
      el('span', { class: 'vs-rlbl', text: lbl }),
    );
  }

  function sbtn(icoName, lbl, onclick, opts = {}) {
    return el('button', {
      type: 'button',
      class: 'vs-sbtn' + (opts.on ? ' on' : ''),
      title: opts.tip || lbl,
      onclick,
    },
      icoName ? svgIco(icoName) : null,
      el('span', { text: lbl }),
    );
  }

  function stack(...btns) {
    return el('div', { class: 'vs-stack' }, ...btns);
  }

  function launchCatalogTemplate(entry) {
    mmViewEl.hidden = true;
    ui.mmView = 'map';
    if (entry.kind === 'mindmap') loadMindMapTemplate(entry.id);
    else if (entry.kind === 'logic') loadLogicTemplate(entry.id);
    else if (entry.kind === 'formula') loadFormulaTemplate();
    else loadTemplate(entry.id);
  }

  function openTemplateGallery(initialCat = 'All') {
    let activeCat = initialCat;
    const cats = ['All', ...new Set(TEMPLATE_CATALOG.map((t) => t.cat))];
    mmViewEl.hidden = false;
    const draw = () => {
      mmViewEl.innerHTML = '';
      const bar = el('div', { class: 'vs-mm-bar' },
        el('div', { class: 'vs-mm-title', text: `Visio & Office Template Gallery (${TEMPLATE_CATALOG.length} Templates)` }),
        el('div', { class: 'vs-mm-pills' },
          ...cats.map((c) => el('button', {
            type: 'button',
            class: 'fc-pack-tab' + (activeCat === c ? ' on' : ''),
            text: c,
            onclick: () => { activeCat = c; draw(); },
          })),
          el('button', { type: 'button', class: 'fc-pack-tab on', text: '✕ Visio View', onclick: () => { mmViewEl.hidden = true; } }),
        ),
      );
      const list = activeCat === 'All' ? TEMPLATE_CATALOG : TEMPLATE_CATALOG.filter((t) => t.cat === activeCat);
      const grid = el('div', { class: 'vs-tpl-grid' },
        ...list.map((t) => el('button', {
          type: 'button',
          class: 'vs-tpl-card',
          onclick: () => launchCatalogTemplate(t),
        },
          el('span', { class: 'vs-tpl-cat', text: t.cat }),
          el('strong', { class: 'vs-tpl-name', text: t.name }),
          el('span', { class: 'vs-tpl-desc', text: t.desc }),
        )),
      );
      mmViewEl.append(bar, el('div', { class: 'vs-mm-body' }, grid));
    };
    draw();
  }

  async function groupSelectedItems() {
    const b = board();
    const selIds = [...getSelection()];
    if (!selIds.length) return setStatus('Select 1 or more shapes, notes, or papers to group.');
    const name = await window.askText('Group name', `Group ${(b.items.filter((i) => i.container).length) + 1}`);
    if (name === null) return;
    const res = createGroupAroundItems(b.items, selIds, uid, name.trim() || 'Group');
    if (!res) return setStatus('Select shapes or notes to wrap in a Group.');
    pushUndo();
    b.items.unshift(res.groupBox);
    setSelection([res.groupBox.id]);
    save();
    render();
    setStatus(`Created group "${res.groupBox.label}" containing ${res.memberIds.length} item${res.memberIds.length === 1 ? '' : 's'}.`);
  }

  function ungroupSelected(explicitId = null) {
    const b = board();
    const targetId = explicitId || [...getSelection()].find((id) => {
      const it = itemById(id);
      return it && (it.container || it.shape === 'swimlane' || it.material === 'fileFolder');
    });
    if (!targetId) return setStatus('Select a Group container to ungroup.');
    const grpItem = itemById(targetId);
    pushUndo();
    const { nextItems, releasedIds } = ungroupContainer(b.items, targetId);
    b.items = nextItems;
    setSelection(releasedIds);
    save();
    render();
    setStatus(`Ungrouped "${grpItem?.label || 'Group'}" — released ${releasedIds.length} item${releasedIds.length === 1 ? '' : 's'}.`);
  }

  function openGroupExplorer(initialTarget = '__all_links__') {
    let selectedKey = initialTarget;
    let query = '';
    mmViewEl.hidden = false;

    const draw = () => {
      const b = board();
      const model = buildGroupExplorerModel(b.items);
      const q = query.trim().toLowerCase();
      mmViewEl.innerHTML = '';

      const searchIn = el('input', {
        type: 'search',
        class: 'vs-num',
        style: 'width:210px;height:26px;',
        placeholder: 'Filter groups, items, links…',
        value: query,
      });
      searchIn.addEventListener('input', () => {
        query = searchIn.value;
        draw();
        const nextInp = mmViewEl.querySelector('input[type="search"]');
        if (nextInp) { nextInp.focus(); nextInp.setSelectionRange(query.length, query.length); }
      });

      const bar = el('div', { class: 'vs-mm-bar' },
        el('div', { class: 'vs-mm-title', text: `Group & Connection Explorer — ${b.name || 'Board'}` }),
        el('div', { class: 'vs-mm-pills' },
          searchIn,
          el('button', { type: 'button', class: 'fc-pack-tab', text: '+ Group Selected', onclick: () => { groupSelectedItems(); draw(); } }),
          el('button', { type: 'button', class: 'fc-pack-tab on', text: '✕ Visio View', onclick: () => { mmViewEl.hidden = true; } }),
        ),
      );

      // Left Tree Pane
      const tree = el('div', { class: 'vs-exp-tree' });
      tree.append(
        el('button', {
          type: 'button',
          class: 'vs-exp-node' + (selectedKey === '__all_links__' ? ' on' : ''),
          onclick: () => { selectedKey = '__all_links__'; draw(); },
        }, el('span', { text: '🔗 All Connections' }), el('span', { class: 'vs-ktag', text: String(model.links.length) })),
      );

      for (const g of model.groups) {
        const members = model.membersByGroup.get(g.id) || [];
        const gName = itemLabel(g);
        const matchG = !q || gName.toLowerCase().includes(q) || members.some((m) => itemLabel(m).toLowerCase().includes(q));
        if (!matchG) continue;
        tree.append(
          el('button', {
            type: 'button',
            class: 'vs-exp-node' + (selectedKey === g.id ? ' on' : ''),
            onclick: () => { selectedKey = g.id; draw(); },
          }, el('span', { text: `📁 ${gName}` }), el('span', { class: 'vs-ktag', text: String(members.length) })),
        );
        for (const m of members) {
          const mName = itemLabel(m);
          if (q && !mName.toLowerCase().includes(q) && !gName.toLowerCase().includes(q)) continue;
          tree.append(
            el('button', {
              type: 'button',
              class: 'vs-exp-node vs-exp-child' + (selectedKey === m.id ? ' on' : ''),
              onclick: () => { selectedKey = m.id; draw(); },
            }, el('span', { text: `▪ ${mName}` }), el('span', { class: 'vs-ktag', text: m.shape || m.material || m.type })),
          );
        }
      }

      const visUngrouped = model.ungrouped.filter((u) => !q || itemLabel(u).toLowerCase().includes(q));
      if (visUngrouped.length) {
        tree.append(el('div', { class: 'vs-exp-sec', text: `Ungrouped (${visUngrouped.length})` }));
        for (const u of visUngrouped) {
          tree.append(
            el('button', {
              type: 'button',
              class: 'vs-exp-node' + (selectedKey === u.id ? ' on' : ''),
              onclick: () => { selectedKey = u.id; draw(); },
            }, el('span', { text: `📄 ${itemLabel(u)}` }), el('span', { class: 'vs-ktag', text: u.shape || u.material || u.type })),
          );
        }
      }

      // Right Detail Pane
      const detail = el('div', { class: 'vs-exp-detail' });
      const selectedItem = model.byId.get(selectedKey);
      const isSelectedGroup = selectedItem && model.membersByGroup.has(selectedItem.id);

      if (selectedKey === '__all_links__' || !selectedItem) {
        if (model.groupConnections.length) {
          detail.append(el('div', { class: 'vs-exp-sec', text: `Cross-Group Connections (${model.groupConnections.length})` }));
          for (const ge of model.groupConnections) {
            const lbls = ge.links.map((l) => l.label).filter(Boolean).join(', ');
            detail.append(el('div', { class: 'vs-exp-row' },
              el('span', { text: `📁 ${ge.fromGroupLabel}  →  📁 ${ge.toGroupLabel}${lbls ? ` (${lbls})` : ''}` }),
              el('span', { class: 'vs-ktag', text: `${ge.links.length} link${ge.links.length === 1 ? '' : 's'}` }),
            ));
          }
        }
        detail.append(el('div', { class: 'vs-exp-sec', text: `All Connections (${model.links.length})` }));
        if (!model.links.length) {
          detail.append(el('p', { class: 'fc-dock-tip', text: 'No connections on this page yet.' }));
        } else {
          for (const l of model.links) {
            if (q && !`${l.fromLabel} ${l.label} ${l.toLabel} ${l.fromGroupLabel || ''} ${l.toGroupLabel || ''}`.toLowerCase().includes(q)) continue;
            const fromTag = l.fromGroupLabel ? `[${l.fromGroupLabel}] ${l.fromLabel}` : l.fromLabel;
            const toTag = l.toGroupLabel ? `[${l.toGroupLabel}] ${l.toLabel}` : l.toLabel;
            detail.append(el('div', { class: 'vs-exp-row' },
              el('span', { text: `${fromTag}  —${l.label ? ` ${l.label} ` : ''}→  ${toTag}` }),
              el('button', { type: 'button', class: 'fc-mini-pill', text: 'Focus', onclick: () => focusTopicOnMap(l.fromId) }),
            ));
          }
        }
      } else if (isSelectedGroup) {
        const members = model.membersByGroup.get(selectedItem.id) || [];
        const inc = (model.incomingByItem.get(selectedItem.id) || []).filter((l) => l.fromGroupId !== selectedItem.id);
        const out = (model.outgoingByItem.get(selectedItem.id) || []).filter((l) => l.toGroupId !== selectedItem.id);

        detail.append(
          el('div', { class: 'vs-mm-title', text: `📁 ${itemLabel(selectedItem)}` }),
          el('div', { class: 'vs-exp-actions' },
            el('button', { type: 'button', class: 'fc-mini-pill on', text: 'Focus on Canvas', onclick: () => focusTopicOnMap(selectedItem.id) }),
            el('button', { type: 'button', class: 'fc-mini-pill', text: 'Select All Inside', onclick: () => { mmViewEl.hidden = true; setSelection([selectedItem.id, ...members.map((m) => m.id)]); } }),
            el('button', {
              type: 'button', class: 'fc-mini-pill', text: 'Rename',
              onclick: async () => {
                const next = await window.askText('Rename group', selectedItem.label || '');
                if (next !== null && next.trim()) { pushUndo(); selectedItem.label = next.trim(); save(); render(); draw(); }
              },
            }),
            el('button', { type: 'button', class: 'fc-mini-pill', text: 'Ungroup', onclick: () => { ungroupSelected(selectedItem.id); selectedKey = '__all_links__'; draw(); } }),
          ),
          el('div', { class: 'vs-exp-sec', text: `Contains (${members.length} item${members.length === 1 ? '' : 's'})` }),
        );
        if (!members.length) {
          detail.append(el('p', { class: 'fc-dock-tip', text: 'This group is empty — drag shapes inside it or use Move to Group.' }));
        } else {
          for (const m of members) {
            detail.append(el('div', { class: 'vs-exp-row' },
              el('span', { style: 'cursor:pointer;font-weight:600;', text: itemLabel(m), onclick: () => { selectedKey = m.id; draw(); } }),
              el('span', { class: 'vs-mm-pills' },
                el('button', { type: 'button', class: 'fc-mini-pill', text: 'Focus', onclick: () => focusTopicOnMap(m.id) }),
                el('button', {
                  type: 'button', class: 'fc-mini-pill', text: 'Remove', title: 'Detach from this group',
                  onclick: () => { pushUndo(); delete m.boxId; save(); render(); draw(); },
                }),
              ),
            ));
          }
        }
        detail.append(el('div', { class: 'vs-exp-sec', text: `External Connections (← ${inc.length} In · → ${out.length} Out)` }));
        for (const l of inc) {
          detail.append(el('div', { class: 'vs-exp-row' },
            el('span', { text: `← From ${l.fromGroupLabel ? `[${l.fromGroupLabel}] ` : ''}${l.fromLabel}${l.label ? ` (${l.label})` : ''} → ${l.toLabel}` }),
            el('button', { type: 'button', class: 'fc-mini-pill', text: 'Inspect', onclick: () => { selectedKey = l.fromId; draw(); } }),
          ));
        }
        for (const l of out) {
          detail.append(el('div', { class: 'vs-exp-row' },
            el('span', { text: `→ ${l.fromLabel}${l.label ? ` (${l.label})` : ''} → ${l.toGroupLabel ? `[${l.toGroupLabel}] ` : ''}${l.toLabel}` }),
            el('button', { type: 'button', class: 'fc-mini-pill', text: 'Inspect', onclick: () => { selectedKey = l.toId; draw(); } }),
          ));
        }
      } else {
        const ownerId = model.groupOfItem.get(selectedItem.id) || '';
        const inc = model.incomingByItem.get(selectedItem.id) || [];
        const out = model.outgoingByItem.get(selectedItem.id) || [];
        const grpSel = el('select', { class: 'vs-num', style: 'width:auto;' },
          el('option', { value: '', selected: !ownerId, text: 'No Group (Ungrouped)' }),
          ...model.groups.map((g) => el('option', { value: g.id, selected: ownerId === g.id, text: `📁 ${itemLabel(g)}` })),
        );
        grpSel.addEventListener('change', () => {
          pushUndo();
          if (grpSel.value) selectedItem.boxId = grpSel.value;
          else delete selectedItem.boxId;
          save(); render(); draw();
        });

        detail.append(
          el('div', { class: 'vs-mm-title', text: `📄 ${itemLabel(selectedItem)}` }),
          el('div', { class: 'vs-exp-actions' },
            el('button', { type: 'button', class: 'fc-mini-pill on', text: 'Focus on Canvas', onclick: () => focusTopicOnMap(selectedItem.id) }),
            el('span', { style: 'font-size:11.5px;font-weight:600;', text: 'Group:' }),
            grpSel,
          ),
          el('div', { class: 'vs-exp-sec', text: `Incoming Connections (${inc.length})` }),
          ...(!inc.length ? [el('p', { class: 'fc-dock-tip', text: 'No incoming links.' })] : inc.map((l) => el('div', { class: 'vs-exp-row' },
            el('span', { text: `← ${l.fromGroupLabel ? `[${l.fromGroupLabel}] ` : ''}${l.fromLabel}${l.label ? ` (${l.label})` : ''}` }),
            el('button', { type: 'button', class: 'fc-mini-pill', text: 'Jump', onclick: () => { selectedKey = l.fromId; draw(); } }),
          ))),
          el('div', { class: 'vs-exp-sec', text: `Outgoing Connections (${out.length})` }),
          ...(!out.length ? [el('p', { class: 'fc-dock-tip', text: 'No outgoing links.' })] : out.map((l) => el('div', { class: 'vs-exp-row' },
            el('span', { text: `→ ${l.label ? `(${l.label}) ` : ''}${l.toGroupLabel ? `[${l.toGroupLabel}] ` : ''}${l.toLabel}` }),
            el('button', { type: 'button', class: 'fc-mini-pill', text: 'Jump', onclick: () => { selectedKey = l.toId; draw(); } }),
          ))),
        );
      }

      mmViewEl.append(bar, el('div', { class: 'vs-mm-body' }, el('div', { class: 'vs-explorer' }, tree, detail)));
    };
    draw();
  }

  function renderRibbon() {
    tabBar.innerHTML = '';
    for (const [id, lbl] of TABS) {
      tabBar.append(el('button', {
        type: 'button',
        role: 'tab',
        'data-tab': id,
        'aria-selected': String(ui.tab === id && !ui.ribbonCollapsed),
        class: 'vs-tab' + (id === 'file' ? ' is-file' : '') + (ui.tab === id && !ui.ribbonCollapsed ? ' on' : ''),
        text: lbl,
        onclick: () => {
          if (ui.tab === id && !ui.ribbonCollapsed) ui.ribbonCollapsed = true;
          else { ui.tab = id; ui.ribbonCollapsed = false; }
          renderRibbon();
        },
      }));
    }
    tabBar.append(
      el('span', { class: 'vs-tab-spacer' }),
      el('button', {
        type: 'button',
        class: 'vs-tab-collapse',
        title: ui.ribbonCollapsed ? 'Expand Ribbon' : 'Collapse Ribbon',
        text: ui.ribbonCollapsed ? '▾ Ribbon' : '▴',
        onclick: () => { ui.ribbonCollapsed = !ui.ribbonCollapsed; renderRibbon(); },
      }),
    );

    ribbonWrap.hidden = ui.ribbonCollapsed;
    ribbonBody.innerHTML = '';
    if (ui.ribbonCollapsed) {
      requestAnimationFrame(updateTabArrows);
      return;
    }

    // A saved tab can point at a tab that is now off. Fall back to Network.
    if (!TABS.some(([id]) => id === ui.tab)) ui.tab = 'network';

    if (ui.tab === 'file') {
      // A network map needs three file jobs: keep a copy, open a copy, and a
      // picture of the board. The FlowCraft file tools stay off for now. To
      // bring one back, move its button into a group.
      ribbonBody.append(
        grp('Board file',
          rbtn('save', 'Save a copy', () => saveBoardJson(), { primary: true, tip: 'Save this board as a JSON file you can open again' }),
          rbtn('open', 'Open a file', () => openBoardFile(), { tip: 'Open a board JSON file' }),
          rbtn('png', 'Export PNG', () => exportPng(), { tip: 'Save this board as a PNG picture' }),
        ),
        grp('Picture',
          rbtn('image', 'Import image', () => openImageFile?.(), { tip: 'Place a PNG, JPG, SVG or WebP picture on the board' }),
        ),
        // Switched off: the FlowCraft file tools that a network map does not use.
        // Templates: rbtn('shapes', `All ${TEMPLATE_CATALOG.length} Templates`, ...)
        // Open .vsdx: rbtn('open', 'Open .vsdx', () => openBoardFile(), ...)
        // Save .vsdx: rbtn('save', 'Save .vsdx', downloadVsdx, ...)
        // Selection PNG: sbtn('png', 'Selection PNG', () => exportSelection?.(), ...)
        // Report .md: sbtn('page', 'Report .md', exportSummaryReport, ...)
        // grp('New from Template', ...) with Concept Map, CRM Pipeline, Company Org,
        // SWOT Matrix, Flowchart and Cloud / Net.
      );
    } else if (ui.tab === 'home') {
      const gallery = el('div', { class: 'vs-style-gallery', 'aria-label': 'Shape Styles' },
        ...SHAPE_STYLES.map((st) => el('button', {
          type: 'button',
          class: 'vs-style-chip',
          title: st.name,
          text: st.fill === 'transparent' ? '∅' : 'Aa',
          style: `background:${st.fill === 'transparent' ? 'transparent' : st.fill};border-color:${st.stroke};color:${st.ink}`,
          onclick: () => applyShapeStyle(st),
        })),
      );

      ribbonBody.append(
        grp('Clipboard',
          rbtn('undo', 'Undo', () => undo()),
          rbtn('redo', 'Redo', () => redo()),
          stack(
            sbtn('dup', 'Duplicate', () => duplicateSelection()),
            sbtn('del', 'Delete', () => deleteSelection()),
          ),
        ),
        grp('Tools',
          rbtn('pointer', 'Pointer', () => setTool('select'), { tip: 'Pointer Tool (V)' }),
          rbtn('connector', 'Connector', () => setTool('link'), { tip: 'Visio Orthogonal Connector (L)' }),
          rbtn('chain', 'Link Chain', linkSelectedChain, { tip: 'Connect 2+ selected shapes, notes, or images in sequence' }),
          rbtn('text', 'Text', () => setTool('write'), { tip: 'Text Tool (W)' }),
          stack(
            sbtn('line', 'Line', () => setTool('rule')),
            sbtn('pen', 'Draw', () => setTool('pen')),
          ),
          stack(
            sbtn('fill', 'Fill', () => setTool('fill')),
            sbtn('pan', 'Pan', () => setTool('pan')),
          ),
        ),
        grp('Font',
          stack(
            sbtn(null, 'B', () => styleSelectedText({ toggleBold: true }), { tip: 'Bold' }),
            sbtn(null, 'I', () => styleSelectedText({ toggleItalic: true }), { tip: 'Italic' }),
          ),
          stack(
            sbtn(null, 'A+', () => styleSelectedText({ sizeDelta: 2 }), { tip: 'Increase Font Size' }),
            sbtn(null, 'A−', () => styleSelectedText({ sizeDelta: -2 }), { tip: 'Decrease Font Size' }),
          ),
          stack(
            sbtn(null, 'U', () => styleSelectedText({ toggleUnderline: true }), { tip: 'Underline' }),
            sbtn(null, 'Center', () => styleSelectedText({ align: 'center' }), { tip: 'Center Text' }),
          ),
        ),
        grp('Shape Styles',
          gallery,
          rbtn('format', 'Format', () => openRightPane('format'), { on: ui.rightOpen && ui.rightTab === 'format' }),
        ),
        grp('Arrange',
          stack(
            sbtn('alignL', 'Align Left', () => runArrange('align', 'left')),
            sbtn('alignC', 'Align Center', () => runArrange('align', 'center')),
          ),
          stack(
            sbtn('alignT', 'Align Top', () => runArrange('align', 'top')),
            sbtn('alignM', 'Align Middle', () => runArrange('align', 'middle')),
          ),
          stack(
            sbtn('distH', 'Distribute H', () => runArrange('dist', 'h')),
            sbtn('distV', 'Distribute V', () => runArrange('dist', 'v')),
          ),
          stack(
            sbtn('size', 'Match Size', () => runArrange('match', 'both')),
            sbtn('rotate', 'Rotate 90°', () => rotateSelection(90)),
          ),
          stack(
            sbtn('front', 'Bring Front', () => reorderSelection('front')),
            sbtn('back', 'Send Back', () => reorderSelection('back')),
          ),
          stack(
            sbtn('rect', 'Group', groupSelectedItems, { tip: 'Wrap selected items into a named Group container' }),
            sbtn('del', 'Ungroup', () => ungroupSelected(), { tip: 'Release items from selected Group container' }),
          ),
          rbtn('layers', 'Explorer', () => openGroupExplorer(), { tip: 'Open Group & Connection Explorer (inspect groups, contents & cross-group links)' }),
        ),
      );
    } else if (ui.tab === 'insert') {
      ribbonBody.append(
        grp('Diagram Parts',
          rbtn('swim', 'Swimlane', () => addFlow('swimlane')),
          rbtn('rect', 'Container', () => addMaterial('frame')),
          rbtn('shapes', 'Shapes', () => studioDock?.openTab('shapes')),
          rbtn('star', 'My Holder', () => studioDock?.openTab('holder')),
        ),
        grp('Papers & Post-its',
          rbtn('page', 'All Papers', () => studioDock?.openTab('papers'), { primary: true, tip: 'Open full Papers, Notebooks, Binders & 12 Post-it Colors shelf' }),
          rbtn('rect', 'Post-it', () => addMaterial('note'), { tip: 'Place a Post-it Sticky Note' }),
          stack(
            sbtn('page', '3-Hole Lined', () => addMaterial('punched3'), { tip: 'Full sheet 3-hole punched US Letter lined paper' }),
            sbtn('ruler', 'Graph Paper', () => addMaterial('graph'), { tip: '1 cm Graph / Engineering paper sheet' }),
          ),
          stack(
            sbtn('page', 'Legal Pad', () => addMaterial('legalPad'), { tip: 'Yellow ruled Legal Pad' }),
            sbtn('page', 'Index Card', () => addMaterial('indexCard'), { tip: 'Ruled 3×5 Index Card' }),
          ),
        ),
        grp('Notebooks & Folders',
          stack(
            sbtn('open', 'File Folder', () => addMaterial('fileFolder'), { tip: 'Manila File Folder (holds notes & papers inside)' }),
            sbtn('layers', 'Ring Binder', () => addMaterial('binder'), { tip: '3-Ring Binder with lined sheet' }),
          ),
          stack(
            sbtn('page', 'Spiral Note', () => addMaterial('spiralNotebook'), { tip: 'Wire-bound Spiral Notebook' }),
            sbtn('rect', '11″ Tablet', () => addMaterial('tablet'), { tip: '11-inch Tablet writing surface' }),
          ),
          stack(
            sbtn('page', 'Tracing', () => addMaterial('tracing')),
            sbtn('layers', 'Clear Film', () => addMaterial('film')),
          ),
        ),
        grp('Pictures & Media',
          rbtn('image', 'Picture', () => openImageFile?.(), { tip: 'Insert image file (PNG, JPG, SVG, WebP)' }),
          rbtn('linkUrl', 'Image URL', () => linkImage?.(), { tip: 'Insert image from web URL' }),
        ),
        grp('Studio Trays',
          stack(
            sbtn('pen', 'Pens & Tools', () => studioDock?.openTab('pens')),
            sbtn('fill', '32 Colors', () => studioDock?.openTab('colors')),
          ),
          stack(
            sbtn('connector', 'Lines', () => studioDock?.openTab('lines')),
            sbtn('page', 'New Page', () => newBoard()),
          ),
        ),
      );
    } else if (ui.tab === 'design') {
      ribbonBody.append(
        grp('Themes',
          ...VISIO_THEMES.map((t) => el('button', {
            type: 'button',
            class: 'vs-theme-btn',
            title: `Apply ${t.name}`,
            onclick: () => applyTheme(t),
          },
            el('span', { class: 'vs-theme-swatch', style: `background:${t.fills[0] === 'transparent' ? '#fff' : t.fills[0]};border-color:${t.stroke}` }),
            el('span', { text: t.name.split(' ')[0] }),
          )),
        ),
        grp('Page Setup',
          rbtn('page', PAGE_SIZES[ui.pageSize].name.split(' ')[0], () => {
            const keys = Object.keys(PAGE_SIZES);
            ui.pageSize = keys[(keys.indexOf(ui.pageSize) + 1) % keys.length];
            syncPageFrame();
            renderRibbon();
            setStatus(`Page size: ${PAGE_SIZES[ui.pageSize].name}`);
          }),
          stack(
            sbtn('rect', ui.landscape ? 'Landscape' : 'Portrait', () => {
              ui.landscape = !ui.landscape;
              syncPageFrame();
              renderRibbon();
            }),
            sbtn('theme', board().surface === 'black' ? 'Dark Theme' : 'Light Theme', () => {
              setSurface(board().surface === 'black' ? 'white' : 'black');
              renderRibbon();
            }),
          ),
        ),
        grp('Layout',
          rbtn('layoutTB', 'Top-Down', () => runAutoLayout('TB')),
          rbtn('layoutLR', 'Left-Right', () => runAutoLayout('LR')),
          rbtn('undo', 'Original', restoreOriginalLayout, { tip: 'Restore original hand-arranged Visio positions & connectors' }),
        ),
        grp('Connectors',
          rbtn('connector', 'Orthogonal', () => setConnectorRouting('orthogonal'), { tip: 'Right-angle Visio orthogonal connectors' }),
          stack(
            sbtn('line', 'Straight', () => setConnectorRouting('straight')),
            sbtn('curved', 'Curved', () => setConnectorRouting('curved')),
          ),
        ),
      );
    } else if (ui.tab === 'data') {
      ribbonBody.append(
        grp('Shape Data',
          rbtn('data', 'Data Pane', () => openRightPane('data'), { on: ui.rightOpen && ui.rightTab === 'data' }),
          rbtn('badge', 'Data Badges', () => { ui.showDataBadges = !ui.showDataBadges; syncDataBadges(); renderRibbon(); }, { on: ui.showDataBadges, tip: 'Show Visio Data Graphics badges on shapes with Shape Data' }),
          rbtn('save', 'Export CSV', exportShapeDataCsv),
        ),
        grp('Quick Properties',
          stack(
            sbtn('net', '+ IP Address', () => addQuickProp('IP', '192.168.43.8')),
            sbtn('org', '+ Owner', () => addQuickProp('Owner', 'Team')),
          ),
          stack(
            sbtn('check', '+ Status', () => addQuickProp('Status', 'Active')),
            sbtn('page', '+ Notes', () => addQuickProp('Notes', '')),
          ),
        ),
      );
    } else if (ui.tab === 'process') {
      ribbonBody.append(
        grp('Boolean Logic',
          rbtn('yesno', '+ YES / NO', runAddYesNo, { tip: 'Add a YES / NO decision diamond & color-coded branches from selected shape' }),
          rbtn('play', sim.active ? 'Stop Sim' : 'Simulate', () => (sim.active ? stopLogicSim() : startLogicSim()), { primary: !sim.active, on: sim.active, tip: 'Walk through YES / NO logic paths live step-by-step' }),
          stack(
            sbtn('rules', '+ Formula', addFormulaNode, { tip: 'Add math (A+B, A-B, A×B, A/B) or boolean (AND, OR, NAND, NOR, XOR, XNOR, IMPLIES, MAJORITY, ATLEAST, IF)' }),
            sbtn('check', 'Evaluate', runEvaluateBoardLogic, { tip: 'Recalculate all formula & boolean gate nodes on this page' }),
          ),
          rbtn('outline', 'Truth Table', openTruthTable, { tip: 'Generate interactive Truth Table for standard & non-standard boolean logic' }),
        ),
        grp('Logic Templates',
          stack(
            sbtn('net', 'Web Traffic', () => loadLogicTemplate('traffic'), { tip: 'Web Traffic & Conversion Funnel (YES/NO)' }),
            sbtn('rules', 'Server Logic', () => loadLogicTemplate('server'), { tip: 'Computer / Server Request Logic (Rate Limit -> Auth -> Cache)' }),
          ),
          stack(
            sbtn('check', 'Go / No-Go', () => loadLogicTemplate('planner'), { tip: 'Project Go / No-Go Decision Planner' }),
            sbtn('html5', 'Formula Lab', loadFormulaTemplate, { tip: 'Live A/B Math (A+B, A×B, A/B) & IF A>B Boolean Gate template' }),
          ),
        ),
        grp('AutoConnect',
          rbtn('stepR', 'Add Step →', () => autoConnectNext('e', 'process')),
          rbtn('stepD', 'Add Step ↓', () => autoConnectNext('s', 'process')),
          rbtn('flow', 'Decision ↓', () => autoConnectNext('s', 'decision')),
          rbtn('chain', 'Link Chain', linkSelectedChain, { tip: 'Connect 2+ selected objects in sequence' }),
        ),
        grp('Diagram Validation',
          rbtn('check', 'Check Diagram', runValidate),
          rbtn('swim', 'Swimlane', () => addFlow('swimlane')),
        ),
      );
    } else if (ui.tab === 'mindmap') {
      ribbonBody.append(
        grp('Templates',
          rbtn('mindmap', 'Project Map', () => loadMindMapTemplate('project'), { primary: true, tip: 'Load Enterprise Project Mind Map with tasks, roll-ups & dates' }),
          stack(
            sbtn('gantt', 'Roadmap', () => loadMindMapTemplate('roadmap')),
            sbtn('flow', 'Fishbone', () => loadMindMapTemplate('fishbone')),
          ),
        ),
        grp('Topics',
          rbtn('subtopic', 'Subtopic', () => addMindSubtopic(), { tip: 'Add Subtopic (Tab)' }),
          stack(
            sbtn('stepD', 'Sibling', () => addMindSibling(), { tip: 'Add Sibling Topic (Alt+Enter)' }),
            sbtn('rect', 'Boundary', addMindBoundary, { tip: 'Wrap selected branch in a MindManager Boundary' }),
          ),
        ),
        grp('Layouts',
          rbtn('undo', 'Original', restoreOriginalLayout, { on: !board()?._origLayout && ui.mmView === 'map', tip: 'Return to the original Visio layout & orthogonal connectors' }),
          rbtn('mindmap', 'Radial', () => runMindLayout('radial')),
          stack(
            sbtn('stepR', 'Right Map', () => runMindLayout('right')),
            sbtn('org', 'Org Tree', () => runMindLayout('org')),
          ),
          rbtn('flow', 'Fishbone', () => runMindLayout('fishbone')),
        ),
        grp('Enterprise Views',
          rbtn('rect', 'Visio View', () => setMindView('map'), { on: ui.mmView === 'map', tip: 'Return to main Visio canvas' }),
          rbtn('kanban', 'Kanban', () => setMindView('kanban'), { on: ui.mmView === 'kanban', tip: 'Agile Kanban Board synced with Mind Map topics' }),
          rbtn('gantt', 'Gantt', () => setMindView('gantt'), { on: ui.mmView === 'gantt', tip: 'Project Gantt Timeline with rolled-up parent bars' }),
          rbtn('outline', 'Outline', () => setMindView('outline'), { on: ui.mmView === 'outline', tip: 'Hierarchical Outline view' }),
        ),
        grp('Intelligence',
          rbtn('format', 'Task Info', () => openRightPane('task'), { on: ui.rightOpen && ui.rightTab === 'task', tip: 'Edit Priority, Progress, Owner, Dates, Cost & Notes' }),
          rbtn('rollup', 'Roll-Up', runRollups, { tip: 'Roll up Progress %, Cost $, Effort & Dates from subtopics to parents' }),
          rbtn('rules', 'SmartRules', runSmartRules, { tip: 'Apply IF-THEN conditional formatting (P1, Done, Blocked, Overdue, Budget)' }),
        ),
        grp('Publish & OPML',
          stack(
            sbtn('save', 'Export OPML', downloadOpml),
            sbtn('open', 'Import OPML/MD', () => opmlInput.click()),
          ),
          stack(
            sbtn('page', 'Markdown', downloadMarkdown),
            sbtn('html5', 'HTML5 Map', downloadHtml5, { tip: 'Export standalone interactive HTML5 Mind Map' }),
          ),
        ),
      );
    } else if (ui.tab === 'review') {
      const b = board();
      const activeSheet = b?.sheet || 'base';
      const sheetObj = (b?.sheets || []).find((s) => s.id === activeSheet);
      const isBackSide = Boolean(sheetObj && sheetObj.kind !== 'board' && sheetObj.side === 'back');
      const targetOverlay = activeSheet === 'film' ? 'film' : 'tracing';
      ribbonBody.append(
        grp('Comments',
          rbtn('comment', 'Callout', () => addFlow('callout')),
          rbtn('rect', 'Sticky Note', () => addMaterial('note')),
        ),
        grp('Tracing Paper & Film',
          rbtn('page', 'Tracing Paper', () => {
            if (toggleSheet) toggleSheet('tracing', true);
            if (setSheet) setSheet('tracing');
            renderRibbon();
          }, { on: activeSheet === 'tracing', tip: 'Sketch review feedback on Tracing Paper without altering the main board' }),
          rbtn('layers', 'Clear Film', () => {
            if (toggleSheet) toggleSheet('film', true);
            if (setSheet) setSheet('film');
            renderRibbon();
          }, { on: activeSheet === 'film', tip: 'Overlay annotations on Clear Film' }),
          rbtn('rotate', isBackSide ? 'Back Side' : 'Flip Side', () => {
            flipSheetSide?.(targetOverlay);
            renderRibbon();
          }, { on: isBackSide, tip: 'Flip Tracing Paper or Clear Film between Front and Back side (opposite side stays locked & visible through the sheet)' }),
          rbtn('rect', 'Base Board', () => {
            if (setSheet) setSheet('base');
            renderRibbon();
          }, { on: activeSheet === 'base' }),
        ),
        grp('Transfer & Back Side',
          stack(
            sbtn('dup', 'Copy → Back', () => { copySelectionToSheet?.(targetOverlay, 'back'); renderRibbon(); }, { tip: 'Copy selection onto the Back side of Tracing/Film so you can modify it without changing the Front layout' }),
            sbtn('commit', 'Move → Back', () => { moveSelectionToSheet?.(targetOverlay, 'back'); renderRibbon(); }, { tip: 'Move selection onto the Back side of Tracing/Film' }),
          ),
          stack(
            sbtn('dup', 'Copy → Board', () => copySelectionToSheet?.('base'), { tip: 'Copy selected overlay items onto the main board' }),
            sbtn('commit', 'Move → Board', () => moveSelectionToSheet?.('base'), { tip: 'Move selected overlay items onto the main board' }),
          ),
          stack(
            sbtn('check', 'Commit Sheet', () => commitSheetToBoard?.(activeSheet !== 'base' ? activeSheet : 'tracing', 'copy'), { tip: 'Copy all items on the current overlay sheet onto the board' }),
            sbtn('star', 'Carry Sheet', () => carrySheetToHolder?.(activeSheet !== 'base' ? activeSheet : 'tracing'), { tip: 'Save overlay sheet into My Holder to reuse on other boards' }),
          ),
          rbtn('layers', 'Snapshot', snapshotScenario, { tip: 'Save current board & live results as a named Scenario overlay sheet for side-by-side comparison' }),
        ),
      );
    } else if (ui.tab === 'network') {
      // The NetCraft menu: the scan supplies devices, the map supplies the look.
      const nc = () => window.NetCraft;
      // NetCraft loads just after the ribbon, so read its saved flags until it
      // is here. A button never shows off while its mode is on.
      const flag = (key, fallback) => {
        try {
          const v = localStorage.getItem(key);
          return v == null ? fallback : v === '1';
        } catch { return fallback; }
      };
      const facts = () => (nc() ? nc().facts() : flag('netcraft.facts', true));
      const lean = () => (nc() ? nc().lean() : flag('netcraft.lean', false));
      const run = (name) => {
        const api = nc();
        if (!api || typeof api[name] !== 'function') return setStatus('NetCraft is still starting.');
        api[name]();
      };
      ribbonBody.append(
        grp('Scan',
          rbtn('play', 'Scan now', () => run('scanNow'), { primary: true, tip: 'Ask PluginsCraft to scan the network now' }),
          rbtn('check', 'Add devices', () => run('place'), { tip: 'One tile for each device not yet on this board — one undo step' }),
          stack(
            sbtn('pause', 'Stop', () => run('scanStop'), { tip: 'Stop the scan the server is working on' }),
            sbtn('net', 'Refresh', () => run('refresh')),
          ),
          stack(
            sbtn('page', 'Use sample', () => run('useSample')),
            sbtn('layers', 'Forget links', () => run('forget')),
          ),
        ),
        grp('Show',
          rbtn('net', 'Fan out', () => run('fanOut'), { tip: 'One device in the middle, every wire to the outside, so each one is easy to pick' }),
          rbtn('net', 'Path…', () => run('openPath'), { tip: 'The shortest chain of needs between two device tiles' }),
          rbtn('layers', 'Debug…', () => run('openDebug'), { tip: 'The log of every scan, sort, record write and link, with the data flow' }),
          rbtn('badge', 'Properties', () => run('openProps'), { tip: 'The facts of the selected object, in a window of their own' }),
          rbtn('net', 'Pin', () => run('addCable'), { tip: 'A small pin a line can pass through or end on' }),
          rbtn('badge', 'Facts', () => { run('toggleFacts'); renderRibbon(); }, { on: facts(), tip: 'Maker, open ports and last seen on each tile' }),
          rbtn('fit', 'Lean view', () => {
            run('toggleLean');
            if (lean() && ['insert', 'design', 'process', 'mindmap', 'review'].includes(ui.tab)) ui.tab = 'network';
            renderRibbon();
          }, { on: lean(), tip: 'Hide sheets, pens and the tools a network map does not use' }),
        ),
      );
    } else if (ui.tab === 'scan') {
      // Scan is a process of its own: the targets, the run and what came back.
      const run = (name) => {
        const api = window.NetCraft;
        if (!api || typeof api[name] !== 'function') return setStatus('NetCraft is still starting.');
        api[name]();
      };
      ribbonBody.append(
        grp('Scan',
          rbtn('play', 'Scan now', () => run('scanNow'), { primary: true, tip: 'Start a scan on the PluginsCraft server' }),
          stack(
            sbtn('pause', 'Stop', () => run('scanStop')),
            sbtn('net', 'Refresh', () => run('refresh')),
          ),
          rbtn('page', 'Scan setup', () => run('openScan'), { tip: 'The address rows, the ports and the presets, in their own window' }),
        ),
        grp('After the scan',
          rbtn('check', 'Add missing', () => run('place'), { tip: 'One tile for each device not yet on this board' }),
          stack(
            sbtn('layers', 'Use sample', () => run('useSample')),
            sbtn('check', 'Forget links', () => run('forget')),
          ),
          rbtn('net', 'Pin', () => run('addCable'), { tip: 'A small pin a line can pass through or end on' }),
        ),
        grp('Result',
          rbtn('badge', 'Status…', () => run('openStatus'), { tip: 'Every device in a list you can read on a phone' }),
        ),
      );
    } else if (ui.tab === 'import') {
      // Import is a process of its own: the rows in, the join, the result.
      const run = (name) => {
        const api = window.NetCraft;
        if (!api || typeof api[name] !== 'function') return setStatus('NetCraft is still starting.');
        api[name]();
      };
      ribbonBody.append(
        grp('Rows',
          rbtn('page', 'Import window', () => run('openImport'), { primary: true, tip: 'Paste the rows or choose the file, then read the report' }),
          stack(
            sbtn('open', 'Choose file…', () => run('importFile')),
            sbtn('save', 'Paste rows', () => run('importPaste')),
          ),
        ),
        grp('Join',
          rbtn('check', 'By IP address', () => run('importIp'), { tip: 'A row finds the device with the same address' }),
          rbtn('check', 'By MAC address', () => run('importMac'), { tip: 'A row finds the device with the same hardware address' }),
        ),
        grp('Run',
          rbtn('play', 'Import rows', () => run('importRun'), { primary: true, tip: 'Join the rows in the window to the devices the scan knows' }),
          rbtn('layers', 'Clear imported', () => run('importClear'), { tip: 'Drop the rows this browser keeps' }),
        ),
      );
    } else if (ui.tab === 'defaults') {
      // Defaults is a process of its own: what a new object gets.
      const run = (name) => {
        const api = window.NetCraft;
        if (!api || typeof api[name] !== 'function') return setStatus('NetCraft is still starting.');
        api[name]();
      };
      ribbonBody.append(
        grp('New objects',
          rbtn('badge', 'Defaults window', () => run('openDefaults'), { primary: true, tip: 'The badges and the words a new tile gets' }),
          rbtn('check', 'The 3 defaults', () => run('defaultReset'), { tip: 'Title first, icon inside, icon outside' }),
        ),
        grp('Tile size',
          rbtn('page', 'Small', () => run('defaultSmall'), { tip: 'A new tile is 120 px high' }),
          rbtn('page', 'Normal', () => run('defaultNormal'), { tip: 'A new tile is 156 px high' }),
          rbtn('page', 'Large', () => run('defaultLarge'), { tip: 'A new tile is 196 px high' }),
        ),
        grp('Properties',
          rbtn('badge', 'Selected object…', () => run('openProps'), { tip: 'The facts of the selected object, in their own window' }),
        ),
      );
    } else if (ui.tab === 'view') {
      ribbonBody.append(
        grp('Show',
          rbtn('ruler', 'Rulers', () => { ui.showRulers = !ui.showRulers; syncRulers(); renderRibbon(); }, { on: ui.showRulers }),
          rbtn('page', 'Page Sheet', () => { ui.showPageFrame = !ui.showPageFrame; syncPageFrame(); renderRibbon(); }, { on: ui.showPageFrame }),
          stack(
            sbtn('stepR', 'AutoConnect', () => { ui.showAutoConnect = !ui.showAutoConnect; syncAutoConnect(); renderRibbon(); }, { on: ui.showAutoConnect }),
            sbtn('badge', 'Data Badges', () => { ui.showDataBadges = !ui.showDataBadges; syncDataBadges(); renderRibbon(); }, { on: ui.showDataBadges }),
          ),
          stack(
            sbtn('shapes', 'Shapes Pane', () => studioDock?.openTab('shapes')),
            sbtn('format', 'Task Pane', () => { ui.rightOpen = !ui.rightOpen; syncRightPane(); renderRibbon(); }, { on: ui.rightOpen }),
          ),
          rbtn('layers', 'Explorer', () => openGroupExplorer(), { tip: 'Open 2-pane Group & Connection Explorer' }),
        ),
        grp('Zoom',
          rbtn('fit', 'Fit Window', () => fitView()),
          rbtn('undo', 'Start Point', goToStartPoint, { tip: 'Jump back to original start point (0, 0) at 100% with current content' }),
          rbtn('map', 'Pan & Zoom', () => openRightPane('map'), { on: ui.rightOpen && ui.rightTab === 'map' }),
          stack(
            sbtn(null, '100%', () => { board().view.scale = 1; render(); }),
            sbtn(null, '75%', () => { board().view.scale = 0.75; render(); }),
          ),
        ),
        grp('Workspace Mode',
          rbtn('fit', 'Focus Mode', () => setFocusMode(!ui.focusMode), { on: ui.focusMode, tip: 'Hide sidebars & ribbon for distraction-free canvas work' }),
          rbtn('play', 'Present', startPresentation, { tip: 'Fullscreen presentation mode' }),
        ),
      );
    }
    trimRibbon();
    requestAnimationFrame(() => {
      updateRibbonArrows();
      updateTabArrows();
    });
  }

  // NetCraft: the FlowCraft groups and buttons that a network map does not use.
  // They are built above and hidden here, so a name taken off these lists
  // brings the item back. Nothing is deleted.
  const HIDDEN_GROUPS = {
    home: ['Shape Styles'],
    insert: ['Notebooks & Folders'],
    design: ['Themes'],
    data: ['Shape Data'],
  };
  const HIDDEN_BUTTONS = {
    insert: ['Swimlane', 'Container', '3-Hole Lined', 'Graph Paper', 'Legal Pad', 'Index Card'],
    review: ['Callout'],
    // NetCraft: Visio glue, shape data badges, the group explorer, the start
    // point and the slide show serve a drawing, not a network map. Rulers, the
    // page sheet, the panes, zoom and focus mode stay.
    view: ['AutoConnect', 'Data Badges', 'Explorer', 'Start Point', 'Present'],
  };

  function trimRibbon() {
    if (!NETCRAFT_CLEAN_RIBBON) return;
    for (const g of ribbonBody.querySelectorAll('.vs-group')) {
      const lbl = (g.querySelector('.vs-group-lbl')?.textContent || '').trim();
      if ((HIDDEN_GROUPS[ui.tab] || []).includes(lbl)) g.style.display = 'none';
    }
    const labels = HIDDEN_BUTTONS[ui.tab] || [];
    if (!labels.length) return;
    for (const b of ribbonBody.querySelectorAll('.vs-rbtn, .vs-sbtn')) {
      const lbl = (b.querySelector('.vs-rlbl, span:last-child')?.textContent || '').trim();
      if (labels.includes(lbl)) b.style.display = 'none';
    }
  }

  function addQuickProp(k, v) {
    const sel = [...getSelection()].map(itemById).filter((i) => i && (i.type === 'box' || i.type === 'note'));
    if (!sel.length) return setStatus('Select a shape first to add Shape Data.');
    pushUndo();
    for (const it of sel) {
      if (!it.data || typeof it.data !== 'object') it.data = {};
      it.data[k] = v;
    }
    save();
    openRightPane('data');
    setStatus(`Added Shape Data field "${k}".`);
  }

  ribbonShell.append(tabBarWrap, ribbonWrap);
  const topbar = document.querySelector('header.topbar');
  if (topbar && topbar.parentNode) {
    topbar.parentNode.insertBefore(ribbonShell, topbar.nextSibling);
  }

  // Mount Circular TOUCH Toggle in Titlebar
  const topActions = topbar?.querySelector('.top-actions');
  if (topActions) {
    topActions.insertBefore(touchBtn, topActions.firstChild);
  }

  // ------------------------------------------------------- 1a. Customizable Microsoft Office Quick Access Toolbar (QAT)
  const QAT_COMMANDS = [
    { id: 'saveVsdx', label: 'Save Visio (.vsdx)', ico: 'save', run: downloadVsdx },
    { id: 'undo', label: 'Undo', ico: 'undo', run: () => undo() },
    { id: 'redo', label: 'Redo', ico: 'redo', run: () => redo() },
    { id: 'print', label: 'Print / PDF', ico: 'print', run: printDiagram },
    { id: 'exportPng', label: 'Export PNG', ico: 'png', run: () => exportPng() },
    { id: 'group', label: 'Group Selected', ico: 'rect', run: groupSelectedItems },
    { id: 'ungroup', label: 'Ungroup Selected', ico: 'del', run: () => ungroupSelected() },
    { id: 'explorer', label: 'Group & Connection Explorer', ico: 'layers', run: () => openGroupExplorer() },
    { id: 'templates', label: 'All Templates Gallery', ico: 'shapes', run: () => openTemplateGallery('All') },
    { id: 'simulate', label: 'Simulate YES/NO Logic', ico: 'play', run: () => (sim.active ? stopLogicSim() : startLogicSim()) },
    { id: 'truthTable', label: 'Truth Table Generator', ico: 'outline', run: openTruthTable },
    { id: 'fit', label: 'Fit Window', ico: 'fit', run: () => fitView() },
    { id: 'startPoint', label: 'Start Point (0,0)', ico: 'undo', run: goToStartPoint },
    { id: 'useAsBase', label: 'Use as Base (Set=100%)', ico: 'size', run: bakeViewAsBase },
    { id: 'focus', label: 'Focus Mode', ico: 'fit', run: () => setFocusMode(!ui.focusMode) },
    { id: 'insertPic', label: 'Insert Picture', ico: 'image', run: () => openImageFile?.() },
    { id: 'postit', label: 'Insert Post-it Note', ico: 'rect', run: () => addMaterial('note') },
    { id: 'copyPng', label: 'Copy Diagram PNG', ico: 'copyImg', run: copyDiagramPng },
    { id: 'exportSvg', label: 'Export SVG', ico: 'svg', run: () => exportSvg() },
  ];
  // NetCraft: the quick bar keeps the jobs the map uses. FlowCraft-only
  // commands stay in QAT_COMMANDS, and are skipped below by QAT_HIDDEN.
  const DEFAULT_QAT = NETCRAFT_CLEAN_RIBBON
    ? ['undo', 'redo', 'exportPng', 'group', 'ungroup']
    : ['undo', 'redo', 'saveVsdx', 'print', 'exportPng'];
  const QAT_HIDDEN = new Set(['saveVsdx', 'print', 'templates', 'simulate', 'truthTable', 'exportSvg', 'copyPng']);

  let qatIds = DEFAULT_QAT.slice();
  try {
    const savedQat = JSON.parse(localStorage.getItem('flowcraft.qat') || 'null');
    if (Array.isArray(savedQat) && savedQat.length) qatIds = savedQat;
  } catch {}

  function saveQat() {
    try { localStorage.setItem('flowcraft.qat', JSON.stringify(qatIds)); } catch {}
  }

  function toggleQatPin(cmdId) {
    if (qatIds.includes(cmdId)) qatIds = qatIds.filter((id) => id !== cmdId);
    else qatIds.push(cmdId);
    saveQat();
    renderQat();
  }

  const qatBar = el('div', { id: 'vs-qat', role: 'toolbar', 'aria-label': 'Quick Access Toolbar' });
  const qatMenu = el('div', { id: 'vs-qat-menu', role: 'menu', hidden: true });
  const brandEl = topbar?.querySelector('.brand');
  if (brandEl && brandEl.parentNode) {
    brandEl.parentNode.insertBefore(qatBar, brandEl.nextSibling);
  }

  function renderQat() {
    qatBar.innerHTML = '';
    for (const id of qatIds) {
      if (NETCRAFT_CLEAN_RIBBON && QAT_HIDDEN.has(id)) continue;
      const cmd = QAT_COMMANDS.find((c) => c.id === id);
      if (!cmd) continue;
      qatBar.append(el('button', {
        type: 'button',
        class: 'vs-qat-btn',
        title: cmd.label,
        'aria-label': cmd.label,
        onclick: cmd.run,
      }, svgIco(cmd.ico)));
    }
    const caret = el('button', {
      type: 'button',
      class: 'vs-qat-btn vs-qat-caret',
      title: 'Customize Quick Access Toolbar (add or remove icons)',
      'aria-label': 'Customize Quick Access Toolbar',
      'aria-expanded': String(!qatMenu.hidden),
      text: '▾',
      onclick: (ev) => {
        ev.stopPropagation();
        qatMenu.hidden = !qatMenu.hidden;
        if (!qatMenu.hidden) renderQatMenu();
        caret.setAttribute('aria-expanded', String(!qatMenu.hidden));
      },
    });
    qatBar.append(caret, qatMenu);
  }

  function renderQatMenu() {
    qatMenu.innerHTML = '';
    qatMenu.append(el('div', { class: 'vs-qat-menu-title', text: 'Customize Quick Access Toolbar' }));
    for (const cmd of QAT_COMMANDS) {
      if (NETCRAFT_CLEAN_RIBBON && QAT_HIDDEN.has(cmd.id)) continue;
      const on = qatIds.includes(cmd.id);
      qatMenu.append(el('button', {
        type: 'button',
        class: 'vs-qat-opt',
        role: 'menuitemcheckbox',
        'aria-checked': String(on),
        onclick: (ev) => {
          ev.stopPropagation();
          toggleQatPin(cmd.id);
          renderQatMenu();
        },
      },
        el('span', { class: 'vs-qat-chk', text: on ? '✓' : '' }),
        el('span', { text: cmd.label }),
      ));
    }
  }

  window.addEventListener('pointerdown', (ev) => {
    if (!qatMenu.hidden && !qatBar.contains(ev.target)) qatMenu.hidden = true;
  });
  renderQat();

  // Mount Office "Tell me what you want to do" Quick-Search (Alt+Q / Ctrl+K)
  const tellMeWrap = el('div', { id: 'vs-tellme-wrap' });
  const tellMeIconWrap = document.createElement('span');
  tellMeIconWrap.innerHTML = '<svg id="vs-tellme-ico" viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M13 13l4 4"/></svg>';
  const tellMeInput = el('input', {
    id: 'vs-tellme',
    type: 'search',
    autocomplete: 'off',
    placeholder: 'Tell me what you want to do... (Alt+Q)',
    'aria-label': 'Tell me what you want to do',
  });
  const tellMePop = el('div', { id: 'vs-tellme-pop', role: 'listbox', hidden: true });
  tellMeWrap.append(tellMeIconWrap.firstChild, tellMeInput, tellMePop);
  const toolsArea = topbar?.querySelector('.tools');
  if (toolsArea) toolsArea.append(tellMeWrap);

  function buildTellMeCatalog() {
    const entries = [
      { label: 'Save Visio (.vsdx)', cat: 'File', run: downloadVsdx },
      { label: 'Open Visio (.vsdx) or JSON', cat: 'File', run: () => openBoardFile() },
      { label: 'Export SVG', cat: 'Export', run: () => exportSvg() },
      { label: 'Export PNG', cat: 'Export', run: () => exportPng() },
      { label: 'Export Selection PNG', cat: 'Export', run: () => exportSelection?.() },
      { label: 'Export Summary Report (.md)', cat: 'Export', run: exportSummaryReport },
      { label: 'Snapshot Scenario onto Tracing Sheet', cat: 'Review', run: snapshotScenario },
      { label: 'Toggle Focus Mode (Distraction-Free)', cat: 'View', run: () => setFocusMode(!ui.focusMode) },
      { label: 'Start Fullscreen Presentation', cat: 'View', run: startPresentation },
      { label: 'Copy Diagram PNG to Clipboard', cat: 'Export', run: copyDiagramPng },
      { label: 'Print / Save PDF', cat: 'File', run: printDiagram },
      { label: 'Insert Picture (Image File)', cat: 'Insert', run: () => openImageFile?.() },
      { label: 'Insert Image from URL', cat: 'Insert', run: () => linkImage?.() },
      { label: 'Insert Post-it Sticky Note', cat: 'Papers', run: () => addMaterial('note') },
      { label: 'Insert 3-Hole Punched Lined Paper', cat: 'Papers', run: () => addMaterial('punched3') },
      { label: 'Insert 2-Hole A4 Paper', cat: 'Papers', run: () => addMaterial('punched2') },
      { label: 'Insert Graph Paper (1 cm)', cat: 'Papers', run: () => addMaterial('graph') },
      { label: 'Insert Yellow Legal Pad', cat: 'Papers', run: () => addMaterial('legalPad') },
      { label: 'Insert Manila File Folder', cat: 'Papers', run: () => addMaterial('fileFolder') },
      { label: 'Insert Ring Binder', cat: 'Papers', run: () => addMaterial('binder') },
      { label: 'Insert Spiral Notebook', cat: 'Papers', run: () => addMaterial('spiralNotebook') },
      { label: 'Insert 11″ Tablet', cat: 'Papers', run: () => addMaterial('tablet') },
      { label: 'Open Papers, Notebooks & Post-its Shelf', cat: 'Papers', run: () => studioDock?.openTab('papers') },
      { label: 'Link Selected Objects (Chain)', cat: 'Tools', run: linkSelectedChain },
      { label: 'Connectors: Orthogonal (Right-Angle)', cat: 'Design', run: () => setConnectorRouting('orthogonal') },
      { label: 'Connectors: Straight', cat: 'Design', run: () => setConnectorRouting('straight') },
      { label: 'Connectors: Curved', cat: 'Design', run: () => setConnectorRouting('curved') },
      { label: 'Toggle Data Graphics Badges', cat: 'Data', run: () => { ui.showDataBadges = !ui.showDataBadges; syncDataBadges(); renderRibbon(); } },
      { label: 'Toggle AutoConnect Arrows', cat: 'View', run: () => { ui.showAutoConnect = !ui.showAutoConnect; syncAutoConnect(); renderRibbon(); } },
      { label: 'Export Shape Data CSV', cat: 'Data', run: exportShapeDataCsv },
      { label: 'Check Diagram (Validate)', cat: 'Process', run: runValidate },
      { label: 'Add YES / NO Decision Branch', cat: 'Logic', run: runAddYesNo },
      { label: 'Start YES / NO Logic Simulator', cat: 'Logic', run: startLogicSim },
      { label: 'Add Formula / Logic Gate (A+B, IF, AND, OR)', cat: 'Logic', run: addFormulaNode },
      { label: 'Evaluate All Formulas & Logic Gates', cat: 'Logic', run: runEvaluateBoardLogic },
      { label: 'Open Boolean Truth Table Generator', cat: 'Logic', run: openTruthTable },
      { label: 'Template: Formula & Boolean Logic Lab', cat: 'Logic', run: loadFormulaTemplate },
      { label: 'Template: Web Traffic Funnel (YES/NO)', cat: 'Logic', run: () => loadLogicTemplate('traffic') },
      { label: 'Template: Server Request Logic (YES/NO)', cat: 'Logic', run: () => loadLogicTemplate('server') },
      { label: 'Template: Project Go / No-Go Planner', cat: 'Logic', run: () => loadLogicTemplate('planner') },
      { label: 'Auto-Layout Top-Down', cat: 'Design', run: () => runAutoLayout('TB') },
      { label: 'Auto-Layout Left-Right', cat: 'Design', run: () => runAutoLayout('LR') },
      { label: 'Fit Window', cat: 'View', run: () => fitView() },
      { label: 'Go to Original Start Point (0, 0 at 100%)', cat: 'View', run: goToStartPoint },
      { label: 'Make Board Fit Content', cat: 'Board', run: makeBoardFitContent },
      { label: 'Make Content Fit Board (Scale Items)', cat: 'Board', run: makeContentFitBoard },
      { label: 'Resize Board Larger (+15%)', cat: 'Board', run: () => resizeBoardBy(1.15) },
      { label: 'Resize Board Smaller (-15%)', cat: 'Board', run: () => resizeBoardBy(0.85) },
      { label: 'Clone / Duplicate Current Board', cat: 'Board', run: () => cloneBoardAt(getState().active || 0) },
      { label: 'Save Current Board (.json)', cat: 'Board', run: () => saveSingleBoardJson(getState().active || 0) },
      { label: 'New Blank Board', cat: 'Board', run: () => newBoard(`Page ${getState().boards.length + 1}`) },
      { label: 'Set Current View as New 100% Base (Bake Zoom)', cat: 'Board', run: bakeViewAsBase },
      { label: 'Format Shape Pane', cat: 'Pane', run: () => openRightPane('format') },
      { label: 'Shape Data Pane', cat: 'Pane', run: () => openRightPane('data') },
      { label: 'Pan & Zoom Minimap', cat: 'Pane', run: () => openRightPane('map') },
      { label: 'Toggle Touch Mode', cat: 'Mode', run: () => setTouchMode(!ui.touchMode) },
      { label: 'Toggle Rulers', cat: 'View', run: () => { ui.showRulers = !ui.showRulers; syncRulers(); renderRibbon(); } },
      { label: 'Toggle Page Sheet', cat: 'View', run: () => { ui.showPageFrame = !ui.showPageFrame; syncPageFrame(); renderRibbon(); } },
      { label: 'Rotate Selection 90°', cat: 'Arrange', run: () => rotateSelection(90) },
      { label: 'Group Selected Items', cat: 'Groups', run: groupSelectedItems },
      { label: 'Ungroup Selected Container', cat: 'Groups', run: () => ungroupSelected() },
      { label: 'Open Group & Connection Explorer', cat: 'Groups', run: () => openGroupExplorer() },
      { label: 'Align Left', cat: 'Arrange', run: () => runArrange('align', 'left') },
      { label: 'Align Center', cat: 'Arrange', run: () => runArrange('align', 'center') },
      { label: 'Align Top', cat: 'Arrange', run: () => runArrange('align', 'top') },
      { label: 'Align Middle', cat: 'Arrange', run: () => runArrange('align', 'middle') },
      { label: 'Distribute Horizontally', cat: 'Arrange', run: () => runArrange('dist', 'h') },
      { label: 'Distribute Vertically', cat: 'Arrange', run: () => runArrange('dist', 'v') },
      { label: 'Match Size', cat: 'Arrange', run: () => runArrange('match', 'both') },
      { label: 'Tracing Paper Overlay', cat: 'Review', run: () => { toggleSheet?.('tracing', true); setSheet?.('tracing'); renderRibbon(); } },
      { label: 'Clear Film Overlay', cat: 'Review', run: () => { toggleSheet?.('film', true); setSheet?.('film'); renderRibbon(); } },
      { label: 'Flip Tracing / Film Front ↔ Back Side', cat: 'Review', run: () => { flipSheetSide?.(); renderRibbon(); } },
      { label: 'Copy Selection to Back Side (Protect Front)', cat: 'Review', run: () => { copySelectionToSheet?.('tracing', 'back'); renderRibbon(); } },
      { label: 'Move Selection to Back Side (Protect Front)', cat: 'Review', run: () => { moveSelectionToSheet?.('tracing', 'back'); renderRibbon(); } },
      { label: 'Template: Flowchart', cat: 'Template', run: () => loadTemplate('flowchart') },
      { label: 'Template: Swimlanes', cat: 'Template', run: () => loadTemplate('swimlane') },
      { label: 'Template: Network Diagram', cat: 'Template', run: () => loadTemplate('network') },
      { label: 'Template: Org Chart', cat: 'Template', run: () => loadTemplate('orgchart') },
      { label: 'Template: UML Architecture', cat: 'Template', run: () => loadTemplate('uml') },
      { label: `Browse All ${TEMPLATE_CATALOG.length} Templates (Gallery)`, cat: 'Template', run: () => openTemplateGallery('All') },
      ...TEMPLATE_CATALOG.filter((t) => t.kind === 'visio' && !['flowchart', 'swimlane', 'network', 'orgchart', 'uml'].includes(t.id)).map((t) => ({
        label: `Template: ${t.name}`,
        cat: t.cat,
        run: () => launchCatalogTemplate(t),
      })),
      { label: 'Mind Map: Enterprise Project Plan', cat: 'MindMap', run: () => loadMindMapTemplate('project') },
      { label: 'Mind Map: Product Roadmap', cat: 'MindMap', run: () => loadMindMapTemplate('roadmap') },
      { label: 'Mind Map: Fishbone Root Cause', cat: 'MindMap', run: () => loadMindMapTemplate('fishbone') },
      { label: 'Mind Map: Add Subtopic (Tab)', cat: 'MindMap', run: () => addMindSubtopic() },
      { label: 'Mind Map: Add Sibling (Alt+Enter)', cat: 'MindMap', run: () => addMindSibling() },
      { label: 'Mind Map: Add Branch Boundary', cat: 'MindMap', run: addMindBoundary },
      { label: 'Mind Map: Radial Layout', cat: 'MindMap', run: () => runMindLayout('radial') },
      { label: 'Mind Map: Right Tree Layout', cat: 'MindMap', run: () => runMindLayout('right') },
      { label: 'Mind Map: Org Chart Layout', cat: 'MindMap', run: () => runMindLayout('org') },
      { label: 'Mind Map: Fishbone Layout', cat: 'MindMap', run: () => runMindLayout('fishbone') },
      { label: 'View: Kanban Board', cat: 'Enterprise', run: () => setMindView('kanban') },
      { label: 'View: Gantt Timeline', cat: 'Enterprise', run: () => setMindView('gantt') },
      { label: 'View: Hierarchical Outline', cat: 'Enterprise', run: () => setMindView('outline') },
      { label: 'View: Return to Visio Canvas', cat: 'Enterprise', run: () => setMindView('map') },
      { label: 'Restore Original Visio Layout', cat: 'Layout', run: restoreOriginalLayout },
      { label: 'Task Info Pane (Priority / Dates / Cost)', cat: 'Enterprise', run: () => openRightPane('task') },
      { label: 'Run Task Roll-Up (Progress / Cost / Dates)', cat: 'Enterprise', run: runRollups },
      { label: 'Run SmartRules™ Conditional Formatting', cat: 'Enterprise', run: runSmartRules },
      { label: 'Export OPML 2.0 (.opml)', cat: 'Export', run: downloadOpml },
      { label: 'Import OPML or Markdown Outline', cat: 'Import', run: () => opmlInput.click() },
      { label: 'Export Markdown Outline (.md)', cat: 'Export', run: downloadMarkdown },
      { label: 'Publish Interactive HTML5 Map (.html)', cat: 'Export', run: downloadHtml5 },
    ];
    for (const t of VISIO_THEMES) {
      entries.push({ label: `Theme: ${t.name}`, cat: 'Theme', run: () => applyTheme(t) });
    }
    const bNow = board();
    if (bNow?.items) {
      for (const it of bNow.items) {
        const lbl = (it.label || it.text || '').trim().replace(/\n/g, ' ');
        if (!lbl || (it.type !== 'box' && it.type !== 'note')) continue;
        entries.push({ label: `Jump to: ${lbl.slice(0, 40)}`, cat: 'On Board', run: () => focusTopicOnMap(it.id) });
      }
    }
    if (Array.isArray(shapePacks) && shapePacks.length) {
      for (const pack of shapePacks) {
        for (const [id, name] of pack.shapes || []) {
          entries.push({ label: `Add Shape: ${name}`, cat: pack.name || 'Shape', run: () => addFlow(id) });
        }
      }
    } else if (allShapes && typeof allShapes === 'object') {
      for (const [id, name] of Object.entries(allShapes)) {
        entries.push({ label: `Add Shape: ${name}`, cat: 'Shape', run: () => addFlow(id) });
      }
    }
    return entries;
  }

  let tmMatches = [];
  let tmIdx = 0;

  function renderTellMe() {
    const q = tellMeInput.value.trim().toLowerCase();
    const all = buildTellMeCatalog();
    tmMatches = q
      ? all.filter((e) => e.label.toLowerCase().includes(q) || e.cat.toLowerCase().includes(q)).slice(0, 12)
      : all.slice(0, 10);
    tmIdx = Math.min(tmIdx, Math.max(0, tmMatches.length - 1));
    tellMePop.innerHTML = '';
    if (!tmMatches.length) {
      tellMePop.append(el('div', { class: 'vs-tm-item', text: 'No matching Visio commands or shapes' }));
    } else {
      tmMatches.forEach((m, i) => {
        const qatMatch = QAT_COMMANDS.find((c) => c.label.toLowerCase() === m.label.toLowerCase() || (m.qatId && c.id === m.qatId));
        const pinned = qatMatch ? qatIds.includes(qatMatch.id) : false;
        const pinBtn = qatMatch ? el('button', {
          type: 'button',
          class: 'vs-tm-pin' + (pinned ? ' on' : ''),
          title: pinned ? 'Remove from Quick Access Toolbar' : 'Pin to Quick Access Toolbar',
          text: pinned ? '📌' : '＋',
          onmousedown: (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            toggleQatPin(qatMatch.id);
            renderTellMe();
          },
        }) : null;
        const btn = el('div', {
          class: 'vs-tm-item' + (i === tmIdx ? ' active' : ''),
          onmousedown: (ev) => {
            ev.preventDefault();
            execTellMe(m);
          },
        },
          el('span', { style: 'flex:1;', text: m.label }),
          el('span', { class: 'vs-tm-cat', text: m.cat }),
          pinBtn,
        );
        tellMePop.append(btn);
      });
    }
    tellMePop.hidden = false;
  }

  function execTellMe(entry) {
    tellMePop.hidden = true;
    tellMeInput.value = '';
    tellMeInput.blur();
    if (entry && entry.run) entry.run();
  }

  tellMeInput.addEventListener('focus', () => { tmIdx = 0; renderTellMe(); });
  tellMeInput.addEventListener('input', () => { tmIdx = 0; renderTellMe(); });
  tellMeInput.addEventListener('blur', () => { setTimeout(() => { tellMePop.hidden = true; }, 120); });
  tellMeInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (tmMatches.length) { tmIdx = (tmIdx + 1) % tmMatches.length; renderTellMe(); }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (tmMatches.length) { tmIdx = (tmIdx - 1 + tmMatches.length) % tmMatches.length; renderTellMe(); }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (tmMatches[tmIdx]) execTellMe(tmMatches[tmIdx]);
    } else if (e.key === 'Escape') {
      tellMePop.hidden = true;
      tellMeInput.blur();
    }
  });

  window.addEventListener('keydown', (e) => {
    if ((e.altKey && (e.key === 'q' || e.key === 'Q')) || ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K'))) {
      e.preventDefault();
      tellMeInput.focus();
      tellMeInput.select();
    }
  });

  // ------------------------------------------------------- 1b. Streamlined Microsoft Office Bottom Bar
  const pageTabBar = document.querySelector('nav.tabbar');
  const statusBar = document.querySelector('.statusbar');
  const sheetGroup = statusBar?.querySelector('.sheet-group');
  const surfWhiteBtn = el('button', {
    type: 'button',
    class: 'vs-surf-btn',
    'data-surf': 'white',
    'aria-pressed': 'true',
    title: 'White board surface',
    onclick: () => { setSurface('white'); syncStatusBar(); renderRibbon(); },
  }, el('span', { class: 'vs-surf-dot', 'aria-hidden': 'true' }), el('span', { text: 'White' }));
  const surfBlackBtn = el('button', {
    type: 'button',
    class: 'vs-surf-btn',
    'data-surf': 'black',
    'aria-pressed': 'false',
    title: 'Black board surface',
    onclick: () => { setSurface('black'); syncStatusBar(); renderRibbon(); },
  }, el('span', { class: 'vs-surf-dot', 'aria-hidden': 'true' }), el('span', { text: 'Black' }));
  const surfToggle = el('div', { id: 'vs-surface-toggle', role: 'group', 'aria-label': 'Board surface' }, surfWhiteBtn, surfBlackBtn);

  if (pageTabBar && sheetGroup) {
    sheetGroup.insertBefore(surfToggle, sheetGroup.firstChild);
    pageTabBar.append(sheetGroup);
  }

  // Excel / Visio Bottom Page Tab Menu (Right-click any tab OR click ▾ beside +)
  const tabMenu = el('div', { id: 'vs-tab-menu', role: 'menu', hidden: true });
  document.body.append(tabMenu);

  function cloneBoardAt(idx) {
    const st = getState();
    const src = st.boards[idx];
    if (!src) return;
    const copy = JSON.parse(JSON.stringify(src));
    copy.id = uid();
    copy.name = `${src.name || 'Board'} (Copy)`;
    const idMap = new Map();
    for (const it of (copy.items || [])) {
      const nid = uid();
      idMap.set(it.id, nid);
      it.id = nid;
    }
    for (const it of (copy.items || [])) {
      if (it.boxId && idMap.has(it.boxId)) it.boxId = idMap.get(it.boxId);
      if (it.mm?.parentId && idMap.has(it.mm.parentId)) it.mm.parentId = idMap.get(it.mm.parentId);
      if (it.type === 'arrow') {
        if (it.from && idMap.has(it.from)) it.from = idMap.get(it.from);
        if (it.to && idMap.has(it.to)) it.to = idMap.get(it.to);
      }
    }
    st.boards.splice(idx + 1, 0, copy);
    st.active = idx + 1;
    setSelection([]);
    save();
    render();
    setStatus(`Cloned board as "${copy.name}".`);
  }

  async function renameBoardAt(idx) {
    const st = getState();
    const b = st.boards[idx];
    if (!b) return;
    const next = await window.askText('Rename board', b.name || '');
    if (next === null || !next.trim()) return;
    b.name = next.trim();
    save();
    render();
    setStatus(`Renamed board to "${b.name}".`);
  }

  function moveBoardTab(idx, delta) {
    const st = getState();
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= st.boards.length) return;
    const [moved] = st.boards.splice(idx, 1);
    st.boards.splice(nextIdx, 0, moved);
    st.active = nextIdx;
    save();
    render();
  }

  // A confirm in the same light card as the other dialogs. app.js keeps its own
  // askConfirm, but it is not on window.
  function confirmIn(message, okLabel = 'Delete') {
    return new Promise((resolve) => {
      const dlg = document.createElement('dialog');
      dlg.className = 'confirm';
      const text = document.createElement('p');
      text.textContent = message;
      const row = document.createElement('menu');
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'btn ghost';
      cancel.textContent = 'Cancel';
      const ok = document.createElement('button');
      ok.type = 'button';
      ok.className = 'btn';
      ok.textContent = okLabel;
      row.append(cancel, ok);
      dlg.append(text, row);
      document.body.append(dlg);
      const finish = (value) => {
        dlg.close();
        dlg.remove();
        resolve(value);
      };
      cancel.addEventListener('click', () => finish(false));
      ok.addEventListener('click', () => finish(true));
      dlg.addEventListener('cancel', (event) => {
        event.preventDefault();
        finish(false);
      });
      dlg.showModal();
      ok.focus();
    });
  }

  async function deleteBoardAt(idx) {
    const st = getState();
    if (st.boards.length <= 1) return setStatus('Cannot delete the only board.');
    const b = st.boards[idx];
    if (!(await confirmIn(`Delete board “${b?.name || 'Board'}”?`))) return;
    st.boards.splice(idx, 1);
    st.active = Math.max(0, Math.min(st.active, st.boards.length - 1));
    setSelection([]);
    save();
    render();
    setStatus(`Deleted board "${b?.name || 'Board'}".`);
  }

  function saveSingleBoardJson(idx) {
    const st = getState();
    const b = st.boards[idx];
    if (!b) return;
    const slug = (b.name || 'board').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'board';
    downloadTextFile(`flowcraft-${slug}.json`, JSON.stringify({ version: 1, boards: [b], active: 0 }, null, 2), 'application/json;charset=utf-8');
    setStatus(`Saved "${b.name}" as JSON.`);
  }

  function openBoardTabMenu(idx, clientX, clientY) {
    const st = getState();
    const b = st.boards[idx];
    if (!b) return;
    st.active = idx;
    render();

    tabMenu.innerHTML = '';
    const mbtn = (lbl, fn, disabled = false) => el('button', {
      type: 'button',
      class: 'vs-qat-opt',
      role: 'menuitem',
      disabled,
      text: lbl,
      onclick: (ev) => {
        ev.stopPropagation();
        tabMenu.hidden = true;
        fn();
      },
    });
    tabMenu.append(
      el('div', { class: 'vs-qat-menu-title', text: b.name || `Page ${idx + 1}` }),
      mbtn('＋ New Blank Board', () => newBoard(`Page ${st.boards.length + 1}`)),
      mbtn('⧉ Clone / Duplicate Board', () => cloneBoardAt(idx)),
      mbtn('✎ Rename Board', () => renameBoardAt(idx)),
      el('div', { class: 'vs-tab-menu-sep' }),
      mbtn('💾 Save This Board (.json)', () => saveSingleBoardJson(idx)),
      mbtn('📐 Export Visio (.vsdx)', downloadVsdx),
      mbtn('📂 Insert Board from File…', () => openBoardFile()),
      el('div', { class: 'vs-tab-menu-sep' }),
      mbtn('← Move Tab Left', () => moveBoardTab(idx, -1), idx <= 0),
      mbtn('→ Move Tab Right', () => moveBoardTab(idx, 1), idx >= st.boards.length - 1),
      mbtn('🗑 Delete Board', () => deleteBoardAt(idx), st.boards.length <= 1),
    );
    tabMenu.hidden = false;
    const mw = 212;
    const mh = Math.min(340, tabMenu.scrollHeight || 290);
    const left = Math.max(8, Math.min(window.innerWidth - mw - 8, clientX));
    const top = Math.max(8, Math.min(window.innerHeight - mh - 8, clientY - mh));
    tabMenu.style.left = `${left}px`;
    tabMenu.style.top = `${top}px`;
  }

  const newBoardBtn = document.getElementById('new-board');
  if (newBoardBtn && newBoardBtn.parentNode) {
    const tabMenuTrigger = el('button', {
      type: 'button',
      id: 'vs-tab-actions',
      class: 'tab-add',
      title: 'Board actions: Save, Clone, Insert, Rename, Reorder or Delete',
      'aria-label': 'Board actions menu',
      text: '▾',
      onclick: (ev) => {
        ev.stopPropagation();
        const r = tabMenuTrigger.getBoundingClientRect();
        openBoardTabMenu(getState().active || 0, r.left, r.top - 4);
      },
    });
    newBoardBtn.parentNode.insertBefore(tabMenuTrigger, newBoardBtn.nextSibling);
  }

  const boardTabsContainer = document.getElementById('board-tabs');
  if (boardTabsContainer) {
    boardTabsContainer.addEventListener('contextmenu', (ev) => {
      const tabEl = ev.target?.closest?.('.tab, [role="tab"]');
      if (!tabEl) return;
      ev.preventDefault();
      ev.stopPropagation();
      const idx = [...boardTabsContainer.children].indexOf(tabEl);
      if (idx >= 0) openBoardTabMenu(idx, ev.clientX, ev.clientY);
    });
  }

  window.addEventListener('pointerdown', (ev) => {
    if (!tabMenu.hidden && !tabMenu.contains(ev.target)) tabMenu.hidden = true;
  });

  const pageCountEl = el('span', { id: 'vs-page-count', class: 'vs-sb-pill', text: 'Page 1 of 1' });
  const selInfoEl = el('span', { id: 'vs-sel-info', class: 'vs-sb-pill', text: '0 shapes' });
  const coordsEl = el('span', { id: 'vs-coords', text: 'X: 0  Y: 0', 'aria-label': 'Cursor coordinates' });
  const sbMapBtn = el('button', {
    type: 'button',
    id: 'vs-sb-map',
    class: 'vs-sb-btn',
    title: 'Toggle Pan & Zoom Minimap',
    text: 'Minimap',
    onclick: () => {
      if (ui.rightOpen && ui.rightTab === 'map') {
        ui.rightOpen = false;
        syncRightPane();
        renderRibbon();
      } else {
        openRightPane('map');
      }
      syncStatusBar();
    },
  });
  const sbBoardControls = el('div', { id: 'vs-board-fit-group', class: 'vs-sb-group', role: 'group', 'aria-label': 'Board and content sizing' },
    el('button', {
      type: 'button', id: 'vs-board-fit-content', class: 'vs-sb-btn',
      title: 'Make Board fit Content — resize the board frame around your shapes',
      text: 'Fit Board',
      onclick: makeBoardFitContent,
    }),
    el('button', {
      type: 'button', id: 'vs-content-fit-board', class: 'vs-sb-btn',
      title: 'Make Content fit Board — scale and center all items inside the board',
      text: 'Fit Content',
      onclick: makeContentFitBoard,
    }),
    el('button', {
      type: 'button', id: 'vs-board-smaller', class: 'vs-sb-btn',
      title: 'Resize board smaller (-15%)',
      text: 'Board −',
      onclick: () => resizeBoardBy(0.85),
    }),
    el('button', {
      type: 'button', id: 'vs-board-larger', class: 'vs-sb-btn',
      title: 'Resize board larger (+15%)',
      text: 'Board +',
      onclick: () => resizeBoardBy(1.15),
    }),
    el('button', {
      type: 'button', id: 'vs-bake-base', class: 'vs-sb-btn',
      title: 'Make what you are looking at right now your new 100% base scale',
      text: 'Use as Base',
      onclick: bakeViewAsBase,
    }),
  );
  const zoomSlider = el('input', {
    id: 'vs-zoom-slider',
    type: 'range',
    min: '25',
    max: '250',
    step: '5',
    value: '100',
    title: 'Zoom level',
    'aria-label': 'Zoom slider',
  });
  zoomSlider.addEventListener('input', () => {
    const b = board();
    if (!b) return;
    const nextScale = Number(zoomSlider.value) / 100;
    const sr = stage.getBoundingClientRect();
    const cx = sr.width / 2;
    const cy = sr.height / 2;
    const prev = b.view.scale || 1;
    const wx = (cx - b.view.x) / prev;
    const wy = (cy - b.view.y) / prev;
    b.view.scale = nextScale;
    b.view.x = cx - wx * nextScale;
    b.view.y = cy - wy * nextScale;
    render();
  });

  if (statusBar) {
    statusBar.insertBefore(selInfoEl, statusBar.firstChild);
    statusBar.insertBefore(pageCountEl, statusBar.firstChild);
    const zoomGroup = statusBar.querySelector('.zoom-group');
    if (zoomGroup) {
      statusBar.insertBefore(sbBoardControls, zoomGroup);
      statusBar.insertBefore(coordsEl, zoomGroup);
      statusBar.insertBefore(sbMapBtn, zoomGroup);
      const zoomIn = zoomGroup.querySelector('#zoom-in');
      const zoomLbl = zoomGroup.querySelector('#zoom-label');
      if (zoomIn) zoomGroup.insertBefore(zoomSlider, zoomIn);
      if (zoomLbl) {
        zoomLbl.title = 'Click to reset zoom to 100%';
        zoomLbl.addEventListener('click', () => {
          const b = board();
          if (!b) return;
          b.view.scale = 1;
          render();
          setStatus('Zoom reset to 100%.');
        });
      }
    } else {
      statusBar.append(coordsEl, sbMapBtn);
    }
  }

  function syncStatusBar() {
    const st = getState();
    const b = board();
    if (!b || !st) return;
    pageCountEl.textContent = `Page ${(st.active || 0) + 1} of ${st.boards.length}`;
    const sel = [...getSelection()].map(itemById).filter(Boolean);
    if (sel.length === 1 && sel[0].w != null && sel[0].h != null) {
      selInfoEl.textContent = `${Math.round(sel[0].w)} × ${Math.round(sel[0].h)} px`;
    } else if (sel.length > 1) {
      selInfoEl.textContent = `${sel.length} selected`;
    } else {
      const shapes = b.items.filter((i) => i.type === 'box' || i.type === 'note').length;
      const links = b.items.filter((i) => i.type === 'arrow').length;
      selInfoEl.textContent = `${shapes} shape${shapes === 1 ? '' : 's'} · ${links} link${links === 1 ? '' : 's'}`;
    }
    const pct = Math.round((b.view.scale || 1) * 100);
    zoomSlider.value = String(Math.max(25, Math.min(250, pct)));
    sbMapBtn.classList.toggle('on', ui.rightOpen && ui.rightTab === 'map');
    const isBlack = b.surface === 'black';
    surfWhiteBtn.classList.toggle('on', !isBlack);
    surfWhiteBtn.setAttribute('aria-pressed', String(!isBlack));
    surfBlackBtn.classList.toggle('on', isBlack);
    surfBlackBtn.setAttribute('aria-pressed', String(isBlack));
    const statusEl = document.getElementById('status');
    if (statusEl && statusEl.textContent && statusEl.textContent.startsWith('Drag empty space to select')) {
      statusEl.textContent = 'Ready';
    }
  }

  stage.addEventListener('pointermove', (e) => {
    const b = board();
    if (!b) return;
    const sr = stage.getBoundingClientRect();
    const wx = Math.round((e.clientX - sr.left - b.view.x) / (b.view.scale || 1));
    const wy = Math.round((e.clientY - sr.top - b.view.y) / (b.view.scale || 1));
    coordsEl.textContent = `X: ${wx}  Y: ${wy}`;
  }, { passive: true });

  // ------------------------------------------------------- 2. Live Rulers & Page Sheet Frame
  const rulerH = el('canvas', { id: 'vs-ruler-h', height: '20', 'aria-hidden': 'true' });
  const rulerV = el('canvas', { id: 'vs-ruler-v', width: '20', 'aria-hidden': 'true' });
  const rulerCorner = el('div', { id: 'vs-ruler-corner', 'aria-hidden': 'true', text: 'px' });
  stage.append(rulerCorner, rulerH, rulerV);

  const pageSheet = el('div', { id: 'vs-page-sheet', 'aria-hidden': 'true' });
  world.insertBefore(pageSheet, world.firstChild);

  function getCurrentBoardRect() {
    const b = board();
    if (b?.pageRect && b.pageRect.w > 0 && b.pageRect.h > 0) return { ...b.pageRect };
    const spec = PAGE_SIZES[ui.pageSize] || PAGE_SIZES.letter;
    const w = ui.landscape ? Math.max(spec.w, spec.h) : Math.min(spec.w, spec.h);
    const h = ui.landscape ? Math.min(spec.w, spec.h) : Math.max(spec.w, spec.h);
    return { x: 0, y: 0, w, h };
  }

  function getItemsBounds(items) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const it of (items || [])) {
      if (it.type === 'arrow') continue;
      if (it.type === 'stroke' && Array.isArray(it.points)) {
        for (const pt of it.points) {
          minX = Math.min(minX, pt.x);
          minY = Math.min(minY, pt.y);
          maxX = Math.max(maxX, pt.x);
          maxY = Math.max(maxY, pt.y);
        }
        continue;
      }
      if (it.x == null || it.y == null) continue;
      const w = it.w || 160;
      const h = it.h || 60;
      minX = Math.min(minX, it.x);
      minY = Math.min(minY, it.y);
      maxX = Math.max(maxX, it.x + w);
      maxY = Math.max(maxY, it.y + h);
    }
    if (!Number.isFinite(minX)) return null;
    return { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) };
  }

  function makeBoardFitContent() {
    const b = board();
    if (!b) return;
    const bounds = getItemsBounds(b.items);
    if (!bounds) return setStatus('Add some shapes first so the board can fit them.');
    const pad = 56;
    b.pageRect = {
      x: Math.floor(bounds.x - pad),
      y: Math.floor(bounds.y - pad),
      w: Math.ceil(bounds.w + pad * 2),
      h: Math.ceil(bounds.h + pad * 2),
    };
    ui.showPageFrame = true;
    save();
    syncPageFrame();
    renderRibbon();
    fitView();
    setStatus(`Board resized to fit content (${b.pageRect.w} × ${b.pageRect.h} px).`);
  }

  function makeContentFitBoard() {
    const b = board();
    if (!b) return;
    const bounds = getItemsBounds(b.items);
    if (!bounds) return setStatus('Nothing on the board to scale.');
    const rect = getCurrentBoardRect();
    const pad = 44;
    const targetW = Math.max(120, rect.w - pad * 2);
    const targetH = Math.max(120, rect.h - pad * 2);
    const factor = Math.min(targetW / bounds.w, targetH / bounds.h);
    const destX = rect.x + pad + (targetW - bounds.w * factor) / 2;
    const destY = rect.y + pad + (targetH - bounds.h * factor) / 2;

    pushUndo();
    for (const it of b.items) {
      if (it.type === 'arrow') {
        if (it.p1) {
          it.p1.x = Math.round(destX + (it.p1.x - bounds.x) * factor);
          it.p1.y = Math.round(destY + (it.p1.y - bounds.y) * factor);
        }
        if (it.p2) {
          it.p2.x = Math.round(destX + (it.p2.x - bounds.x) * factor);
          it.p2.y = Math.round(destY + (it.p2.y - bounds.y) * factor);
        }
        continue;
      }
      if (it.type === 'stroke' && Array.isArray(it.points)) {
        for (const pt of it.points) {
          pt.x = Math.round((destX + (pt.x - bounds.x) * factor) * 10) / 10;
          pt.y = Math.round((destY + (pt.y - bounds.y) * factor) * 10) / 10;
        }
        continue;
      }
      if (it.x != null) it.x = Math.round(destX + (it.x - bounds.x) * factor);
      if (it.y != null) it.y = Math.round(destY + (it.y - bounds.y) * factor);
      if (it.w != null) it.w = Math.max(24, Math.round(it.w * factor));
      if (it.h != null) it.h = Math.max(20, Math.round(it.h * factor));
      if (it.fontSize) it.fontSize = Math.max(9, Math.min(48, Math.round(it.fontSize * factor)));
      if (it.type === 'text' && it.size) it.size = Math.max(10, Math.min(54, Math.round(it.size * factor)));
    }
    ui.showPageFrame = true;
    b.pageRect = rect;
    save();
    render();
    syncPageFrame();
    renderRibbon();
    fitView();
    setStatus(`Scaled content (${Math.round(factor * 100)}%) to fit inside ${rect.w} × ${rect.h} board.`);
  }

  function bakeViewAsBase() {
    const b = board();
    if (!b) return;
    const s = b.view?.scale || 1;
    const ox = b.view?.x || 0;
    const oy = b.view?.y || 0;
    if (Math.abs(s - 1) < 0.005 && Math.abs(ox) < 1 && Math.abs(oy) < 1) {
      return setStatus('Current view is already at 100% base.');
    }
    pushUndo();
    for (const it of b.items) {
      if (it.type === 'arrow') {
        if (it.p1) {
          it.p1.x = Math.round(it.p1.x * s + ox);
          it.p1.y = Math.round(it.p1.y * s + oy);
        }
        if (it.p2) {
          it.p2.x = Math.round(it.p2.x * s + ox);
          it.p2.y = Math.round(it.p2.y * s + oy);
        }
        continue;
      }
      if (it.type === 'stroke' && Array.isArray(it.points)) {
        for (const pt of it.points) {
          pt.x = Math.round((pt.x * s + ox) * 10) / 10;
          pt.y = Math.round((pt.y * s + oy) * 10) / 10;
        }
        if (it.width) it.width = Math.max(0.5, Math.round(it.width * s * 10) / 10);
        continue;
      }
      if (it.x != null) it.x = Math.round(it.x * s + ox);
      if (it.y != null) it.y = Math.round(it.y * s + oy);
      if (it.w != null) it.w = Math.max(24, Math.round(it.w * s));
      if (it.h != null) it.h = Math.max(20, Math.round(it.h * s));
      if (it.fontSize) it.fontSize = Math.max(9, Math.min(96, Math.round(it.fontSize * s)));
      else if (it.type === 'box' || it.type === 'note') {
        it.fontSize = Math.max(9, Math.min(96, Math.round(14 * s)));
      }
      if (it.type === 'text') it.size = Math.max(10, Math.min(120, Math.round((it.size || 18) * s)));
    }
    if (b.pageRect) {
      b.pageRect = {
        x: Math.round(b.pageRect.x * s + ox),
        y: Math.round(b.pageRect.y * s + oy),
        w: Math.max(200, Math.round(b.pageRect.w * s)),
        h: Math.max(200, Math.round(b.pageRect.h * s)),
      };
    }
    const prevPct = Math.round(s * 100);
    b.view = { x: 0, y: 0, scale: 1, fitted: true };
    save();
    render();
    syncPageFrame();
    syncStatusBar();
    setStatus(`Baked ${prevPct}% view as the new 100% base — you can now zoom in another 800% or draw at this scale!`);
  }

  function resizeBoardBy(mult) {
    const b = board();
    if (!b) return;
    const cur = getCurrentBoardRect();
    const nw = Math.max(400, Math.min(8000, Math.round(cur.w * mult)));
    const nh = Math.max(300, Math.min(8000, Math.round(cur.h * mult)));
    const dx = Math.round((nw - cur.w) / 2);
    const dy = Math.round((nh - cur.h) / 2);
    b.pageRect = { x: cur.x - dx, y: cur.y - dy, w: nw, h: nh };
    ui.showPageFrame = true;
    save();
    syncPageFrame();
    renderRibbon();
    setStatus(`Board resized ${mult > 1 ? 'larger' : 'smaller'} (${nw} × ${nh} px).`);
  }

  function syncPageFrame() {
    const spec = PAGE_SIZES[ui.pageSize];
    const show = Boolean(ui.showPageFrame && spec && spec.w);
    document.body.classList.toggle('vs-has-page', show);
    if (!show) {
      pageSheet.hidden = true;
      return;
    }
    pageSheet.hidden = false;
    const b = board();
    if (b?.pageRect && b.pageRect.w > 0 && b.pageRect.h > 0) {
      pageSheet.style.left = `${b.pageRect.x}px`;
      pageSheet.style.top = `${b.pageRect.y}px`;
      pageSheet.style.width = `${b.pageRect.w}px`;
      pageSheet.style.height = `${b.pageRect.h}px`;
      return;
    }
    const minW = ui.landscape ? Math.max(spec.w, spec.h) : Math.min(spec.w, spec.h);
    const minH = ui.landscape ? Math.min(spec.w, spec.h) : Math.max(spec.w, spec.h);
    let left = 0;
    let top = 0;
    let right = minW;
    let bottom = minH;

    if (b && Array.isArray(b.items)) {
      const margin = 56;
      for (const it of b.items) {
        if (it.type === 'arrow' || it.type === 'stroke') continue;
        if (it.x == null || it.y == null) continue;
        const iw = it.w || 160;
        const ih = it.h || 60;
        if (it.x - margin < left) left = Math.floor(it.x - margin);
        if (it.y - margin < top) top = Math.floor(it.y - margin);
        if (it.x + iw + margin > right) right = Math.ceil(it.x + iw + margin);
        if (it.y + ih + margin > bottom) bottom = Math.ceil(it.y + ih + margin);
      }
    }
    pageSheet.style.left = `${left}px`;
    pageSheet.style.top = `${top}px`;
    pageSheet.style.width = `${Math.max(minW, right - left)}px`;
    pageSheet.style.height = `${Math.max(minH, bottom - top)}px`;
  }

  function syncRulers() {
    rulerH.hidden = !ui.showRulers;
    rulerV.hidden = !ui.showRulers;
    rulerCorner.hidden = !ui.showRulers;
    document.body.classList.toggle('vs-has-rulers', ui.showRulers);
    if (!ui.showRulers) return;
    const b = board();
    if (!b) return;
    const sr = stage.getBoundingClientRect();
    const scale = b.view.scale || 1;
    const step = scale < 0.45 ? 200 : scale < 0.85 ? 100 : 50;

    const hw = Math.max(100, Math.round(sr.width - 20));
    if (rulerH.width !== hw) rulerH.width = hw;
    const hctx = rulerH.getContext('2d');
    const dark = b.surface === 'black';
    hctx.clearRect(0, 0, hw, 20);
    hctx.fillStyle = dark ? '#252423' : '#f3f2f1';
    hctx.fillRect(0, 0, hw, 20);
    hctx.strokeStyle = dark ? '#605e5c' : '#a19f9d';
    hctx.fillStyle = dark ? '#c8c6c4' : '#605e5c';
    hctx.font = '9px Segoe UI, system-ui, sans-serif';
    const startX = Math.floor((-b.view.x) / scale / step) * step;
    const endX = Math.ceil((hw - b.view.x) / scale / step) * step;
    for (let wx = startX; wx <= endX; wx += step) {
      const sx = Math.round(wx * scale + b.view.x - 20);
      if (sx < 0 || sx > hw) continue;
      hctx.beginPath(); hctx.moveTo(sx + 0.5, 10); hctx.lineTo(sx + 0.5, 20); hctx.stroke();
      hctx.fillText(String(wx), sx + 3, 9);
    }

    const vh = Math.max(100, Math.round(sr.height - 20));
    if (rulerV.height !== vh) rulerV.height = vh;
    const vctx = rulerV.getContext('2d');
    vctx.clearRect(0, 0, 20, vh);
    vctx.fillStyle = dark ? '#252423' : '#f3f2f1';
    vctx.fillRect(0, 0, 20, vh);
    vctx.strokeStyle = dark ? '#605e5c' : '#a19f9d';
    vctx.fillStyle = dark ? '#c8c6c4' : '#605e5c';
    vctx.font = '9px Segoe UI, system-ui, sans-serif';
    const startY = Math.floor((-b.view.y) / scale / step) * step;
    const endY = Math.ceil((vh - b.view.y) / scale / step) * step;
    for (let wy = startY; wy <= endY; wy += step) {
      const sy = Math.round(wy * scale + b.view.y - 20);
      if (sy < 0 || sy > vh) continue;
      vctx.beginPath(); vctx.moveTo(10, sy + 0.5); vctx.lineTo(20, sy + 0.5); vctx.stroke();
      vctx.save();
      vctx.translate(8, sy + 3);
      vctx.rotate(-Math.PI / 2);
      vctx.fillText(String(wy), 0, 0);
      vctx.restore();
    }
  }

  // ------------------------------------------------------- 3. Right Visio Task Pane
  const rightPane = el('aside', { id: 'vs-right-pane', 'aria-label': 'Format Shape and Data', hidden: true });
  const rightHead = el('div', { class: 'vs-rp-head' });
  const rightTabs = el('div', { class: 'vs-rp-tabs' });
  const rightBody = el('div', { class: 'vs-rp-body' });
  rightPane.append(rightHead, rightTabs, rightBody);
  stage.append(rightPane);

  function openRightPane(tab) {
    ui.rightTab = tab || ui.rightTab;
    ui.rightOpen = true;
    syncRightPane();
    renderRibbon();
  }

  function syncRightPane() {
    rightPane.hidden = !ui.rightOpen;
    if (!ui.rightOpen) return;
    const titles = { format: 'Format Shape', data: 'Shape Data', task: 'Task Info', map: 'Pan & Zoom' };
    rightHead.innerHTML = '';
    rightHead.append(
      el('span', { text: titles[ui.rightTab] || 'Format Shape' }),
      el('button', { type: 'button', class: 'fc-dock-toggle', text: '✕', onclick: () => { ui.rightOpen = false; syncRightPane(); renderRibbon(); } }),
    );
    rightTabs.innerHTML = '';
    [['format', 'Format'], ['task', 'Task'], ['data', 'Data'], ['map', 'Map']].forEach(([k, lbl]) => {
      rightTabs.append(el('button', {
        type: 'button',
        class: 'fc-pack-tab' + (ui.rightTab === k ? ' on' : ''),
        text: lbl,
        onclick: () => { ui.rightTab = k; syncRightPane(); },
      }));
    });
    renderRightBody();
  }

  function renderRightBody() {
    rightBody.innerHTML = '';
    const sel = [...getSelection()].map(itemById).filter(Boolean);
    const it = sel[0];

    if (ui.rightTab === 'map') {
      const mini = el('canvas', { width: '216', height: '160', class: 'vs-minimap' });
      const b = board();
      const mctx = mini.getContext('2d');
      mctx.fillStyle = b.surface === 'black' ? '#1b1a19' : '#faf9f8';
      mctx.fillRect(0, 0, 216, 160);
      const boxes = b.items.filter((x) => x.w != null && x.h != null);
      let minX = 0, minY = 0, maxX = 1100, maxY = 820;
      for (const x of boxes) {
        minX = Math.min(minX, x.x - 40);
        minY = Math.min(minY, x.y - 40);
        maxX = Math.max(maxX, x.x + x.w + 40);
        maxY = Math.max(maxY, x.y + x.h + 40);
      }
      const sc = Math.min(204 / Math.max(1, maxX - minX), 148 / Math.max(1, maxY - minY));
      for (const x of boxes) {
        mctx.fillStyle = x.fill && x.fill !== 'transparent' ? x.fill : '#d9e2f3';
        mctx.strokeStyle = x.stroke || '#2f5597';
        const rx = 6 + (x.x - minX) * sc;
        const ry = 6 + (x.y - minY) * sc;
        const rw = Math.max(3, x.w * sc);
        const rh = Math.max(2, x.h * sc);
        mctx.fillRect(rx, ry, rw, rh);
        mctx.strokeRect(rx, ry, rw, rh);
      }
      mini.addEventListener('click', (ev) => {
        const mr = mini.getBoundingClientRect();
        const wx = minX + (ev.clientX - mr.left - 6) / sc;
        const wy = minY + (ev.clientY - mr.top - 6) / sc;
        const sr = stage.getBoundingClientRect();
        b.view.x = sr.width / 2 - wx * b.view.scale;
        b.view.y = sr.height / 2 - wy * b.view.scale;
        render();
      });
      rightBody.append(
        mini,
        el('p', { class: 'fc-dock-tip', text: 'Click anywhere on the minimap to jump the canvas there.' }),
      );
      return;
    }

    if (!it) {
      rightBody.append(el('p', { class: 'fc-dock-tip', text: 'Select a shape or note on the canvas to inspect its Size, Position, Style, or Shape Data.' }));
      return;
    }

    if (ui.rightTab === 'task') {
      const mm = ensureMM(it);
      const commitTask = () => {
        pushUndo();
        computeTaskRollups(board().items);
        applySmartRules(board().items, DEFAULT_SMART_RULES);
        save();
        render();
        syncMindView();
      };
      const prioSel = el('select', { class: 'vs-num' },
        ...[0, 1, 2, 3, 4, 5].map((p) => el('option', { value: p, selected: Number(mm.priority) === p, text: p ? `P${p}${p === 1 ? ' (Critical)' : ''}` : 'None' })),
      );
      prioSel.addEventListener('change', () => { mm.priority = Number(prioSel.value); commitTask(); });

      const statusSel = el('select', { class: 'vs-num' },
        ...MM_STATUSES.map((s) => el('option', { value: s, selected: mm.status === s, text: s })),
      );
      statusSel.addEventListener('change', () => {
        mm.status = statusSel.value;
        if (mm.status === 'Done') mm.progress = 100;
        else if (mm.status === 'Todo' && mm.progress === 100) mm.progress = 0;
        commitTask();
        renderRightBody();
      });

      const progIn = el('input', { type: 'range', min: '0', max: '100', step: '25', value: String(mm.progress || 0) });
      const progLbl = el('span', { text: `Progress (${mm.progress || 0}%)` });
      progIn.addEventListener('input', () => {
        mm.progress = Number(progIn.value);
        if (mm.progress === 100) mm.status = 'Done';
        else if (mm.progress > 0 && mm.status === 'Todo') mm.status = 'In Progress';
        progLbl.textContent = `Progress (${mm.progress}%)`;
        commitTask();
      });

      const txtField = (lbl, key, type = 'text', ph = '') => {
        const inp = el('input', { type, value: mm[key] ?? '', placeholder: ph, class: 'vs-num' });
        inp.addEventListener('change', () => {
          mm[key] = type === 'number' ? Number(inp.value) || 0 : inp.value.trim();
          commitTask();
        });
        return el('label', { class: 'vs-field' }, el('span', { text: lbl }), inp);
      };

      const notesIn = el('textarea', { class: 'vs-num', rows: '3', placeholder: 'Topic notes…' });
      notesIn.value = mm.notes || '';
      notesIn.addEventListener('change', () => { mm.notes = notesIn.value; commitTask(); });

      rightBody.append(
        el('div', { class: 'fc-sec-title', text: `Task Info (${it.label || 'Topic'})` }),
        el('div', { class: 'vs-pos-grid' },
          el('label', { class: 'vs-field' }, el('span', { text: 'Priority' }), prioSel),
          el('label', { class: 'vs-field' }, el('span', { text: 'Status' }), statusSel),
        ),
        el('label', { class: 'vs-field' }, progLbl, progIn),
        el('div', { class: 'vs-pos-grid' },
          txtField('Owner', 'owner', 'text', 'Name'),
          txtField('Cost ($)', 'cost', 'number', '0'),
          txtField('Start', 'start', 'date'),
          txtField('Due', 'due', 'date'),
        ),
        el('label', { class: 'vs-field' }, el('span', { text: 'Notes' }), notesIn),
        el('button', { type: 'button', class: 'fc-action-btn primary', text: '↑ Run Roll-Up & SmartRules', onclick: runSmartRules }),
      );
      return;
    }

    if (ui.rightTab === 'format') {
      const numRow = (lbl, key, val) => {
        const inp = el('input', { type: 'number', value: Math.round(Number(val) || 0), class: 'vs-num' });
        inp.addEventListener('change', () => {
          pushUndo();
          it[key] = Number(inp.value) || 0;
          save(); render();
        });
        return el('label', { class: 'vs-field' }, el('span', { text: lbl }), inp);
      };
      const grid = el('div', { class: 'vs-pos-grid' },
        numRow('X', 'x', it.x),
        numRow('Y', 'y', it.y),
        numRow('W', 'w', it.w),
        numRow('H', 'h', it.h),
        numRow('Angle°', 'angle', it.angle || 0),
        numRow('Border', 'strokeWidth', it.strokeWidth || 2.4),
      );
      const holdChk = el('input', { type: 'checkbox', checked: Boolean(it.container) });
      holdChk.addEventListener('change', () => {
        pushUndo();
        it.container = holdChk.checked;
        save(); render();
      });
      rightBody.append(
        el('div', { class: 'fc-sec-title', text: 'Size & Position' }),
        grid,
        it.type === 'box' ? el('label', { class: 'vs-check' }, holdChk, el('span', { text: 'Hold what’s inside (Container)' })) : null,
      );
      return;
    }

    if (!it.data || typeof it.data !== 'object') it.data = {};
    const list = el('div', { class: 'vs-data-list' });
    for (const [k, v] of Object.entries(it.data)) {
      const valIn = el('input', { type: 'text', value: String(v ?? ''), class: 'vs-data-val' });
      valIn.addEventListener('change', () => {
        pushUndo();
        it.data[k] = valIn.value;
        evaluateBoardLogic(board().items);
        save();
        render();
        syncDataBadges();
        renderRightBody();
      });
      const del = el('button', {
        type: 'button', class: 'fc-mini-pill', text: '×',
        onclick: () => { pushUndo(); delete it.data[k]; save(); renderRightBody(); },
      });
      list.append(el('div', { class: 'vs-data-row' }, el('b', { text: k }), valIn, del));
    }
    const keyIn = el('input', { type: 'text', placeholder: 'Field (e.g. IP, Owner)', class: 'vs-num' });
    const newVal = el('input', { type: 'text', placeholder: 'Value', class: 'vs-num' });
    const addBtn = el('button', {
      type: 'button', class: 'fc-action-btn primary', text: '+ Add Property',
      onclick: () => {
        const k = keyIn.value.trim();
        if (!k) return;
        pushUndo();
        it.data[k] = newVal.value.trim();
        save();
        renderRightBody();
      },
    });
    rightBody.append(
      el('div', { class: 'fc-sec-title', text: `Properties (${it.label || it.shape || it.type})` }),
      list,
      el('div', { class: 'vs-data-add' }, keyIn, newVal, addBtn),
    );
  }

  // ------------------------------------------------------- 2b. Visio Dynamic AutoConnect, Connector Handles & Contextual Selection HUD
  const acLayer = el('div', { id: 'vs-autoconnect', 'aria-label': 'AutoConnect and connector handles' });
  const dgLayer = el('div', { id: 'vs-data-badges', 'aria-hidden': 'true' });
  const selHud = el('aside', { id: 'vs-sel-hud', 'aria-label': 'Selected item commands', hidden: true });
  selHud.addEventListener('pointerdown', (ev) => ev.stopPropagation());
  stage.append(dgLayer, acLayer, selHud);

  function resolveArrowPoint(it, which) {
    const id = which === 'from' ? it.from : it.to;
    const port = which === 'from' ? it.fromPort : it.toPort;
    const rawPt = which === 'from' ? it.p1 : it.p2;
    if (id) {
      const target = itemById(id);
      if (target && target.x != null && target.y != null) {
        const w = target.w || 160;
        const h = target.h || 60;
        if (port === 'n') return { x: target.x + w / 2, y: target.y };
        if (port === 's') return { x: target.x + w / 2, y: target.y + h };
        if (port === 'w') return { x: target.x, y: target.y + h / 2 };
        if (port === 'e') return { x: target.x + w, y: target.y + h / 2 };
        return { x: target.x + w / 2, y: target.y + h / 2 };
      }
    }
    if (rawPt && Number.isFinite(rawPt.x) && Number.isFinite(rawPt.y)) return { x: rawPt.x, y: rawPt.y };
    return null;
  }

  function findSnapShapeAt(wx, wy, excludeId = null) {
    const b = board();
    const pad = 26;
    for (let i = b.items.length - 1; i >= 0; i--) {
      const it = b.items[i];
      if (!it || it.id === excludeId || it.type === 'arrow' || it.type === 'stroke' || it.container) continue;
      if (it.x == null || it.y == null) continue;
      const w = it.w || 160;
      const h = it.h || 60;
      if (wx >= it.x - pad && wx <= it.x + w + pad && wy >= it.y - pad && wy <= it.y + h + pad) {
        const ports = [
          ['n', it.x + w / 2, it.y],
          ['e', it.x + w, it.y + h / 2],
          ['s', it.x + w / 2, it.y + h],
          ['w', it.x, it.y + h / 2],
        ];
        let best = ports[0];
        let bestD = Infinity;
        for (const p of ports) {
          const d = Math.hypot(wx - p[1], wy - p[2]);
          if (d < bestD) { bestD = d; best = p; }
        }
        return { id: it.id, port: best[0] };
      }
    }
    return null;
  }

  function startConnectorHandleDrag(ev, arrow, kind) {
    ev.stopPropagation();
    ev.preventDefault();
    const b = board();
    const p1Start = resolveArrowPoint(arrow, 'from') || { x: 100, y: 100 };
    const p2Start = resolveArrowPoint(arrow, 'to') || { x: 260, y: 100 };
    const sr = stage.getBoundingClientRect();
    const toW = (cx, cy) => ({
      x: Math.round((cx - sr.left - b.view.x) / (b.view.scale || 1)),
      y: Math.round((cy - sr.top - b.view.y) / (b.view.scale || 1)),
    });
    const downW = toW(ev.clientX, ev.clientY);
    pushUndo();

    const onMove = (me) => {
      const cur = toW(me.clientX, me.clientY);
      if (kind === 'mid') {
        const dx = cur.x - downW.x;
        const dy = cur.y - downW.y;
        delete arrow.from; delete arrow.fromPort;
        delete arrow.to; delete arrow.toPort;
        arrow.p1 = { x: Math.round(p1Start.x + dx), y: Math.round(p1Start.y + dy) };
        arrow.p2 = { x: Math.round(p2Start.x + dx), y: Math.round(p2Start.y + dy) };
      } else if (kind === 'from') {
        const snap = findSnapShapeAt(cur.x, cur.y, arrow.to);
        if (snap) {
          arrow.from = snap.id;
          arrow.fromPort = snap.port;
          delete arrow.p1;
        } else {
          delete arrow.from;
          delete arrow.fromPort;
          arrow.p1 = cur;
        }
      } else if (kind === 'to') {
        const snap = findSnapShapeAt(cur.x, cur.y, arrow.from);
        if (snap) {
          arrow.to = snap.id;
          arrow.toPort = snap.port;
          delete arrow.p2;
        } else {
          delete arrow.to;
          delete arrow.toPort;
          arrow.p2 = cur;
        }
      }
      render();
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      save();
      render();
      setStatus(kind === 'mid' ? 'Moved connector.' : 'Updated connector endpoint.');
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function syncSelectionHud() {
    const b = board();
    if (!b || ui.mmView !== 'map' || !mmViewEl.hidden) {
      selHud.hidden = true;
      return;
    }
    const sel = [...getSelection()].map(itemById).filter(Boolean);
    if (sel.length !== 1) {
      selHud.hidden = true;
      return;
    }
    const it = sel[0];
    const sc = b.view.scale || 1;
    const sr = stage.getBoundingClientRect();
    const hudW = 300;
    const hudH = 92;
    let anchorX = sr.width - 360;
    let anchorY = 34;

    if (it.type === 'arrow') {
      const p1 = resolveArrowPoint(it, 'from');
      const p2 = resolveArrowPoint(it, 'to');
      if (p1 && p2) {
        anchorX = Math.max(p1.x, p2.x) * sc + b.view.x + 16;
        anchorY = Math.min(p1.y, p2.y) * sc + b.view.y - 12;
      }
    } else if (it.x != null && it.y != null) {
      anchorX = (it.x + (it.w || 160)) * sc + b.view.x + 14;
      // The HUD sits clear of the object, not over it: its own height comes off
      // the top, so the words of a tile stay free to press. With no room above,
      // it goes below the object instead.
      const boxTop = it.y * sc + b.view.y;
      const boxBottom = (it.y + (it.h || 0)) * sc + b.view.y;
      anchorY = boxTop - hudH - 10;
      if (anchorY < 28) anchorY = boxBottom + 10;
    }

    const left = Math.max(24, Math.min(sr.width - hudW - 64, Math.round(anchorX)));
    const top = Math.max(28, Math.min(sr.height - hudH - 16, Math.round(anchorY)));

    selHud.style.left = `${left}px`;
    selHud.style.top = `${top}px`;
    selHud.innerHTML = '';

    const btns = el('div', { class: 'vs-hud-btns' });
    const hbtn = (lbl, fn, on = false) => el('button', { type: 'button', class: 'vs-hud-btn' + (on ? ' on' : ''), text: lbl, onclick: fn });

    if (it.type === 'arrow') {
      const glued = Boolean(it.from || it.to);
      btns.append(
        hbtn('Edit Label', () => editLinkLabel?.(it.id)),
        hbtn('Ortho', () => { pushUndo(); it.line = 'orthogonal'; save(); render(); }, (it.line || 'orthogonal') === 'orthogonal'),
        hbtn('Straight', () => { pushUndo(); it.line = 'straight'; save(); render(); }, it.line === 'straight'),
        hbtn('Curved', () => { pushUndo(); it.line = 'curved'; save(); render(); }, it.line === 'curved'),
        hbtn('Flip', () => {
          pushUndo();
          [it.from, it.to] = [it.to, it.from];
          [it.fromPort, it.toPort] = [it.toPort, it.fromPort];
          [it.p1, it.p2] = [it.p2, it.p1];
          save(); render();
        }),
        glued ? hbtn('Detach Ends', () => {
          const p1 = resolveArrowPoint(it, 'from');
          const p2 = resolveArrowPoint(it, 'to');
          pushUndo();
          delete it.from; delete it.fromPort; delete it.to; delete it.toPort;
          if (p1) it.p1 = p1;
          if (p2) it.p2 = p2;
          save(); render();
        }) : null,
        hbtn('Delete', () => deleteSelection()),
      );
      selHud.append(
        el('div', { class: 'vs-hud-head' }, el('span', { text: `↗ Connector · ${glued ? 'Attached' : 'Free / Unattached'}` })),
        btns,
        el('div', { class: 'vs-hud-tip', text: 'Drag blue end circles to reshape or snap onto shapes; drag center diamond to move.' }),
      );
    } else if (it.container || it.shape === 'swimlane' || it.material === 'fileFolder') {
      const attached = it.holdInside !== false;
      btns.append(
        hbtn(attached ? 'Detach Inside' : 'Attach Inside', () => {
          pushUndo();
          it.holdInside = !attached;
          if (it.holdInside) {
            for (const ch of b.items) {
              if (ch.id === it.id || ch.type === 'arrow' || ch.type === 'stroke' || ch.x == null) continue;
              const cx = ch.x + (ch.w || 120) / 2;
              const cy = ch.y + (ch.h || 50) / 2;
              if (cx >= it.x && cx <= it.x + it.w && cy >= it.y && cy <= it.y + it.h) ch.boxId = it.id;
            }
          } else {
            for (const ch of b.items) { if (ch.boxId === it.id) delete ch.boxId; }
          }
          save(); render(); syncSelectionHud();
          setStatus(it.holdInside ? `"${it.label || 'Group'}" now carries items inside when moved.` : `"${it.label || 'Group'}" detached — moves freely without moving items below.`);
        }, attached),
        hbtn('Explorer', () => openGroupExplorer(it.id)),
        hbtn('Ungroup', () => ungroupSelected(it.id)),
        hbtn('Delete', () => deleteSelection()),
      );
      selHud.append(
        el('div', { class: 'vs-hud-head' }, el('span', { text: `📁 ${it.label || 'Group'} · ${attached ? 'Attached' : 'Detached'}` })),
        btns,
        el('div', { class: 'vs-hud-tip', text: attached ? 'Attached — moving this frame carries items inside. Click Detach Inside to move frame alone.' : 'Detached — moves freely without grabbing items underneath. Click Attach Inside to lock them in.' }),
      );
    } else {
      btns.append(
        it.type === 'box' ? hbtn('+ YES/NO', runAddYesNo) : null,
        hbtn('Group', groupSelectedItems),
        hbtn('Format', () => openRightPane('format')),
        hbtn('Duplicate', () => duplicateSelection()),
        hbtn('Delete', () => deleteSelection()),
      );
      selHud.append(
        el('div', { class: 'vs-hud-head' }, el('span', { text: `${it.material ? '📄' : '🔷'} ${itemLabel(it)}` })),
        btns,
        el('div', { class: 'vs-hud-tip', text: 'Double-click to edit text · Click blue arrows to AutoConnect · Right-click for more.' }),
      );
    }
    selHud.hidden = false;
  }

  function syncAutoConnect() {
    acLayer.innerHTML = '';
    const b = board();
    if (!b) return;
    const rawSel = [...getSelection()].map(itemById).filter(Boolean);

    // 1. If a single Connector (arrow) is selected, render draggable Start, Move & End handles!
    if (rawSel.length === 1 && rawSel[0].type === 'arrow') {
      const arrow = rawSel[0];
      const p1 = resolveArrowPoint(arrow, 'from');
      const p2 = resolveArrowPoint(arrow, 'to');
      if (p1 && p2) {
        const sc = b.view.scale || 1;
        const sx = (wx) => Math.round(wx * sc + b.view.x);
        const sy = (wy) => Math.round(wy * sc + b.view.y);
        const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
        acLayer.append(
          el('button', {
            type: 'button', class: 'vs-conn-handle', title: 'Drag Start point (drop near a shape to glue)',
            'aria-label': 'Connector start handle',
            style: `left:${sx(p1.x)}px;top:${sy(p1.y)}px`,
            onpointerdown: (ev) => startConnectorHandleDrag(ev, arrow, 'from'),
          }),
          el('button', {
            type: 'button', class: 'vs-conn-handle mid', title: 'Drag to move connector · Double-click to edit label',
            'aria-label': 'Connector move handle',
            style: `left:${sx(mid.x)}px;top:${sy(mid.y)}px`,
            onpointerdown: (ev) => startConnectorHandleDrag(ev, arrow, 'mid'),
            ondblclick: (ev) => { ev.stopPropagation(); editLinkLabel?.(arrow.id); },
          }),
          el('button', {
            type: 'button', class: 'vs-conn-handle', title: 'Drag End point (drop near a shape to glue)',
            'aria-label': 'Connector end handle',
            style: `left:${sx(p2.x)}px;top:${sy(p2.y)}px`,
            onpointerdown: (ev) => startConnectorHandleDrag(ev, arrow, 'to'),
          }),
        );
      }
      return;
    }

    if (!ui.showAutoConnect) return;
    const sel = rawSel.filter((i) => (i.type === 'box' || i.type === 'note' || i.type === 'image') && !i.container);
    if (sel.length !== 1) return;
    const it = sel[0];
    const sc = b.view.scale || 1;
    const sx = (wx) => wx * sc + b.view.x;
    const sy = (wy) => wy * sc + b.view.y;
    const w = it.w || 160;
    const h = it.h || 68;
    const pad = 20;
    const dirs = [
      ['n', '▲', sx(it.x + w / 2), sy(it.y) - pad, 'AutoConnect Up'],
      ['e', '▶', sx(it.x + w) + pad, sy(it.y + h / 2), 'AutoConnect Right'],
      ['s', '▼', sx(it.x + w / 2), sy(it.y + h) + pad, 'AutoConnect Down'],
      ['w', '◀', sx(it.x) - pad, sy(it.y + h / 2), 'AutoConnect Left'],
    ];
    for (const [dir, glyph, px, py, tip] of dirs) {
      const btn = el('button', {
        type: 'button',
        class: 'vs-ac-btn',
        title: `${tip} (click to connect to nearby shape or add next)`,
        'aria-label': tip,
        text: glyph,
        style: `left:${Math.round(px)}px;top:${Math.round(py)}px`,
        onpointerdown: (ev) => ev.stopPropagation(),
        onclick: (ev) => {
          ev.stopPropagation();
          autoConnectNext(dir, 'process');
        },
      });
      acLayer.append(btn);
    }
  }

  function syncDataBadges() {
    dgLayer.innerHTML = '';
    if (!ui.showDataBadges) return;
    const b = board();
    if (!b) return;
    const sc = b.view.scale || 1;
    for (const it of b.items) {
      if (!it.data || typeof it.data !== 'object') continue;
      const entries = Object.entries(it.data).filter(([, v]) => String(v ?? '').trim() !== '');
      if (!entries.length) continue;
      const w = it.w || 140;
      const h = it.h || 60;
      const px = (it.x + w / 2) * sc + b.view.x;
      const py = (it.y + h) * sc + b.view.y;
      const pillScale = Math.max(0.45, Math.min(1, sc));
      const baseStyle = `left:${Math.round(px)}px;top:${Math.round(py)}px;transform:translate(-50%,2px) scale(${pillScale.toFixed(2)});transform-origin:top center`;

      // Interactive on-canvas What-If controls for Input/Variable nodes (data.Value without Formula)
      const isInputNode = it.data.Value != null && String(it.data.Value).trim() !== '' && !it.data.Formula && !it.data.Expr && !it.data.Rule;
      if (isInputNode) {
        const rawStr = String(it.data.Value).trim();
        const up = rawStr.toUpperCase();
        const isBool = up === 'YES' || up === 'NO' || up === 'TRUE' || up === 'FALSE';
        const numVal = Number(rawStr.replace(/[$,%\s]/g, ''));
        const isNum = !isBool && Number.isFinite(numVal) && rawStr !== '';
        const applyVal = (nextVal) => {
          pushUndo();
          it.data.Value = String(nextVal);
          evaluateBoardLogic(b.items);
          save();
          render();
          syncDataBadges();
        };
        const pill = el('span', { class: 'vs-dg-pill is-ctrl', style: baseStyle, onpointerdown: (ev) => ev.stopPropagation() });
        if (it.data.Var) pill.append(el('span', { text: `${it.data.Var}:` }));
        if (isBool) {
          const truthy = up === 'YES' || up === 'TRUE';
          pill.append(el('button', {
            type: 'button',
            class: `vs-ctrl-btn ${truthy ? 'yes' : 'no'}`,
            title: 'Click to toggle YES / NO',
            text: truthy ? '✓ YES' : '✗ NO',
            onclick: (ev) => { ev.stopPropagation(); applyVal(truthy ? 'NO' : 'YES'); },
          }));
        } else if (isNum) {
          const step = Math.abs(numVal) >= 5000 ? 1000 : Math.abs(numVal) >= 500 ? 100 : Math.abs(numVal) >= 50 ? 10 : 1;
          pill.append(
            el('button', {
              type: 'button', class: 'vs-ctrl-btn', title: `Decrease by ${step}`, text: '−',
              onclick: (ev) => { ev.stopPropagation(); applyVal(Math.round((numVal - step) * 1000) / 1000); },
            }),
            el('span', {
              class: 'vs-ctrl-val', title: 'Click to type a custom value', text: rawStr,
              onclick: async (ev) => {
                ev.stopPropagation();
                const next = await window.askText(`Set ${it.data.Var || it.label || 'Value'}`, rawStr, { okLabel: 'Set' });
                if (next !== null && next.trim() !== '') applyVal(next.trim());
              },
            }),
            el('button', {
              type: 'button', class: 'vs-ctrl-btn', title: `Increase by ${step}`, text: '+',
              onclick: (ev) => { ev.stopPropagation(); applyVal(Math.round((numVal + step) * 1000) / 1000); },
            }),
          );
        } else {
          pill.append(el('span', { text: rawStr }));
        }
        dgLayer.append(pill);
        continue;
      }

      // Prioritize live Result & Formula/Value so evaluated outputs always appear prominently on the badge
      const priorityKeys = { Result: 0, Value: 1, Formula: 2, Status: 3, Progress: 4, Priority: 5 };
      entries.sort(([a], [b]) => (priorityKeys[a] ?? 99) - (priorityKeys[b] ?? 99));
      const summary = entries.slice(0, 2).map(([k, v]) => `${k}: ${v}`).join(' · ');
      const resVal = String(it.data.Result || '').toUpperCase();
      const resCls = resVal === 'YES' ? ' is-yes' : resVal === 'NO' ? ' is-no' : resVal === 'MAYBE' ? ' is-maybe' : '';
      dgLayer.append(el('span', {
        class: `vs-dg-pill${resCls}`,
        text: summary,
        style: baseStyle,
      }));
    }
  }

  // ------------------------------------------------------- 4. Synchronized MindManager Enterprise Views (Kanban / Gantt / Outline)
  const mmViewEl = el('section', { id: 'vs-mm-view', 'aria-label': 'MindManager Enterprise View', hidden: true });
  stage.append(mmViewEl);

  function focusTopicOnMap(id) {
    ui.mmView = 'map';
    syncMindView();
    renderRibbon();
    setSelection([id]);
    const it = itemById(id);
    if (it) {
      const b = board();
      const sr = stage.getBoundingClientRect();
      b.view.x = sr.width / 2 - (it.x + (it.w || 150) / 2) * (b.view.scale || 1);
      b.view.y = sr.height / 2 - (it.y + (it.h || 50) / 2) * (b.view.scale || 1);
      render();
    }
  }

  function syncMindView() {
    if (ui.mmView === 'map') {
      mmViewEl.hidden = true;
      return;
    }
    mmViewEl.hidden = false;
    mmViewEl.innerHTML = '';
    const b = board();
    const { topics, children, roots } = buildTopicTree(b.items);

    const viewTitles = { kanban: 'Kanban Board View', gantt: 'Gantt Project Timeline', outline: 'Hierarchical Outline View' };
    const bar = el('div', { class: 'vs-mm-bar' },
      el('div', { class: 'vs-mm-title', text: `${viewTitles[ui.mmView]} — ${b.name || 'Board'}` }),
      el('div', { class: 'vs-mm-pills' },
        el('button', { type: 'button', class: 'fc-pack-tab' + (ui.mmView === 'kanban' ? ' on' : ''), text: 'Kanban', onclick: () => setMindView('kanban') }),
        el('button', { type: 'button', class: 'fc-pack-tab' + (ui.mmView === 'gantt' ? ' on' : ''), text: 'Gantt', onclick: () => setMindView('gantt') }),
        el('button', { type: 'button', class: 'fc-pack-tab' + (ui.mmView === 'outline' ? ' on' : ''), text: 'Outline', onclick: () => setMindView('outline') }),
        el('button', { type: 'button', class: 'fc-pack-tab', text: '↑ Roll-Up', onclick: runRollups }),
        el('button', { type: 'button', class: 'fc-pack-tab', text: '⚡ SmartRules', onclick: runSmartRules }),
        el('button', { type: 'button', class: 'fc-pack-tab on', text: '✕ Visio View', onclick: () => setMindView('map') }),
      ),
    );
    const body = el('div', { class: 'vs-mm-body' });

    if (!topics.length) {
      body.append(
        el('p', { text: 'No topics on this board yet.' }),
        el('button', { type: 'button', class: 'fc-action-btn primary', text: 'Load Enterprise Project Map Template', onclick: () => loadMindMapTemplate('project') }),
      );
      mmViewEl.append(bar, body);
      return;
    }

    if (ui.mmView === 'kanban') {
      const cols = ['Todo', 'In Progress', 'Review', 'Done'];
      const leafTopics = topics.filter((t) => !(children.get(t.id) || []).length || t.mm?.role !== 'central');
      const grid = el('div', { class: 'vs-kanban' });

      const moveStatus = (topic, nextStatus) => {
        const mm = ensureMM(topic);
        pushUndo();
        mm.status = nextStatus;
        if (nextStatus === 'Done') mm.progress = 100;
        else if (nextStatus === 'Todo' && mm.progress === 100) mm.progress = 0;
        else if (nextStatus === 'In Progress' && mm.progress === 0) mm.progress = 50;
        else if (nextStatus === 'Review' && mm.progress < 75) mm.progress = 75;
        computeTaskRollups(b.items);
        applySmartRules(b.items, DEFAULT_SMART_RULES);
        save();
        render();
        syncMindView();
      };

      for (const colStatus of cols) {
        const colCards = leafTopics.filter((t) => {
          const st = t.mm?.status || 'Todo';
          return st === colStatus || (colStatus === 'Todo' && st === 'Blocked');
        });
        const colEl = el('div', { class: 'vs-kcol', 'data-status': colStatus },
          el('div', { class: 'vs-kcol-head' }, el('span', { text: colStatus }), el('span', { class: 'vs-ktag', text: String(colCards.length) })),
        );
        colEl.addEventListener('dragover', (e) => { e.preventDefault(); colEl.classList.add('drag-over'); });
        colEl.addEventListener('dragleave', () => colEl.classList.remove('drag-over'));
        colEl.addEventListener('drop', (e) => {
          e.preventDefault();
          colEl.classList.remove('drag-over');
          const id = e.dataTransfer?.getData('text/plain');
          const t = itemById(id);
          if (t) moveStatus(t, colStatus);
        });

        for (const t of colCards) {
          const mm = ensureMM(t);
          const idx = cols.indexOf(colStatus);
          const card = el('div', {
            class: 'vs-kcard',
            draggable: 'true',
            style: `border-left-color:${t.stroke || '#3955a3'}`,
          },
            el('div', { class: 'vs-kcard-title', text: (t.label || 'Topic').replace(/\n/g, ' ') }),
            el('div', { class: 'vs-kcard-meta' },
              mm.priority ? el('span', { class: 'vs-ktag' + (mm.priority === 1 ? ' p1' : ''), text: `P${mm.priority}` }) : null,
              mm.status === 'Blocked' ? el('span', { class: 'vs-ktag p1', text: 'Blocked' }) : null,
              mm.owner ? el('span', { class: 'vs-ktag', text: mm.owner }) : null,
              mm.due ? el('span', { class: 'vs-ktag', text: mm.due }) : null,
              mm.cost ? el('span', { class: 'vs-ktag', text: `$${Number(mm.cost).toLocaleString()}` }) : null,
            ),
            el('div', { class: 'vs-kprog' }, el('i', { style: `width:${mm.progress || 0}%` })),
            el('div', { class: 'vs-kcard-acts' },
              idx > 0 ? el('button', { type: 'button', class: 'fc-mini-pill', text: '←', title: `Move to ${cols[idx - 1]}`, onclick: () => moveStatus(t, cols[idx - 1]) }) : el('span'),
              el('button', { type: 'button', class: 'fc-mini-pill', text: 'Map', title: 'Focus on Mind Map', onclick: () => focusTopicOnMap(t.id) }),
              idx < cols.length - 1 ? el('button', { type: 'button', class: 'fc-mini-pill', text: '→', title: `Move to ${cols[idx + 1]}`, onclick: () => moveStatus(t, cols[idx + 1]) }) : el('span'),
            ),
          );
          card.addEventListener('dragstart', (e) => { e.dataTransfer?.setData('text/plain', t.id); });
          colEl.append(card);
        }
        grid.append(colEl);
      }
      body.append(grid);
    } else if (ui.mmView === 'gantt') {
      const parseD = (s) => (s ? Date.parse(s) : NaN);
      const dates = topics.flatMap((t) => [parseD(t.mm?.start), parseD(t.mm?.due)]).filter(Number.isFinite);
      const minD = dates.length ? Math.min(...dates) : Date.now();
      const maxD = dates.length ? Math.max(...dates) : minD + 30 * 86400000;
      const span = Math.max(86400000, maxD - minD);

      const ordered = [];
      const seen = new Set();
      const walk = (node, depth) => {
        if (seen.has(node.id)) return;
        seen.add(node.id);
        ordered.push({ node, depth, isParent: (children.get(node.id) || []).length > 0 });
        for (const k of (children.get(node.id) || [])) walk(k, depth + 1);
      };
      for (const r of roots) walk(r, 0);

      const table = el('table', { class: 'vs-gantt' },
        el('thead', null, el('tr', null,
          el('th', { text: 'Topic / Deliverable' }),
          el('th', { text: 'Owner' }),
          el('th', { text: 'Progress' }),
          el('th', { text: 'Cost' }),
          el('th', { text: `Timeline (${new Date(minD).toISOString().slice(0, 10)} → ${new Date(maxD).toISOString().slice(0, 10)})` }),
        )),
      );
      const tbody = el('tbody');
      for (const { node, depth, isParent } of ordered) {
        const mm = ensureMM(node);
        const s = parseD(mm.start);
        const e = parseD(mm.due);
        const leftPct = Number.isFinite(s) ? ((s - minD) / span) * 100 : 0;
        const widthPct = Number.isFinite(s) && Number.isFinite(e) ? Math.max(4, ((e - s) / span) * 100) : (isParent ? 100 : 12);
        const barEl = el('div', {
          class: 'vs-gantt-bar' + (isParent ? ' parent' : '') + (mm.progress >= 100 ? ' done' : ''),
          style: `left:${leftPct.toFixed(1)}%;width:${Math.min(100 - leftPct, widthPct).toFixed(1)}%`,
          title: `${node.label}: ${mm.start || '?'} → ${mm.due || '?'} (${mm.progress || 0}%)`,
        }, el('i', { style: `width:${mm.progress || 0}%` }));
        tbody.append(el('tr', null,
          el('td', { style: `padding-left:${10 + depth * 18}px;font-weight:${isParent ? 700 : 500};cursor:pointer`, text: (node.label || 'Topic').replace(/\n/g, ' '), onclick: () => focusTopicOnMap(node.id) }),
          el('td', { text: mm.owner || '—' }),
          el('td', { text: `${mm.progress || 0}%` }),
          el('td', { text: mm.cost ? `$${Number(mm.cost).toLocaleString()}` : '—' }),
          el('td', null, el('div', { class: 'vs-gantt-track' }, barEl)),
        ));
      }
      table.append(tbody);
      body.append(table);
    } else if (ui.mmView === 'outline') {
      const wrap = el('div', { class: 'vs-outline' });
      const seen = new Set();
      const walk = (node, depth) => {
        if (seen.has(node.id)) return;
        seen.add(node.id);
        const mm = ensureMM(node);
        wrap.append(el('div', { class: 'vs-ol-row', style: `padding-left:${10 + depth * 22}px` },
          el('span', { class: 'vs-ol-lbl', text: (node.label || 'Topic').replace(/\n/g, ' '), onclick: () => focusTopicOnMap(node.id) }),
          mm.priority ? el('span', { class: 'vs-ktag' + (mm.priority === 1 ? ' p1' : ''), text: `P${mm.priority}` }) : null,
          mm.owner ? el('span', { class: 'vs-ktag', text: mm.owner }) : null,
          el('button', {
            type: 'button',
            class: 'fc-mini-pill',
            text: `${mm.progress || 0}%`,
            title: 'Cycle Progress (0 → 50 → 100%)',
            onclick: () => {
              pushUndo();
              mm.progress = mm.progress >= 100 ? 0 : mm.progress >= 50 ? 100 : 50;
              mm.status = mm.progress === 100 ? 'Done' : mm.progress > 0 ? 'In Progress' : 'Todo';
              computeTaskRollups(b.items);
              applySmartRules(b.items, DEFAULT_SMART_RULES);
              save(); render(); syncMindView();
            },
          }),
          el('button', {
            type: 'button',
            class: 'fc-mini-pill',
            text: '+ Sub',
            onclick: () => { setSelection([node.id]); addMindSubtopic(); syncMindView(); },
          }),
        ));
        for (const k of (children.get(node.id) || [])) walk(k, depth + 1);
      };
      for (const r of roots) walk(r, 0);
      body.append(wrap);
    }

    mmViewEl.append(bar, body);
  }

  // MindManager Rapid Keyboard Shortcuts (Tab = Subtopic, Alt+Enter = Sibling)
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) return;
    if (ui.mmView !== 'map') return;
    const sel = [...getSelection()].map(itemById).filter((i) => i && i.type === 'box' && !i.container);
    if (sel.length !== 1) return;
    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      addMindSubtopic();
    } else if (e.key === 'Enter' && e.altKey) {
      e.preventDefault();
      addMindSibling();
    }
  });

  // ------------------------------------------------------- 5. Interactive YES / NO Logic Simulator Bar & Ring
  const logicBar = el('div', { id: 'vs-logic-bar', role: 'region', 'aria-label': 'Boolean Logic Simulator', hidden: true });
  const logicRing = el('div', { id: 'vs-logic-ring', 'aria-hidden': 'true', hidden: true });
  logicBar.addEventListener('pointerdown', (ev) => ev.stopPropagation());
  stage.append(logicRing, logicBar);

  function syncLogicSimulator() {
    if (!sim.active || !sim.currentId) {
      logicBar.hidden = true;
      logicRing.hidden = true;
      return;
    }
    const b = board();
    const cur = itemById(sim.currentId);
    if (!cur) {
      stopLogicSim();
      return;
    }
    const sc = b.view.scale || 1;
    const pad = 6;
    logicRing.hidden = false;
    logicRing.style.left = `${Math.round(cur.x * sc + b.view.x - pad)}px`;
    logicRing.style.top = `${Math.round(cur.y * sc + b.view.y - pad)}px`;
    logicRing.style.width = `${Math.round((cur.w || 150) * sc + pad * 2)}px`;
    logicRing.style.height = `${Math.round((cur.h || 60) * sc + pad * 2)}px`;

    const choices = getOutgoingChoices(b.items, cur.id);
    const curTitle = (cur.label || cur.text || 'Step').replace(/\n/g, ' ');
    const btns = el('div', { class: 'vs-lg-btns' });

    if (choices.length) {
      for (const ch of choices) {
        const prefix = ch.kind === 'yes' ? '✓ ' : ch.kind === 'no' ? '✗ ' : '';
        btns.append(el('button', {
          type: 'button',
          class: `vs-lg-btn ${ch.kind}`,
          title: `Go to: ${ch.targetLabel}`,
          text: `${prefix}${ch.label}`,
          onclick: () => {
            sim.currentId = ch.toId;
            sim.history.push({ id: ch.toId, via: ch.label });
            setSelection([ch.toId]);
            syncLogicSimulator();
          },
        }));
      }
    } else {
      btns.append(el('span', { class: 'vs-ktag done', text: '✓ Outcome Reached' }));
    }

    if (sim.history.length > 1) {
      btns.append(el('button', {
        type: 'button',
        class: 'vs-lg-btn',
        text: '← Back',
        onclick: () => {
          sim.history.pop();
          sim.currentId = sim.history[sim.history.length - 1].id;
          setSelection([sim.currentId]);
          syncLogicSimulator();
        },
      }));
    }
    btns.append(
      el('button', {
        type: 'button',
        class: 'vs-lg-btn',
        text: '↺ Restart',
        onclick: () => {
          const first = sim.history[0]?.id || findEntryNode(b.items)?.id;
          if (!first) return;
          sim.currentId = first;
          sim.history = [{ id: first, via: '' }];
          setSelection([first]);
          syncLogicSimulator();
        },
      }),
      el('button', {
        type: 'button',
        class: 'vs-lg-btn',
        text: '✕ Stop',
        onclick: stopLogicSim,
      }),
    );

    const trailText = sim.history.map((h) => {
      const node = itemById(h.id);
      const lbl = (node?.label || node?.text || 'Step').replace(/\n/g, ' ');
      return h.via ? `[${h.via}] → ${lbl}` : lbl;
    }).join('  ');

    logicBar.hidden = false;
    logicBar.innerHTML = '';
    logicBar.append(
      el('span', { class: 'vs-lg-badge', text: 'Logic Sim' }),
      el('span', { class: 'vs-lg-step', text: curTitle }),
      btns,
      el('div', { class: 'vs-lg-trail', text: `Path: ${trailText}` }),
    );
  }

  setTouchMode(ui.touchMode, true);
  renderRibbon();
  syncPageFrame();
  syncRulers();
  syncStatusBar();
  syncAutoConnect();
  syncDataBadges();
  syncLogicSimulator();
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
      syncRulers();
      syncAutoConnect();
      syncDataBadges();
      syncLogicSimulator();
    }).observe(stage);
  }

  return {
    syncView() {
      syncPageFrame();
      syncRulers();
      syncStatusBar();
      syncAutoConnect();
      syncSelectionHud();
      syncDataBadges();
      syncLogicSimulator();
      if (ui.rightOpen && ui.rightTab === 'map') renderRightBody();
    },
    syncSelection() {
      syncStatusBar();
      syncAutoConnect();
      syncSelectionHud();
      syncDataBadges();
      if (ui.rightOpen) renderRightBody();
    },
    downloadVsdx,
    openRightPane,
    setTouchMode,
  };
}
