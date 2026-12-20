//! Adapted from Froxel 0.8.0, src/tools/silhouette.rs at dfefdb6490011fe324f4585aac5e7e176ee4b982.
//! Copyright (c) 2026 Roman Vasilyev. MIT, see ../LICENSE-FROXEL.
//!
//! This experiment uses pre-registered masks at one cell per pixel and explicit dimensions.
//! The caller validates the box and palette. Empty pixels have slot 0. This eliminates
//! resampling, file input, RGB quantization, depth maps, smoothing and shell erosion.
//! Retain source view orientation, box placement, intersection, surface distance and ties.

use serde::Serialize;

type Cell = (i32, i32, i32);
/// The side a view looks from, for a model facing −Y with +Z up, named as
/// MCP `model_view` names them: `left` looks from +X (yaw 0), `right` from
/// −X.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Side {
    Front,
    Back,
    Left,
    Right,
    Top,
    Bottom,
}

impl Side {
    pub const NAMES: &'static str = "front, back, left, right, side (left), top, or bottom";

    pub fn parse(name: &str) -> Result<Side, String> {
        Ok(match name {
            "front" => Side::Front,
            "back" => Side::Back,
            "left" | "side" => Side::Left,
            "right" => Side::Right,
            "top" => Side::Top,
            "bottom" => Side::Bottom,
            other => return Err(format!("view must be {}, not `{other}`", Side::NAMES)),
        })
    }

    pub fn name(self) -> &'static str {
        match self {
            Side::Front => "front",
            Side::Back => "back",
            Side::Left => "left",
            Side::Right => "right",
            Side::Top => "top",
            Side::Bottom => "bottom",
        }
    }

    /// The world axis and sign of image right, of image down, and of the
    /// direction toward the camera.
    pub fn axes(self) -> [(usize, i32); 3] {
        match self {
            Side::Front => [(0, 1), (2, -1), (1, -1)],
            Side::Back => [(0, -1), (2, -1), (1, 1)],
            Side::Left => [(1, 1), (2, -1), (0, 1)],
            Side::Right => [(1, -1), (2, -1), (0, -1)],
            Side::Top => [(0, 1), (1, -1), (2, 1)],
            Side::Bottom => [(0, -1), (1, -1), (2, -1)],
        }
    }
}

pub struct View {
    pub side: Side,
    pub cols: u32,
    pub rows: u32,
    pub pixels: Vec<u8>,
    pub offset: [i64; 2],
}

impl View {
    /// The grid cell over box coordinates `along` (the across and down box
    /// axes), with the view's image signs.
    fn at(&self, along: [i64; 2]) -> Option<usize> {
        let [(_, su), (_, sv), _] = self.side.axes();
        let u = along[0] - self.offset[0];
        let v = along[1] - self.offset[1];
        if !(0..i64::from(self.cols)).contains(&u) || !(0..i64::from(self.rows)).contains(&v) {
            return None;
        }
        let col = if su > 0 {
            u
        } else {
            i64::from(self.cols) - 1 - u
        };
        // Image down is −Z or −Y: the bottom row is the lowest cell.
        let row = if sv > 0 {
            v
        } else {
            i64::from(self.rows) - 1 - v
        };
        Some((row * i64::from(self.cols) + col) as usize)
    }
}

#[derive(Serialize, Debug)]
pub struct ViewReport {
    pub view: &'static str,
    pub grid: [u32; 2],
    pub covered: usize,
}

#[derive(Serialize, Debug)]
pub struct Bounds {
    pub min: Cell,
    pub max: Cell,
}

#[derive(Serialize, Debug)]
pub struct Carved {
    pub cells: Vec<(i32, i32, i32, u8)>,
    pub size: [u32; 3],
    pub bounds: Option<Bounds>,
    pub views: Vec<ViewReport>,
}

