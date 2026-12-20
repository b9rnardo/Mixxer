// Parse only timing and geometry. Never follow external filenames inside a beatmap.
use anyhow::{ensure, Context, Result};
use rosu_map::{
    section::{
        general::GameMode,
        hit_objects::{
            hit_samples::{HitSampleInfo, HitSampleInfoName},
            CurveBuffers, HitObjectKind,
        },
    },
    Beatmap,
};
use serde::Serialize;

#[derive(Serialize)]
pub struct Chart {
    pub kiai: Option<f64>,
    pub cs: f32,
    pub ar: f32,
    pub leniency: f32,
    pub notes: Vec<Note>,
}
#[derive(Serialize)]
pub struct Note {
    pub start: f64,
    pub end: f64,
    pub x: f32,
    pub y: f32,
    pub number: u32,
    pub color: i32,
    pub spin: bool,
    pub spans: i32,
    pub step: f64,
    pub path: Vec<[f32; 2]>,
    pub sounds: Vec<Vec<String>>,
}
fn sounds(samples: &[HitSampleInfo]) -> Vec<String> {
    samples
        .iter()
        .filter_map(|s| match s.name {
            HitSampleInfoName::Default(name) => Some(format!("{}-{name}", s.bank)),
            _ => None,
        })
        .collect()
}
pub(crate) const ARCHIVE: &[u8] = include_bytes!("../maps/preview.zip");

pub fn read(id: u32) -> Result<Chart> {
    use std::io::{Cursor, Read};
    let mut archive = zip::ZipArchive::new(Cursor::new(ARCHIVE))?;
    let mut entry = archive
        .by_name(&format!("{id}.osu"))
        .context("Unknown preview beatmap.")?;
    let mut bytes = Vec::with_capacity(entry.size() as usize);
    entry.read_to_end(&mut bytes)?;
    parse(&bytes)
}

pub fn parse(bytes: &[u8]) -> Result<Chart> {
    let mut map = Beatmap::from_bytes(bytes).context("Cannot decode this beatmap.")?;
    ensure!(
        map.mode == GameMode::Osu && !map.hit_objects.is_empty(),
        "Invalid preview beatmap."
    );
    ensure!(map.hit_objects.len() <= 30000, "Too many hit objects.");
    let mut notes = Vec::with_capacity(map.hit_objects.len());
    let mut color = -1;
    let mut number = 0;
    let mut buffers = CurveBuffers::default();
    let mut points = 0;
    for obj in &mut map.hit_objects {
        let start = obj.start_time;
        let end = obj.end_time_with_bufs(&mut buffers);
        ensure!(
            start.is_finite() && end.is_finite() && end >= start && end - start < 600000.,
            "Invalid beatmap timing."
        );
        let mut path = Vec::new();
        let mut spans = 1;
        let mut step = 1.;
        let mut samples = Vec::new();
        let spin = matches!(obj.kind, HitObjectKind::Spinner(_));
        let (pos, skip) = match &mut obj.kind {
            HitObjectKind::Circle(c) => (c.pos, c.combo_offset),
            HitObjectKind::Spinner(s) => (s.pos, 0),
            HitObjectKind::Slider(s) => {
                spans = s.span_count();
                ensure!((1..=256).contains(&spans), "Too many slider repeats.");
                let curve = s.path.curve_with_bufs(&mut buffers);
                let length = curve.dist();
                ensure!(
                    length.is_finite() && length <= 100000.,
                    "Slider is too long."
                );
                let divisions = ((length / 3.).ceil() as usize).clamp(1, 2048);
                points += divisions;
                ensure!(points <= 650_000, "Beatmap has too many slider points.");
                for i in 0..=divisions {
                    let p = curve.position_at(i as f64 / divisions as f64);
                    path.push([s.pos.x + p.x, s.pos.y + p.y]);
                }
                let beat = map
                    .control_points
                    .timing_point_at(start)
                    .map_or(500., |p| p.beat_len);
                if end > start && map.slider_tick_rate > 0. {
                    step = (beat * spans as f64 / ((end - start) * map.slider_tick_rate))
                        .clamp(0.01, 1.);
                }
                samples = s.node_samples.iter().map(|edge| sounds(edge)).collect();
                (s.pos, s.combo_offset)
            }
            HitObjectKind::Hold(_) => continue,
        };
        if obj.new_combo() || notes.is_empty() {
            color += 1 + skip;
            number = 0;
        }
        number += 1;
        if samples.is_empty() {
            samples.push(sounds(&obj.samples))
        }
        notes.push(Note {
            start,
            end,
            x: pos.x,
            y: pos.y,
            number,
            color,
            spin,
            spans,
            step,
            path,
            sounds: samples,
        });
    }
    ensure!(!notes.is_empty(), "No playable objects.");
    // rosu-map resolves the effects bit on both red and inherited timing
    // points. Ignore kiai intervals that are entirely outside gameplay.
    let effects = &map.control_points.effect_points;
    let mut index = 0;
    let mut kiai = None;
    for (i, point) in effects.iter().enumerate() {
        if !point.kiai || !point.time.is_finite() {
            continue;
        }
        let start = point.time.max(notes[0].start);
        let end = effects.get(i + 1).map_or(f64::INFINITY, |p| p.time);
        while index < notes.len() && notes[index].end < start {
            index += 1;
        }
        if start < end && notes.get(index).is_some_and(|note| note.start < end) {
            kiai = Some(start);
            break;
        }
    }
    Ok(Chart {
        kiai,
        cs: map.circle_size.clamp(0., 10.),
        ar: map.approach_rate.clamp(0., 10.),
        leniency: map.stack_leniency.clamp(0., 1.),
        notes,
    })
}
