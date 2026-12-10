//! WBcraft engine — the headless part of the board, in Rust.
//!
//! Alpha: a board is JSON (the same shape `docs/FORMAT.md` describes), and the
//! engine applies commands to it, computes hand-drawn geometry and a render
//! scene. The host supplies the DOM, canvas or native window.
//!
//! The ABI is deliberately tiny: JSON strings in and out through linear memory,
//! no wasm-bindgen, so any host can drive it (the JS glue lives in `dist/engine.js`).

use std::cell::RefCell;
use serde_json::{json, Map, Value};

const VERSION: &str = env!("CARGO_PKG_VERSION");

thread_local! {
    static ENGINE: RefCell<Engine> = RefCell::new(Engine::new());
    static OUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

static EMPTY: Vec<Value> = Vec::new();

#[derive(Default)]
struct Engine {
    board: Value,
    counter: u64,
}

impl Engine {
    fn new() -> Self {
        Self {
            board: json!({ "id": "", "name": "", "items": [] }),
            counter: 0,
        }
    }

    fn items(&self) -> &Vec<Value> {
        self.board
            .get("items")
            .and_then(Value::as_array)
            .unwrap_or(&EMPTY)
    }

    fn items_mut(&mut self) -> &mut Vec<Value> {
        if !self.board.get("items").map(Value::is_array).unwrap_or(false) {
            self.board["items"] = json!([]);
        }
        self.board["items"].as_array_mut().expect("items array")
    }

    fn new_id(&mut self) -> String {
        loop {
            self.counter += 1;
            let id = format!("w{:x}", self.counter);
            let taken = self
                .items()
                .iter()
                .any(|it| it.get("id").and_then(Value::as_str) == Some(id.as_str()));
            if !taken {
                return id;
            }
        }
    }

    fn load(&mut self, input: Value) -> Result<(), String> {
        let board = input.get("board").cloned().unwrap_or(input);
        if !board.is_object() {
            return Err("board must be an object".into());
        }
        if !board.get("items").map(Value::is_array).unwrap_or(false) {
            return Err("board.items must be an array".into());
        }
        self.counter = 0;
        self.board = board;
        Ok(())
    }

    fn apply(&mut self, cmd: &str, args: Value) -> Result<Value, String> {
        let args = if args.is_null() { json!({}) } else { args };
        if !args.is_object() {
            return Err("args must be an object".into());
        }
        match cmd {
            "add" => self.add(args),
            "update" => self.update(args),
            "move" => self.move_item(args),
            "resize" => self.resize(args),
            "rm" | "remove" => self.remove(args),
            "clear" => {
                self.items_mut().clear();
                Ok(json!({ "ok": true }))
            }
            "stack" => self.stack(args),
            "info" => Ok(self.info()),
            "state" => Ok(self.board.clone()),
            "scene" => Ok(scene(&self.board)),
            "geometry" => geometry(args),
            other => Err(format!("unknown command: {other}")),
        }
    }

    fn info(&self) -> Value {
        let mut counts = Map::new();
        for it in self.items() {
            let kind = it.get("type").and_then(Value::as_str).unwrap_or("");
            let n = counts.get(kind).and_then(Value::as_u64).unwrap_or(0) + 1;
            counts.insert(kind.to_string(), json!(n));
        }
        json!({ "version": VERSION, "items": self.items().len(), "counts": counts })
    }

    fn add(&mut self, args: Value) -> Result<Value, String> {
        let mut it = args.as_object().cloned().ok_or("args must be an object")?;
        let kind = it
            .get("type")
            .and_then(Value::as_str)
            .unwrap_or("note")
            .to_string();
        if !["note", "text", "box", "stroke", "image", "arrow", "trace"].contains(&kind.as_str()) {
            return Err(
                "type must be one of note, text, box, stroke, image, arrow, trace".into(),
            );
        }
        let id = match it.get("id").and_then(Value::as_str) {
            Some(given) => given.to_string(),
            None => self.new_id(),
        };
        if self
            .items()
            .iter()
            .any(|x| x.get("id").and_then(Value::as_str) == Some(id.as_str()))
        {
            return Err(format!("an item with id {id} already exists"));
        }
        it.insert("id".into(), json!(id));
        it.insert("type".into(), json!(kind));
        let mut item = Value::Object(it);
        match kind.as_str() {
            "note" => {
                set_num(&mut item, "x", 0.0);
                set_num(&mut item, "y", 0.0);
                clamp_num(&mut item, "w", 110.0, 4000.0, 190.0);
                clamp_num(&mut item, "h", 80.0, 4000.0, 150.0);
                set_str(&mut item, "text", "");
                if item.get("color").and_then(Value::as_str).is_none() {
                    item["color"] = json!("yellow");
                }
            }
            "box" => {
                set_num(&mut item, "x", 0.0);
                set_num(&mut item, "y", 0.0);
                clamp_num(&mut item, "w", 20.0, 20000.0, 320.0);
                clamp_num(&mut item, "h", 20.0, 20000.0, 240.0);
                if item.get("label").and_then(Value::as_str).is_none() {
                    item["label"] = json!("group");
                }
                keep_shape(&mut item);
            }
            "text" => {
                set_num(&mut item, "x", 0.0);
                set_num(&mut item, "y", 0.0);
                set_str(&mut item, "text", "");
                clamp_num(&mut item, "size", 8.0, 160.0, 26.0);
            }
            "stroke" => {
                let ok = item
                    .get("points")
                    .and_then(Value::as_array)
                    .map(|p| p.len() >= 2)
                    .unwrap_or(false);
                if !ok {
                    return Err("stroke.points needs at least two [x, y] points".into());
                }
            }
            "arrow" => {
                let has = ["from", "to"].iter().any(|k| item.get(*k).is_some());
                let free = ["x1", "y1", "x2", "y2"]
                    .iter()
                    .all(|k| item.get(*k).and_then(Value::as_f64).is_some());
                if !has && !free {
                    return Err("arrow needs from/to item ids, or x1,y1,x2,y2".into());
                }
                style_arrow(&mut item);
            }
            "trace" => {
                let ok = item
                    .get("of")
                    .and_then(Value::as_object)
                    .and_then(|o| o.get("item"))
                    .and_then(Value::as_str)
                    .is_some();
                if !ok {
                    return Err("trace.of.item is required".into());
                }
                clamp_num(&mut item, "w", 80.0, 4000.0, 190.0);
                clamp_num(&mut item, "h", 70.0, 4000.0, 150.0);
            }
            _ => {}
        }
        self.items_mut().push(item.clone());
        Ok(json!({ "ok": true, "item": item }))
    }

    fn update(&mut self, args: Value) -> Result<Value, String> {
        let id = args
            .get("id")
            .and_then(Value::as_str)
            .ok_or("update needs id")?
            .to_string();
        let allowed = [
            "x", "y", "w", "h", "text", "label", "color", "shape", "rot", "size", "line",
            "ends", "dash", "width", "from", "to", "x1", "y1", "x2", "y2", "of", "layer",
            "points", "src", "boxId",
        ];
        let patch: Map<String, Value> = args
            .as_object()
            .unwrap()
            .iter()
            .filter(|(k, _)| allowed.contains(&k.as_str()))
            .map(|(k, v)| (k.clone(), v.clone()))
            .collect();
        {
            let items = self.items_mut();
            let it = items
                .iter_mut()
                .find(|x| x.get("id").and_then(Value::as_str) == Some(id.as_str()))
                .ok_or_else(|| format!("no item with id {id}"))?;
            for (k, v) in patch {
                it[k] = v;
            }
            let kind = it
                .get("type")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            if kind == "box" {
                keep_shape(it);
            }
            if kind == "arrow" {
                style_arrow(it);
            }
        }
        let item = self
            .items()
            .iter()
            .find(|x| x.get("id").and_then(Value::as_str) == Some(id.as_str()))
            .cloned()
            .unwrap_or(Value::Null);
        Ok(json!({ "ok": true, "item": item }))
    }

    fn move_item(&mut self, args: Value) -> Result<Value, String> {
        let id = args
            .get("id")
            .and_then(Value::as_str)
            .ok_or("move needs id")?
            .to_string();
        let dx = args.get("dx").and_then(Value::as_f64);
        let dy = args.get("dy").and_then(Value::as_f64);
        let x = args.get("x").and_then(Value::as_f64);
        let y = args.get("y").and_then(Value::as_f64);
        let items = self.items_mut();
        let it = items
            .iter_mut()
            .find(|i| i.get("id").and_then(Value::as_str) == Some(id.as_str()))
            .ok_or_else(|| format!("no item with id {id}"))?;
        if let Some(dx) = dx {
            shift(it, "x", dx);
        }
        if let Some(dy) = dy {
            shift(it, "y", dy);
        }
        if let Some(x) = x {
            it["x"] = json!(x.round());
        }
        if let Some(y) = y {
            it["y"] = json!(y.round());
        }
        Ok(json!({ "ok": true, "id": id }))
    }

    fn resize(&mut self, args: Value) -> Result<Value, String> {
        let id = args
            .get("id")
            .and_then(Value::as_str)
            .ok_or("resize needs id")?
            .to_string();
        let factor = args.get("factor").and_then(Value::as_f64).unwrap_or(1.0);
        let w_arg = args.get("w").and_then(Value::as_f64);
        let h_arg = args.get("h").and_then(Value::as_f64);
        let items = self.items_mut();
        let it = items
            .iter_mut()
            .find(|i| i.get("id").and_then(Value::as_str) == Some(id.as_str()))
            .ok_or_else(|| format!("no item with id {id}"))?;
        let kind = it.get("type").and_then(Value::as_str).unwrap_or("");
        if !["note", "box", "image", "trace"].contains(&kind) {
            return Err("only notes, boxes, pictures and traces resize".into());
        }
        let min_w = if kind == "box" { 48.0 } else { 110.0 };
        let min_h = if kind == "box" { 48.0 } else { 80.0 };
        let w = w_arg.unwrap_or_else(|| num(it, "w", 190.0) * factor);
        let h = h_arg.unwrap_or_else(|| num(it, "h", 150.0) * factor);
        it["w"] = json!(w.max(min_w).round());
        it["h"] = json!(h.max(min_h).round());
        Ok(json!({ "ok": true, "id": id, "w": it["w"], "h": it["h"] }))
    }

    fn remove(&mut self, args: Value) -> Result<Value, String> {
        let ids: Vec<String> = args
            .get("ids")
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(|v| v.as_str().map(str::to_string))
                    .collect()
            })
            .or_else(|| {
                args.get("id")
                    .and_then(Value::as_str)
                    .map(|s| vec![s.to_string()])
            })
            .ok_or("rm needs id or ids")?;
        let set: Vec<&str> = ids.iter().map(String::as_str).collect();
        let before = self.items().len();
        let items = self.items_mut();
        items.retain(|it| {
            let id = it.get("id").and_then(Value::as_str).unwrap_or("");
            if set.contains(&id) {
                return false;
            }
            if it.get("type").and_then(Value::as_str) == Some("arrow") {
                let from = it.get("from").and_then(Value::as_str).unwrap_or("");
                let to = it.get("to").and_then(Value::as_str).unwrap_or("");
                if set.contains(&from) || set.contains(&to) {
                    return false;
                }
            }
            true
        });
        let left = items.len();
        Ok(json!({ "ok": true, "removed": before - left, "ids": ids }))
    }

    fn stack(&mut self, args: Value) -> Result<Value, String> {
        let ids: Vec<String> = args
            .get("ids")
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(|v| v.as_str().map(str::to_string))
                    .collect()
            })
            .or_else(|| {
                args.get("id")
                    .and_then(Value::as_str)
                    .map(|s| vec![s.to_string()])
            })
            .ok_or("stack needs id or ids")?;
        let mode = args.get("mode").and_then(Value::as_str).unwrap_or("front");
        let set: Vec<&str> = ids.iter().map(String::as_str).collect();
        let items = self.items_mut();
        let mut picked = Vec::new();
        let mut rest = Vec::new();
        for it in items.drain(..) {
            let hit = it
                .get("id")
                .and_then(Value::as_str)
                .map(|id| set.contains(&id))
                .unwrap_or(false);
            if hit {
                picked.push(it);
            } else {
                rest.push(it);
            }
        }
        if mode == "back" {
            picked.extend(rest);
            *items = picked;
        } else {
            rest.extend(picked);
            *items = rest;
        }
        Ok(json!({ "ok": true, "ids": ids, "mode": mode }))
    }
}

