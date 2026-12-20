use crate::{pixels, skin::Files};
use anyhow::{Context, Result};
use image::{
    imageops::{resize, FilterType},
    RgbaImage,
};
use serde::{Deserialize, Serialize};

#[derive(Deserialize, Clone, Default, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Sd {
    #[default]
    Off,
    Missing,
    Replace,
}
#[derive(Deserialize, Clone, Copy, Default)]
pub enum HitCut {
    #[default]
    #[serde(rename = "off")]
    Off,
    #[serde(rename = "8")]
    After8,
    #[serde(rename = "12")]
    After12,
}
#[derive(Deserialize, Clone, Default)]
pub struct Options {
    pub sd: Sd,
    #[serde(default, rename = "hitCut")]
    pub hit_cut: HitCut,
    pub optimize: bool,
}
#[derive(Serialize, Default)]
pub struct Report {
    pub generated: usize,
    pub trimmed: usize,
    reduced: usize,
    pub saved: usize,
    pub skipped: usize,
    total: usize,
}

fn cut_hits(files: &mut Files, cut: HitCut) -> Result<usize> {
    let last = match cut {
        HitCut::Off => return Ok(0),
        HitCut::After8 => 8,
        HitCut::After12 => 12,
    };
    let blank = std::sync::Arc::new(pixels::encode(&RgbaImage::new(1, 1), false)?);
    let mut trimmed = 0;
    for name in ["hit50", "hit100", "hit100k"] {
        let mut found = false;
        let prefix = format!("{name}-");
        for suffix in [".png", "@2x.png"] {
            let Some(source) = files
                .get(&format!("{prefix}0{suffix}"))
                .or_else(|| files.get(&format!("{name}{suffix}")))
                .cloned()
            else {
                continue;
            };
            found = true;
            // Clear the old sequence so it cannot resume after the blank frame.
            files.retain(|path, _| {
                !path
                    .strip_prefix(&prefix)
                    .and_then(|part| part.strip_suffix(suffix))
                    .is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
            });
            for frame in 0..=last {
                files.insert(format!("{prefix}{frame}{suffix}"), source.clone());
            }
            files.insert(format!("{prefix}{}{suffix}", last + 1), blank.clone());
        }
        trimmed += usize::from(found);
    }
    Ok(trimmed)
}

fn half(mut image: RgbaImage) -> RgbaImage {
    // Filter premultiplied pixels to avoid picking up RGB from transparent edges.
    for p in image.pixels_mut() {
        let alpha = p[3] as u16;
        for c in &mut p.0[..3] {
            *c = ((*c as u16 * alpha + 127) / 255) as u8;
        }
    }
    let (w, h) = image.dimensions();
    let mut sd = resize(
        &image,
        (w / 2).max(1),
        (h / 2).max(1),
        FilterType::CatmullRom,
    );
    for p in sd.pixels_mut() {
        let alpha = p[3] as u16;
        for c in &mut p.0[..3] {
            *c = (*c as u16 * 255 + alpha / 2)
                .checked_div(alpha)
                .unwrap_or(0)
                .min(255) as u8;
        }
    }
    sd
}
impl Options {
    pub fn apply(&self, files: &mut Files, excluded: &[String]) -> Result<Report> {
        let mut report = Report {
            trimmed: cut_hits(files, self.hit_cut)?,
            ..Default::default()
        };
        if self.sd != Sd::Off {
            let hd = files
                .iter()
                .filter_map(|(path, bytes)| {
                    let stem = path.strip_suffix("@2x.png")?;
                    let sd = format!("{stem}.png");
                    if (self.sd == Sd::Missing && files.contains_key(&sd)) || excluded.contains(&sd)
                    {
                        return None;
                    }
                    Some((sd, bytes.clone()))
                })
                .collect::<Vec<_>>();
            for (sd, bytes) in hd {
                let img = pixels::read(&bytes).with_context(|| format!("Cannot generate {sd}."))?;
                files.insert(sd, pixels::encode(&half(img), false)?.into());
                report.generated += 1;
            }
        }
        if self.optimize {
            let mut opts = oxipng::Options::from_preset(1);
            opts.optimize_alpha = false;
            for (path, bytes) in files.iter_mut() {
                if !path.ends_with(".png") {
                    continue;
                }
                // Keep unsupported or corrupt PNGs byte-for-byte.
                if pixels::read(bytes).is_err() {
                    report.skipped += 1;
                    continue;
                }
                match oxipng::optimize_from_memory(bytes, &opts) {
                    Ok(smaller) if smaller.len() < bytes.len() => {
                        report.saved += bytes.len() - smaller.len();
                        report.reduced += 1;
                        *bytes = smaller.into();
                    }
                    Err(_) => report.skipped += 1,
                    _ => (),
                }
            }
        }
        report.total = files.values().map(|b| b.len()).sum();
        Ok(report)
    }
}
