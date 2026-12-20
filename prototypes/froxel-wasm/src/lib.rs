//! UTF-8 JSON in transferable buffers. The worker sends only masks, never reference answers.
mod hull;

use hull::{Carved, Side, View};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
#[cfg(target_arch = "wasm32")]
use wasm_bindgen::prelude::*;

const MAX_BYTES: usize = 256 * 1024;
const MAX_SIDE: usize = 128;
const MAX_VOLUME: u32 = 100_000; // Matches the native get_voxels response limit.

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Request {
    size: [u32; 3],
    origin: [i32; 3],
    cells_per_pixel: f64,
    coverage: f64,
    palette: Option<u8>,
    views: Vec<Mask>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Mask {
    view: String,
    rows: Vec<String>,
    #[serde(default)]
    legend: HashMap<char, u8>,
}

impl Mask {
    fn prepare(self, palette: Option<u8>) -> Result<View, String> {
        let side = Side::parse(&self.view)?;
        let rows = self.rows.len();
        let cols = self.rows.iter().map(String::len).max().unwrap_or_default();
        if !(1..=MAX_SIDE).contains(&rows) || !(1..=MAX_SIDE).contains(&cols) {
            return Err(format!("mask sides must be 1..{MAX_SIDE}"));
        }
        if self.legend.values().any(|&slot| slot == 0) {
            return Err("legend slots must be 1..255".into());
        }
        // Like Froxel's mask_from_rows, pad shorter rows with empty space.
        let mut pixels = vec![0; rows * cols];
        for (y, row) in self.rows.iter().enumerate() {
            if !row.is_ascii() {
                return Err("this probe accepts ASCII rows only".into());
            }
            for (x, ch) in row.chars().enumerate() {
                if ch != ' ' && ch != '.' {
                    let slot = palette.or_else(|| self.legend.get(&ch).copied());
                    pixels[y * cols + x] = slot.ok_or(
                        "a rows character has no legend entry: add it to legend or pass palette",
                    )?;
                }
            }
        }
        Ok(View {
            side,
            rows: rows as u32,
            cols: cols as u32,
            pixels,
            offset: [0; 2],
        })
    }
}

fn process(bytes: &[u8]) -> Result<Carved, String> {
    if bytes.len() > MAX_BYTES {
        return Err("request exceeds 256 KiB".into());
    }
    // Serde also accepts positional arrays for structs. MCP requires named fields.
    let raw: serde_json::Value =
        serde_json::from_slice(bytes).map_err(|e| format!("invalid request: {e}"))?;
    let views = raw
        .get("views")
        .and_then(|v| v.as_array())
        .ok_or("expected a request object with views")?;
    if !(2..=6).contains(&views.len()) {
        return Err("expected 2 to 6 cardinal views".into());
    }
    if let Some(i) = views.iter().position(|v| !v.is_object()) {
        return Err(format!("view {i} must be an object"));
    }
    let req: Request = serde_json::from_value(raw).map_err(|e| format!("invalid request: {e}"))?;
    if req.cells_per_pixel != 1.0 {
        return Err("only one cell per pixel is supported".into());
    }
    // At one cell per pixel the covered area of a pixel is either zero or one.
    if !(0.0..=1.0).contains(&req.coverage) {
        return Err("coverage must be 0..1".into());
    }
    if req.palette == Some(0) {
        return Err("palette must be 1..255".into());
    }
    for (&n, offset) in req.size.iter().zip(req.origin) {
        if !(1..=MAX_SIDE as u32).contains(&n) {
            return Err(format!("size must be 1..{MAX_SIDE} cells a side"));
        }
        offset
            .checked_add(n as i32 - 1)
            .ok_or("origin plus size overflows i32")?;
    }
    if req.size.iter().product::<u32>() > MAX_VOLUME {
        return Err(format!("box exceeds {MAX_VOLUME} cells"));
    }
    let views = req
        .views
        .into_iter()
        .map(|m| m.prepare(req.palette))
        .collect::<Result<Vec<_>, _>>()?;
    if req.palette.is_none() && views.iter().all(|v| v.pixels.iter().all(|&slot| slot == 0)) {
        return Err("no view has a colour image: pass palette, or path on a view".into());
    }
    let result = hull::carve_from_views(views, req.size, req.origin.into())?;
    // Match Session::write_cells, including when only empty columns exceed the world.
    if let Some(b) = &result.bounds {
        if [b.min, b.max]
            .iter()
            .any(|&(x, y, z)| [x, y, z].iter().any(|n| !(-1024..1024).contains(n)))
        {
            return Err("coordinate outside the world [-1024, 1024)".into());
        }
    }
    Ok(result)
}

#[derive(Serialize)]
struct Failure {
    error: String,
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen)]
pub fn carve(bytes: &[u8]) -> Vec<u8> {
    match process(bytes) {
        Ok(result) => serde_json::to_vec(&result),
        Err(error) => serde_json::to_vec(&Failure { error }),
    }
    .expect("only integers and strings are serialized")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};

    const STAIR: &[u8] = include_bytes!("../../../tools/qa/fixtures/stair.json");

    fn stair() -> Value {
        serde_json::from_slice(STAIR).unwrap()
    }

    fn run(req: Value) -> Value {
        serde_json::from_slice(&carve(&serde_json::to_vec(&req).unwrap())).unwrap()
    }

    #[test]
    fn stair_geometry() {
        let result = process(STAIR).unwrap();
        assert_eq!(result.cells.len(), 11);
        assert_eq!(result.cells[2], (0, 0, 2, 7));
        assert_eq!(result.cells[10], (3, 2, 0, 7));
        assert!(result.cells.windows(2).all(|w| w[0] < w[1]));
        assert_eq!(
            result.views.iter().map(|v| v.covered).collect::<Vec<_>>(),
            [7, 6, 7]
        );
    }

    #[test]
    fn ties_use_view_order() {
        let mut request = stair();
        request.as_object_mut().unwrap().remove("palette");
        for (i, v) in request["views"]
            .as_array_mut()
            .unwrap()
            .iter_mut()
            .enumerate()
        {
            v["legend"] = json!({"x":i+1});
        }
        assert_eq!(run(request.clone())["cells"][2], json!([0, 0, 2, 1]));
        request["views"].as_array_mut().unwrap().reverse();
        assert_eq!(run(request)["cells"][2], json!([0, 0, 2, 3]));
    }

    #[test]
    fn disjoint_masks_are_empty() {
        let mut request = stair();
        request["views"][1]["rows"] = json!(["...", "...", "..."]);
        let result = run(request);
        assert_eq!(result["cells"], json!([]));
        assert!(result["bounds"].is_null());
    }

    #[test]
    fn check_occupied_world_bounds_only() {
        let mut req = stair();
        req["origin"] = json!([1021, -1024, 0]);
        assert_eq!(
            run(req.clone())["error"],
            "coordinate outside the world [-1024, 1024)"
        );
        req["views"][0]["rows"][2] = json!("xxx.");
        assert_eq!(run(req.clone())["bounds"]["max"][0], 1023);
        req["origin"] = json!([1021, -1025, 0]);
        assert!(run(req)["error"].is_string());
    }

    #[test]
    fn reject_invalid_requests_before_carving() {
        for (key, bad) in [
            ("origin", json!([i32::MAX, 0, 0])),
            ("size", json!([129, 1, 1])),
            ("size", json!([128, 128, 128])),
            ("size", json!([0, 2, 3])),
            ("palette", json!(0)),
            ("cellsPerPixel", json!(2)),
            ("coverage", json!(1.1)),
            ("smooth", json!(1)),
            ("views", json!([])),
        ] {
            let mut req = stair();
            req[key] = bad;
            assert!(run(req)["error"].is_string(), "{key}");
        }
        assert!(process(&vec![0; MAX_BYTES + 1]).is_err());
        assert!(process(&[0xff]).is_err());
        let views = json!([["front", ["x"], {}], ["left", ["x"], {}]]);
        assert!(run(json!([[1, 1, 1], [0, 0, 0], 1, 0.5, 7, views]))["error"].is_string());
        let mut positional = stair();
        positional["views"] = views;
        assert_eq!(run(positional)["error"], "view 0 must be an object");
        let mut req = stair();
        req["views"][1]["view"] = json!("front");
        assert_eq!(run(req)["error"], "two views look from the front");
        let mut req = stair();
        req["views"][0]["depth"] = json!(true);
        assert!(run(req)["error"].is_string());
    }
}