fn num(it: &Value, key: &str, default: f64) -> f64 {
    it.get(key).and_then(Value::as_f64).unwrap_or(default)
}

fn set_num(it: &mut Value, key: &str, default: f64) {
    if it.get(key).and_then(Value::as_f64).is_none() {
        it[key] = json!(default);
    }
}

fn clamp_num(it: &mut Value, key: &str, min: f64, max: f64, default: f64) {
    let v = it.get(key).and_then(Value::as_f64).unwrap_or(default);
    it[key] = json!(v.max(min).min(max));
}

fn set_str(it: &mut Value, key: &str, default: &str) {
    if it.get(key).and_then(Value::as_str).is_none() {
        it[key] = json!(default);
    }
}

fn shift(it: &mut Value, key: &str, delta: f64) {
    let v = num(it, key, 0.0) + delta;
    it[key] = json!(v.round());
}

fn keep_shape(it: &mut Value) {
    let shape = it.get("shape").and_then(Value::as_str).unwrap_or("");
    let ok = [
        "process", "decision", "terminator", "data", "document", "database", "hexagon",
        "circle", "cloud",
    ];
    if !ok.contains(&shape) {
        if let Some(obj) = it.as_object_mut() {
            obj.remove("shape");
        }
    }
}

fn style_arrow(it: &mut Value) {
    let line = it.get("line").and_then(Value::as_str).unwrap_or("curve");
    it["line"] = json!(if line == "straight" { "straight" } else { "curve" });
    let ends = it.get("ends").and_then(Value::as_str).unwrap_or("one");
    it["ends"] = json!(if ["none", "one", "both", "dot"].contains(&ends) {
        ends
    } else {
        "one"
    });
    let dash = it.get("dash").and_then(Value::as_str).unwrap_or("solid");
    it["dash"] = json!(if ["solid", "dashed", "dotted"].contains(&dash) {
        dash
    } else {
        "solid"
    });
    let width = it.get("width").and_then(Value::as_f64).unwrap_or(2.4);
    it["width"] = json!(width.clamp(1.0, 12.0));
}