pub fn carve_from_views(
    mut views: Vec<View>,
    size: [u32; 3],
    origin: Cell,
) -> Result<Carved, String> {
    for (i, view) in views.iter().enumerate() {
        if views[..i].iter().any(|other| other.side == view.side) {
            return Err(format!("two views look from the {}", view.side.name()));
        }
    }

    let mut reports = Vec::new();
    for view in &mut views {
        let [(u, _), (v, _), _] = view.side.axes();
        let (cols, rows) = (view.cols, view.rows);
        // Centred across; a vertical axis stands on the bottom of the box.
        let place = |axis: usize, n: u32| {
            if axis == 2 {
                0
            } else {
                (i64::from(size[axis]) - i64::from(n)).div_euclid(2)
            }
        };
        view.offset = [place(u, cols), place(v, rows)];

        reports.push(ViewReport {
            view: view.side.name(),
            grid: [cols, rows],
            covered: view.pixels.iter().filter(|&&v| v != 0).count(),
        });
    }
    let [sx, sy, sz] = size.map(|n| n as usize);
    let index = |p: [usize; 3]| (p[2] * sy + p[1]) * sx + p[0];
    let mut solid = vec![false; sx * sy * sz];
    for z in 0..sz {
        for y in 0..sy {
            for x in 0..sx {
                let p = [x as i64, y as i64, z as i64];
                solid[index([x, y, z])] = views.iter().all(|view| {
                    let [(u, _), (v, _), _] = view.side.axes();
                    view.at([p[u], p[v]])
                        .is_some_and(|cell| view.pixels[cell] != 0)
                });
            }
        }
    }
    let filled = |p: [i64; 3]| {
        (0..3).all(|a| (0..size[a] as i64).contains(&p[a]))
            && solid[index([p[0] as usize, p[1] as usize, p[2] as usize])]
    };
    // Distance in cells, along each view's depth axis, from the view's
    // visible surface: the first solid cell its ray meets.
    let surface: Vec<Vec<i64>> = views
        .iter()
        .map(|view| {
            let [(u, _), (v, _), (d, toward)] = view.side.axes();
            let (nu, nv, nd) = (size[u] as usize, size[v] as usize, size[d] as i64);
            let mut first = vec![i64::MIN; nu * nv];
            for a in 0..nu {
                for b in 0..nv {
                    for step in 0..nd {
                        let depth = if toward > 0 { nd - 1 - step } else { step };
                        let mut p = [0i64; 3];
                        p[u] = a as i64;
                        p[v] = b as i64;
                        p[d] = depth;
                        if filled(p) {
                            first[b * nu + a] = depth;
                            break;
                        }
                    }
                }
            }
            first
        })
        .collect();
    let mut cells = Vec::new();
    let mut bounds: Option<(Cell, Cell)> = None;
    for z in 0..sz {
        for y in 0..sy {
            for x in 0..sx {
                if !solid[index([x, y, z])] {
                    continue;
                }
                let p = [x as i64, y as i64, z as i64];
                let mut best = None;
                for (view, first) in views.iter().zip(&surface) {
                    let [(u, _), (v, _), (d, _)] = view.side.axes();
                    let Some(cell) = view.at([p[u], p[v]]) else {
                        continue;
                    };
                    let slot = view.pixels[cell];
                    let top = first[p[v] as usize * size[u] as usize + p[u] as usize];
                    let depth = (p[d] - top).abs();
                    if best.is_none_or(|(nearest, _)| depth < nearest) {
                        best = Some((depth, slot));
                    }
                }
                let slot = best.ok_or("occupied cell has no view")?.1;
                let cell = (
                    origin.0 + x as i32,
                    origin.1 + y as i32,
                    origin.2 + z as i32,
                );
                bounds = Some(match bounds {
                    None => (cell, cell),
                    Some((lo, hi)) => (
                        (lo.0.min(cell.0), lo.1.min(cell.1), lo.2.min(cell.2)),
                        (hi.0.max(cell.0), hi.1.max(cell.1), hi.2.max(cell.2)),
                    ),
                });
                cells.push((cell.0, cell.1, cell.2, slot));
            }
        }
    }
    // Match the order used by get_voxels, independent of traversal order.
    cells.sort_unstable();
    Ok(Carved {
        cells,
        size,
        bounds: bounds.map(|(min, max)| Bounds { min, max }),
        views: reports,
    })
}
