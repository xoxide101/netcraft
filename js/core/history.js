// FlowCraft Core: Structural Delta Undo/Redo History
// Stores compact per-item diffs instead of cloning entire boards (including base64 images) on every edit.

function cloneItem(it) {
  return JSON.parse(JSON.stringify(it));
}

function itemSig(it) {
  return JSON.stringify(it);
}

// Builds a fast map of id -> serialized item string for diffing against a later board state.
export function captureState(items) {
  const map = new Map();
  const order = [];
  for (let i = 0; i < items.length; i += 1) {
    const it = items[i];
    if (!it || !it.id) continue;
    order.push(it.id);
    map.set(it.id, itemSig(it));
  }
  return { map, order };
}

export function diffStates(before, after) {
  const added = [];
  const removed = [];
  const updated = [];

  for (const [id, prevJson] of before.map) {
    if (!after.map.has(id)) {
      removed.push(JSON.parse(prevJson));
    } else {
      const nextJson = after.map.get(id);
      if (nextJson !== prevJson) {
        updated.push({ id, before: JSON.parse(prevJson), after: JSON.parse(nextJson) });
      }
    }
  }
  for (const [id, nextJson] of after.map) {
    if (!before.map.has(id)) {
      added.push(JSON.parse(nextJson));
    }
  }

  let orderChanged = before.order.length !== after.order.length;
  if (!orderChanged) {
    for (let i = 0; i < before.order.length; i += 1) {
      if (before.order[i] !== after.order[i]) {
        orderChanged = true;
        break;
      }
    }
  }

  return {
    added,
    removed,
    updated,
    orderChanged,
    prevOrder: orderChanged ? before.order : null,
    nextOrder: orderChanged ? after.order : null,
  };
}

// Applies a delta in either 'undo' or 'redo' direction and returns the Set of affected item IDs.
export function applyDelta(items, delta, dir) {
  const isUndo = dir === 'undo';
  const toRemove = isUndo ? delta.added : delta.removed;
  const toAdd = isUndo ? delta.removed : delta.added;
  const targetOrder = isUndo ? delta.prevOrder : delta.nextOrder;

  const affected = new Set();
  const byId = new Map();
  for (let i = 0; i < items.length; i += 1) {
    byId.set(items[i].id, items[i]);
  }

  for (const it of toRemove) {
    byId.delete(it.id);
    affected.add(it.id);
  }
  for (const it of toAdd) {
    byId.set(it.id, cloneItem(it));
    affected.add(it.id);
  }
  for (const u of delta.updated) {
    byId.set(u.id, cloneItem(isUndo ? u.before : u.after));
    affected.add(u.id);
  }

  let nextItems;
  if (delta.orderChanged && targetOrder) {
    nextItems = [];
    const placed = new Set();
    for (const id of targetOrder) {
      const it = byId.get(id);
      if (it) {
        nextItems.push(it);
        placed.add(id);
      }
    }
    for (const [id, it] of byId) {
      if (!placed.has(id)) nextItems.push(it);
    }
  } else {
    nextItems = items
      .filter((it) => byId.has(it.id))
      .map((it) => byId.get(it.id));
    const existing = new Set(nextItems.map((it) => it.id));
    for (const it of toAdd) {
      if (!existing.has(it.id)) nextItems.push(byId.get(it.id));
    }
  }

  return { items: nextItems, affected };
}

export class DeltaHistory {
  constructor(maxDepth = 80) {
    this.maxDepth = maxDepth;
    this.undoStack = [];
    this.redoStack = [];
    this._pending = null;
  }

  get canUndo() {
    return this.undoStack.length > 0;
  }

  get canRedo() {
    return this.redoStack.length > 0;
  }

  // The name of the next step, for the button tooltip.
  get undoLabel() {
    return this.undoStack.length ? (this.undoStack[this.undoStack.length - 1].label || '') : '';
  }

  get redoLabel() {
    return this.redoStack.length ? (this.redoStack[this.redoStack.length - 1].label || '') : '';
  }

  // Starts a pending transaction before mutation; call commit(afterItems) or let next push/undo finalize it.
  // Also supports WBCraft's legacy pushUndo(preSnap) pattern seamlessly!
  // `sheet` is a closed sheet to bring back on undo and close again on redo.
  // `label` names the step on the Undo and Redo buttons.
  push(boardId, beforeState, made, sheet, label, rename) {
    const entry = {
      boardId,
      before: beforeState,
      delta: null,
      ...(made ? { made } : {}),
      ...(sheet ? { sheet } : {}),
      ...(label ? { label } : {}),
      ...(rename ? { rename } : {}),
    };
    this.undoStack.push(entry);
    if (this.undoStack.length > this.maxDepth) this.undoStack.shift();
    this.redoStack.length = 0;
    this._pending = entry;
  }

  // Finalizes any pending entry into a compact delta against the current board items.
  finalize(getBoardById) {
    const entry = this._pending;
    if (!entry || entry.delta) return;
    const b = getBoardById(entry.boardId);
    if (!b) {
      this._pending = null;
      return;
    }
    const after = captureState(b.items);
    entry.delta = diffStates(entry.before, after);
    entry.before = null; // Free the pre-mutation snapshot map!
    this._pending = null;
  }

  popUndo(getBoardById) {
    this.finalize(getBoardById);
    const entry = this.undoStack.pop();
    if (!entry) return null;
    this.redoStack.push(entry);
    return entry;
  }

  popRedo(getBoardById) {
    this.finalize(getBoardById);
    const entry = this.redoStack.pop();
    if (!entry) return null;
    this.undoStack.push(entry);
    return entry;
  }

  clear() {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this._pending = null;
  }
}