// ------------------------------------------------------------------ geometry

struct Rand {
    h: u32,
}

impl Rand {
    fn seeded(seed: &str) -> Self {
        let mut h: u32 = 2_166_136_261;
        for ch in seed.chars() {
            h ^= ch as u32;
            h = h.wrapping_mul(16_777_619);
        }
        Self { h }
    }

    fn next(&mut self) -> f64 {
        self.h ^= self.h << 13;
        self.h ^= self.h >> 17;
        self.h ^= self.h << 5;
        (self.h % 10_000) as f64 / 10_000.0
    }
}

fn round1(n: f64) -> f64 {
    (n * 10.0).round() / 10.0
}

fn push_edge(points: &mut Vec<[f64; 2]>, r: &mut Rand, x1: f64, y1: f64, x2: f64, y2: f64, step: f64) {
    let length = ((x2 - x1).powi(2) + (y2 - y1).powi(2)).sqrt();
    let count = ((length / step).round() as usize).max(2);
    for i in 0..count {
        let t = i as f64 / count as f64;
        points.push([
            x1 + (x2 - x1) * t + (r.next() - 0.5) * 3.2,
            y1 + (y2 - y1) * t + (r.next() - 0.5) * 3.2,
        ]);
    }
}

fn rough_rect_points(x: f64, y: f64, w: f64, h: f64, seed: &str, step: f64) -> Vec<[f64; 2]> {
    let mut r = Rand::seeded(&format!("rough-{seed}"));
    let mut points = Vec::new();
    push_edge(&mut points, &mut r, x, y, x + w, y, step);
    push_edge(&mut points, &mut r, x + w, y, x + w, y + h, step);
    push_edge(&mut points, &mut r, x + w, y + h, x, y + h, step);
    push_edge(&mut points, &mut r, x, y + h, x, y, step);
    points
}

