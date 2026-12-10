// FlowCraft Core: Visio Arrange Operations (Align, Distribute, Match Size)
// Pure geometry helpers operating on any array of positioned items ({ x, y, w, h }).

function validItems(items) {
  return (items || []).filter((it) => it && Number.isFinite(it.x) && Number.isFinite(it.y) && Number.isFinite(it.w) && Number.isFinite(it.h));
}

export function alignItems(items, mode) {
  const list = validItems(items);
  if (list.length < 2) return false;

  if (mode === 'left') {
    const target = Math.min(...list.map((i) => i.x));
    for (const i of list) i.x = Math.round(target);
  } else if (mode === 'right') {
    const target = Math.max(...list.map((i) => i.x + i.w));
    for (const i of list) i.x = Math.round(target - i.w);
  } else if (mode === 'center') {
    const minX = Math.min(...list.map((i) => i.x));
    const maxX = Math.max(...list.map((i) => i.x + i.w));
    const mid = (minX + maxX) / 2;
    for (const i of list) i.x = Math.round(mid - i.w / 2);
  } else if (mode === 'top') {
    const target = Math.min(...list.map((i) => i.y));
    for (const i of list) i.y = Math.round(target);
  } else if (mode === 'bottom') {
    const target = Math.max(...list.map((i) => i.y + i.h));
    for (const i of list) i.y = Math.round(target - i.h);
  } else if (mode === 'middle') {
    const minY = Math.min(...list.map((i) => i.y));
    const maxY = Math.max(...list.map((i) => i.y + i.h));
    const mid = (minY + maxY) / 2;
    for (const i of list) i.y = Math.round(mid - i.h / 2);
  } else {
    return false;
  }
  return true;
}

export function distributeItems(items, axis) {
  const list = validItems(items);
  if (list.length < 3) return false;

  if (axis === 'h') {
    list.sort((a, b) => a.x - b.x);
    const first = list[0];
    const last = list[list.length - 1];
    const totalW = list.reduce((s, i) => s + i.w, 0);
    const span = (last.x + last.w) - first.x;
    const gap = (span - totalW) / (list.length - 1);
    let cursor = first.x + first.w + gap;
    for (let k = 1; k < list.length - 1; k += 1) {
      list[k].x = Math.round(cursor);
      cursor += list[k].w + gap;
    }
    return true;
  }
  if (axis === 'v') {
    list.sort((a, b) => a.y - b.y);
    const first = list[0];
    const last = list[list.length - 1];
    const totalH = list.reduce((s, i) => s + i.h, 0);
    const span = (last.y + last.h) - first.y;
    const gap = (span - totalH) / (list.length - 1);
    let cursor = first.y + first.h + gap;
    for (let k = 1; k < list.length - 1; k += 1) {
      list[k].y = Math.round(cursor);
      cursor += list[k].h + gap;
    }
    return true;
  }
  return false;
}

export function matchSize(items, mode = 'both') {
  const list = validItems(items);
  if (list.length < 2) return false;
  const ref = list[0];
  for (let k = 1; k < list.length; k += 1) {
    if (mode === 'w' || mode === 'both') list[k].w = ref.w;
    if (mode === 'h' || mode === 'both') list[k].h = ref.h;
  }
  return true;
}
