// WBCraft / FlowCraft Core: Groups, Containment & Cross-Group Connection Explorer Engine
// Zero-dependency ES module shared across Craft apps.

export function isGroupContainer(it) {
  return Boolean(it && it.type === 'box' && (it.container || it.shape === 'swimlane' || it.material === 'fileFolder'));
}

export function itemLabel(it) {
  if (!it) return 'Unknown';
  const raw = (it.label || it.text || it.shape || it.material || it.type || 'Item').trim();
  return raw.replace(/\s+/g, ' ').slice(0, 60) || 'Untitled';
}

function centerInside(child, container) {
  if (!child || !container || child.id === container.id) return false;
  if (child.x == null || child.y == null || container.x == null || container.y == null) return false;
  const cx = child.x + (child.w || 120) / 2;
  const cy = child.y + (child.h || 50) / 2;
  return cx >= container.x && cx <= container.x + (container.w || 0)
    && cy >= container.y && cy <= container.y + (container.h || 0);
}

/**
 * Analyzes all groups/containers, their member items (explicit boxId OR spatial containment),
 * ungrouped items, and all item-to-item & group-to-group connections.
 */
export function buildGroupExplorerModel(items = []) {
  const list = Array.isArray(items) ? items : [];
  const byId = new Map(list.map((i) => [i.id, i]));
  const groups = list.filter(isGroupContainer);
  const groupIds = new Set(groups.map((g) => g.id));
  const membersByGroup = new Map(groups.map((g) => [g.id, []]));
  const groupOfItem = new Map();

  // Sort groups smallest-area-first so nested containers claim inner items first
  const groupsByArea = [...groups].sort((a, b) => ((a.w || 0) * (a.h || 0)) - ((b.w || 0) * (b.h || 0)));

  const nonArrows = list.filter((it) => it && it.type !== 'arrow' && it.type !== 'stroke');
  for (const it of nonArrows) {
    if (groupIds.has(it.id)) continue;
    let ownerId = null;
    if (it.boxId && groupIds.has(it.boxId)) {
      ownerId = it.boxId;
    } else {
      for (const g of groupsByArea) {
        if (centerInside(it, g)) {
          ownerId = g.id;
          break;
        }
      }
    }
    if (ownerId) {
      groupOfItem.set(it.id, ownerId);
      membersByGroup.get(ownerId).push(it);
    }
  }

  const ungrouped = nonArrows.filter((it) => !groupIds.has(it.id) && !groupOfItem.has(it.id));

  // Connections (both item-level and rolled up to group-level)
  const links = [];
  const incomingByItem = new Map();
  const outgoingByItem = new Map();
  const groupEdges = new Map(); // "g1->g2" -> { fromGroup, toGroup, links: [] }

  const pushMap = (map, k, v) => {
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(v);
  };

  for (const a of list) {
    if (!a || a.type !== 'arrow' || !a.from || !a.to) continue;
    const fromItem = byId.get(a.from);
    const toItem = byId.get(a.to);
    if (!fromItem || !toItem) continue;
    const fromGroupId = groupIds.has(fromItem.id) ? fromItem.id : (groupOfItem.get(fromItem.id) || null);
    const toGroupId = groupIds.has(toItem.id) ? toItem.id : (groupOfItem.get(toItem.id) || null);
    const rec = {
      id: a.id,
      label: (a.label || '').trim(),
      fromId: fromItem.id,
      toId: toItem.id,
      fromLabel: itemLabel(fromItem),
      toLabel: itemLabel(toItem),
      fromGroupId,
      toGroupId,
      fromGroupLabel: fromGroupId ? itemLabel(byId.get(fromGroupId)) : null,
      toGroupLabel: toGroupId ? itemLabel(byId.get(toGroupId)) : null,
    };
    links.push(rec);
    pushMap(outgoingByItem, fromItem.id, rec);
    pushMap(incomingByItem, toItem.id, rec);
    if (fromGroupId && fromGroupId !== fromItem.id) pushMap(outgoingByItem, fromGroupId, rec);
    if (toGroupId && toGroupId !== toItem.id) pushMap(incomingByItem, toGroupId, rec);
    if (fromGroupId && toGroupId && fromGroupId !== toGroupId) {
      const key = `${fromGroupId}->${toGroupId}`;
      if (!groupEdges.has(key)) {
        groupEdges.set(key, {
          fromGroupId,
          toGroupId,
          fromGroupLabel: rec.fromGroupLabel,
          toGroupLabel: rec.toGroupLabel,
          links: [],
        });
      }
      groupEdges.get(key).links.push(rec);
    }
  }

  return {
    byId,
    groups,
    membersByGroup,
    groupOfItem,
    ungrouped,
    links,
    incomingByItem,
    outgoingByItem,
    groupConnections: [...groupEdges.values()],
  };
}

/**
 * Wraps the given items in a new snug Group container box and binds their boxId.
 */
export function createGroupAroundItems(items, selectedIds, uid, name = 'New Group') {
  const set = new Set(selectedIds || []);
  const targets = (items || []).filter((it) => set.has(it.id) && it.type !== 'arrow' && it.type !== 'stroke' && it.x != null && it.y != null);
  if (!targets.length) return null;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const t of targets) {
    minX = Math.min(minX, t.x);
    minY = Math.min(minY, t.y);
    maxX = Math.max(maxX, t.x + (t.w || 160));
    maxY = Math.max(maxY, t.y + (t.h || 60));
  }
  const pad = 28;
  const groupBox = {
    id: uid(),
    type: 'box',
    shape: 'process',
    container: true,
    x: Math.round(minX - pad),
    y: Math.round(minY - pad - 10),
    w: Math.round(maxX - minX + pad * 2),
    h: Math.round(maxY - minY + pad * 2 + 10),
    label: name,
    fill: 'rgba(57, 85, 163, 0.05)',
    stroke: '#3955a3',
    ink: '#1b2b52',
  };
  for (const t of targets) t.boxId = groupBox.id;
  return { groupBox, memberIds: targets.map((t) => t.id) };
}

/**
 * Releases all members of a Group container and returns the remaining items list.
 */
export function ungroupContainer(items, groupId) {
  const model = buildGroupExplorerModel(items);
  const members = model.membersByGroup.get(groupId) || [];
  for (const m of members) {
    if (m.boxId === groupId) delete m.boxId;
  }
  const nextItems = (items || []).filter((it) => it.id !== groupId);
  return { nextItems, releasedIds: members.map((m) => m.id) };
}