fn paper_clip(id: &str) -> String {
    let mut r = Rand::seeded(&format!("paper-{id}"));
    let mut parts: Vec<String> = Vec::new();
    for p in [0.0, 13.0, 29.0, 46.0, 63.0, 80.0, 92.0, 100.0] {
        parts.push(format!("{}% {}%", round1(p + r.next() * 1.2 - 0.6), round1(r.next() * 1.2)));
    }
    for p in [14.0, 36.0, 60.0, 84.0] {
        parts.push(format!("{}% {}%", round1(100.0 - r.next() * 1.2), p));
    }
    for p in [100.0, 86.0, 70.0, 52.0, 34.0, 18.0, 8.0, 0.0] {
        parts.push(format!("{}% {}%", round1(p + r.next() * 1.2 - 0.6), round1(100.0 - r.next() * 1.2)));
    }
    for p in [84.0, 60.0, 36.0, 14.0] {
        parts.push(format!("{}% {}%", round1(r.next() * 1.2), p));
    }
    format!("polygon({})", parts.join(", "))
}

fn tilt_of(it: &Value) -> f64 {
    if let Some(rot) = it.get("rot").and_then(Value::as_f64) {
        return rot;
    }
    let id = it.get("id").and_then(Value::as_str).unwrap_or("");
    let mut r = Rand::seeded(&format!("rot-{id}"));
    ((r.next() * 3.6 - 1.8) * 10.0).round() / 10.0
}

