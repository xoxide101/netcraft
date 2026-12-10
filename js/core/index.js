// FlowCraft Core: O(1) Item Lookup & Connector Adjacency Index
// Eliminates O(n) scans in itemById() and O(n^2) arrow sweeps during drag frames.

export class BoardIndex {
  constructor() {
    this._board = null;
    this._itemsRef = null;
    this._len = -1;
    this._byId = new Map();
    this._linksByItem = new Map();
    this._dirty = true;
  }

  invalidate() {
    this._dirty = true;
  }

  _ensure(b) {
    if (!b || !Array.isArray(b.items)) {
      this._byId.clear();
      this._linksByItem.clear();
      this._board = null;
      this._itemsRef = null;
      this._len = 0;
      this._dirty = false;
      return;
    }
    if (!this._dirty && this._board === b && this._itemsRef === b.items && this._len === b.items.length) {
      return;
    }
    this._byId.clear();
    this._linksByItem.clear();
    const items = b.items;
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      if (!it || !it.id) continue;
      this._byId.set(it.id, it);
      if (it.type === 'arrow') {
        if (it.from) this._addLink(it.from, it);
        if (it.to && it.to !== it.from) this._addLink(it.to, it);
      }
    }
    this._board = b;
    this._itemsRef = items;
    this._len = items.length;
    this._dirty = false;
  }

  _addLink(targetId, arrow) {
    let set = this._linksByItem.get(targetId);
    if (!set) {
      set = new Set();
      this._linksByItem.set(targetId, set);
    }
    set.add(arrow);
  }

  get(b, id) {
    if (!id) return undefined;
    this._ensure(b);
    return this._byId.get(id);
  }

  has(b, id) {
    if (!id) return false;
    this._ensure(b);
    return this._byId.has(id);
  }

  // Returns unique arrow items attached to any item in `ids` (Set or Array).
  linksFor(b, ids) {
    this._ensure(b);
    const out = new Set();
    if (!ids) return out;
    for (const id of ids) {
      const attached = this._linksByItem.get(id);
      if (!attached) continue;
      for (const arrow of attached) out.add(arrow);
    }
    return out;
  }

  // Fast incremental update when a single item is added.
  onAdd(b, it) {
    if (!it || !it.id) return;
    if (this._dirty || this._board !== b || this._itemsRef !== b.items) {
      this._dirty = true;
      return;
    }
    this._byId.set(it.id, it);
    if (it.type === 'arrow') {
      if (it.from) this._addLink(it.from, it);
      if (it.to && it.to !== it.from) this._addLink(it.to, it);
    }
    this._len = b.items.length;
  }
}