fn centre(it: &Value) -> (f64, f64) {
    (
        num(it, "x", 0.0) + num(it, "w", 0.0) / 2.0,
        num(it, "y", 0.0) + num(it, "h", 0.0) / 2.0,
    )
}

fn edge_point(it: &Value, to: (f64, f64)) -> (f64, f64) {
    let (cx, cy) = centre(it);
    let w = num(it, "w", 0.0);
    let h = num(it, "h", 0.0);
    if w == 0.0 || h == 0.0 {
        return to;
    }
    let dx = to.0 - cx;
    let dy = to.1 - cy;
    if dx == 0.0 && dy == 0.0 {
        return (cx, cy);
    }
    let shape = it.get("shape").and_then(Value::as_str).unwrap_or("");
    if shape == "decision" || shape == "hexagon" {
        let s = 1.0 / (dx.abs() / (w / 2.0) + dy.abs() / (h / 2.0));
        return (cx + dx * s, cy + dy * s);
    }
    if shape == "circle" || shape == "cloud" || shape == "terminator" {
        let s = 1.0 / ((dx / (w / 2.0)).powi(2) + (dy / (h / 2.0)).powi(2)).sqrt();
        return (cx + dx * s, cy + dy * s);
    }
    let sx = if dx != 0.0 { w / 2.0 / dx.abs() } else { f64::INFINITY };
    let sy = if dy != 0.0 { h / 2.0 / dy.abs() } else { f64::INFINITY };
    let s = sx.min(sy);
    (cx + dx * s, cy + dy * s)
}

fn arrow_look(from: (f64, f64), to: (f64, f64), it: &Value) -> Value {
    let id = it.get("id").and_then(Value::as_str).unwrap_or("");
    let line = it.get("line").and_then(Value::as_str).unwrap_or("curve");
    let ends = it.get("ends").and_then(Value::as_str).unwrap_or("one");
    let dash = it.get("dash").and_then(Value::as_str).unwrap_or("solid");
    let width = num(it, "width", 2.4);
    let length = ((to.0 - from.0).powi(2) + (to.1 - from.1).powi(2))
        .sqrt()
        .max(0.1);
    let head = (8.0 + length * 0.06).min(15.0);
    let (curve, control) = if line == "straight" {
        (
            format!(
                "M{} {} L{} {}",
                round1(from.0),
                round1(from.1),
                round1(to.0),
                round1(to.1)
            ),
            ((from.0 + to.0) / 2.0, (from.1 + to.1) / 2.0),
        )
    } else {
        let nx = -(to.1 - from.1) / length;
        let ny = (to.0 - from.0) / length;
        let mut r = Rand::seeded(&format!("arrow-{id}"));
        let bend = (0.05 + r.next() * 0.13) * length * if r.next() > 0.5 { 1.0 } else { -1.0 };
        let cx = (from.0 + to.0) / 2.0 + nx * bend;
        let cy = (from.1 + to.1) / 2.0 + ny * bend;
        (
            format!(
                "M{} {} Q{} {} {} {}",
                round1(from.0),
                round1(from.1),
                round1(cx),
                round1(cy),
                round1(to.0),
                round1(to.1)
            ),
            (cx, cy),
        )
    };
    let head_at = |a: (f64, f64), b: (f64, f64)| {
        let angle = (b.1 - a.1).atan2(b.0 - a.0);
        format!(
            "M{} {} L{} {} L{} {}",
            round1(b.0 - head * (angle - 0.5).cos()),
            round1(b.1 - head * (angle - 0.5).sin()),
            round1(b.0),
            round1(b.1),
            round1(b.0 - head * (angle + 0.5).cos()),
            round1(b.1 - head * (angle + 0.5).sin())
        )
    };
    let mut heads = String::new();
    if ends == "one" || ends == "both" {
        heads.push_str(&head_at(control, to));
    }
    if ends == "both" {
        heads.push(' ');
        heads.push_str(&head_at(control, from));
    }
    let dot = if ends == "dot" {
        json!({ "x": round1(to.0), "y": round1(to.1), "r": round1((head * 0.32).max(2.5)) })
    } else {
        Value::Null
    };
    json!({
        "curve": curve,
        "head": heads,
        "dot": dot,
        "line": line,
        "ends": ends,
        "dash": dash,
        "dashArray": if dash == "dashed" { "11 7" } else if dash == "dotted" { "2 6" } else { "" },
        "width": width,
        "color": it.get("color").and_then(Value::as_str).unwrap_or("#8a5a2b"),
    })
}

fn scene(board: &Value) -> Value {
    let items = board
        .get("items")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let by_id = |id: &str| items.iter().find(|it| it.get("id").and_then(Value::as_str) == Some(id));
    let mut links = Vec::new();
    for it in &items {
        if it.get("type").and_then(Value::as_str) != Some("arrow") {
            continue;
        }
        let free = ["x1", "y1", "x2", "y2"]
            .iter()
            .all(|k| it.get(*k).and_then(Value::as_f64).is_some());
        let ends = match (it.get("from").and_then(Value::as_str), it.get("to").and_then(Value::as_str)) {
            (Some(f), Some(t)) => match (by_id(f), by_id(t)) {
                (Some(a), Some(b)) => Some((edge_point(a, centre(b)), edge_point(b, centre(a)))),
                _ => None,
            },
            _ if free => Some((
                (num(it, "x1", 0.0), num(it, "y1", 0.0)),
                (num(it, "x2", 0.0), num(it, "y2", 0.0)),
            )),
            _ => None,
        };
        if let Some((p1, p2)) = ends {
            let mut look = arrow_look(p1, p2, it);
            look["id"] = it.get("id").cloned().unwrap_or(Value::Null);
            links.push(look);
        }
    }
    let mut min_x = f64::INFINITY;
    let mut min_y = f64::INFINITY;
    let mut max_x = f64::NEG_INFINITY;
    let mut max_y = f64::NEG_INFINITY;
    for it in &items {
        let kind = it.get("type").and_then(Value::as_str).unwrap_or("");
        if kind == "stroke" {
            if let Some(points) = it.get("points").and_then(Value::as_array) {
                for p in points {
                    if let Some(xy) = p.as_array() {
                        if let (Some(x), Some(y)) = (
                            xy.first().and_then(Value::as_f64),
                            xy.get(1).and_then(Value::as_f64),
                        ) {
                            min_x = min_x.min(x);
                            min_y = min_y.min(y);
                            max_x = max_x.max(x);
                            max_y = max_y.max(y);
                        }
                    }
                }
            }
            continue;
        }
        if !["note", "box", "text", "image", "trace"].contains(&kind) {
            continue;
        }
        min_x = min_x.min(num(it, "x", 0.0));
        min_y = min_y.min(num(it, "y", 0.0));
        max_x = max_x.max(num(it, "x", 0.0) + num(it, "w", 0.0));
        max_y = max_y.max(num(it, "y", 0.0) + num(it, "h", 0.0));
    }
    let bounds = if min_x.is_finite() {
        json!({ "x": min_x, "y": min_y, "w": max_x - min_x, "h": max_y - min_y })
    } else {
        Value::Null
    };

    // Traces resolve to their source here: the host gets the live item, not a
    // copy it has to look up itself. Cross-board traces report missing.
    let board_id = board.get("id").and_then(Value::as_str).unwrap_or("");
    let mut traces = Vec::new();
    for it in &items {
        if it.get("type").and_then(Value::as_str) != Some("trace") {
            continue;
        }
        let of = it.get("of").cloned().unwrap_or(Value::Null);
        let of_board = of.get("board").and_then(Value::as_str).unwrap_or("");
        let of_item = of.get("item").and_then(Value::as_str).unwrap_or("");
        let source = if of_board.is_empty() || of_board == board_id {
            by_id(of_item).cloned()
        } else {
            None
        };
        traces.push(json!({
            "id": it.get("id").cloned().unwrap_or(Value::Null),
            "of": of,
            "box": {
                "x": num(it, "x", 0.0),
                "y": num(it, "y", 0.0),
                "w": num(it, "w", 190.0),
                "h": num(it, "h", 150.0)
            },
            "kind": source.as_ref().and_then(|s| s.get("type")).cloned().unwrap_or(Value::Null),
            "missing": source.is_none(),
            "source": source.unwrap_or(Value::Null)
        }));
    }

    json!({ "version": VERSION, "board": board, "links": links, "traces": traces, "bounds": bounds })
}

fn geometry(args: Value) -> Result<Value, String> {
    let kind = args
        .get("kind")
        .and_then(Value::as_str)
        .ok_or("geometry needs kind")?;
    match kind {
        "roughRect" => {
            let x = num(&args, "x", 0.0);
            let y = num(&args, "y", 0.0);
            let w = num(&args, "w", 100.0);
            let h = num(&args, "h", 100.0);
            let seed = args.get("seed").and_then(Value::as_str).unwrap_or("seed");
            let step = num(&args, "step", 30.0);
            Ok(json!({ "points": rough_rect_points(x, y, w, h, seed, step) }))
        }
        "paperClip" => {
            let id = args.get("id").and_then(Value::as_str).unwrap_or("seed");
            Ok(json!({ "clipPath": paper_clip(id) }))
        }
        "arrow" => {
            let from = (num(&args, "x1", 0.0), num(&args, "y1", 0.0));
            let to = (num(&args, "x2", 0.0), num(&args, "y2", 0.0));
            Ok(arrow_look(from, to, &args))
        }
        "edge" => {
            let item = args.get("item").cloned().unwrap_or(json!({}));
            let toward = (num(&args, "towardX", 0.0), num(&args, "towardY", 0.0));
            let (x, y) = edge_point(&item, toward);
            Ok(json!({ "x": x, "y": y }))
        }
        "tilt" => {
            let item = args.get("item").cloned().unwrap_or(json!({}));
            Ok(json!({ "tilt": tilt_of(&item) }))
        }
        other => Err(format!("unknown geometry kind: {other}")),
    }
}

// ----------------------------------------------------------------------- ABI

fn write_out(value: Value) {
    let text = value.to_string();
    OUT.with(|out| {
        let mut out = out.borrow_mut();
        out.clear();
        out.extend_from_slice(text.as_bytes());
    });
}

fn write_err(message: &str) {
    write_out(json!({ "ok": false, "error": message }));
}

unsafe fn read_input(ptr: *const u8, len: usize) -> Result<Value, String> {
    let bytes = std::slice::from_raw_parts(ptr, len);
    serde_json::from_slice(bytes).map_err(|e| format!("invalid JSON: {e}"))
}

#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    let mut buf = Vec::<u8>::with_capacity(len);
    let ptr = buf.as_mut_ptr();
    std::mem::forget(buf);
    ptr
}

#[no_mangle]
pub extern "C" fn dealloc(ptr: *mut u8, len: usize) {
    unsafe {
        let _ = Vec::from_raw_parts(ptr, 0, len);
    }
}

#[no_mangle]
pub extern "C" fn load(ptr: *const u8, len: usize) -> i32 {
    let result = unsafe { read_input(ptr, len) }
        .and_then(|input| ENGINE.with(|engine| engine.borrow_mut().load(input)));
    match result {
        Ok(()) => {
            write_out(json!({ "ok": true }));
            0
        }
        Err(e) => {
            write_err(&e);
            1
        }
    }
}

#[no_mangle]
pub extern "C" fn apply(ptr: *const u8, len: usize) -> i32 {
    let result = unsafe { read_input(ptr, len) }.and_then(|input| {
        let cmd = input
            .get("cmd")
            .and_then(Value::as_str)
            .ok_or("apply needs cmd")?
            .to_string();
        let args = input.get("args").cloned().unwrap_or(json!({}));
        ENGINE.with(|engine| engine.borrow_mut().apply(&cmd, args))
    });
    match result {
        Ok(value) => {
            write_out(value);
            0
        }
        Err(e) => {
            write_err(&e);
            1
        }
    }
}

#[no_mangle]
pub extern "C" fn state() -> i32 {
    let board = ENGINE.with(|engine| engine.borrow().board.clone());
    write_out(board);
    0
}

#[no_mangle]
pub extern "C" fn scene_out() -> i32 {
    let board = ENGINE.with(|engine| engine.borrow().board.clone());
    write_out(scene(&board));
    0
}

#[no_mangle]
pub extern "C" fn out_ptr() -> *const u8 {
    OUT.with(|out| out.borrow().as_ptr())
}

#[no_mangle]
pub extern "C" fn out_len() -> usize {
    OUT.with(|out| out.borrow().len())
}
