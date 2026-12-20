// Hue is expressed in sixths of the colour wheel. Rotating it leaves the
// smallest and largest RGB channels (and therefore HSL S and L) unchanged.
use image::RgbaImage;

fn extrema([r, g, b]: [u8; 3]) -> (u8, u8) {
    (r.min(g).min(b), r.max(g).max(b))
}

fn hue([r, g, b]: [u8; 3], low: u8, high: u8) -> f32 {
    let span = (high - low) as f32;
    let (r, g, b) = (r as f32, g as f32, b as f32);
    if high as f32 == r {
        ((g - b) / span).rem_euclid(6.)
    } else if high as f32 == g {
        2. + (b - r) / span
    } else {
        4. + (r - g) / span
    }
}

pub fn dominant(img: &RgbaImage) -> Option<[u8; 3]> {
    // Weight by opacity and chroma so an outline or faint glow doesn't
    // overwhelm the main colour. Group nearby hues across the red seam.
    let mut weights = [0u64; 360];
    let mut samples = [(0u64, [0u8; 3]); 360];
    for pixel in img.pixels() {
        let [r, g, b, a] = pixel.0;
        if a == 0 {
            continue;
        }
        let rgb = [r, g, b];
        let (low, high) = extrema(rgb);
        if low == high {
            continue;
        }
        let weight = u64::from(a) * u64::from(high - low);
        let bin = (hue(rgb, low, high) * 60.).round() as usize % 360;
        weights[bin] += weight;
        if weight > samples[bin].0 {
            samples[bin] = (weight, rgb);
        }
    }
    let bin = (0..360).filter(|&i| weights[i] > 0).max_by_key(|&i| {
        let mut score = weights[i] * 16;
        for d in 1..16 {
            score += (weights[(i + d) % 360] + weights[(i + 360 - d) % 360]) * (16 - d) as u64;
        }
        (score, weights[i], std::cmp::Reverse(i))
    })?;
    Some(samples[bin].1)
}

fn angle(rgb: [u8; 3]) -> Option<f32> {
    let (low, high) = extrema(rgb);
    (low != high).then(|| hue(rgb, low, high))
}

#[derive(Default)]
pub struct Adjustment {
    rotation: f32,
    saturation: f32,
    light: f32,
}

impl Adjustment {
    pub fn new(
        source: Option<[u8; 3]>,
        target: Option<[u8; 3]>,
        saturation: i32,
        light: i32,
    ) -> Self {
        let rotation = source
            .and_then(angle)
            .zip(target.and_then(angle))
            .map_or(0., |(from, to)| to - from);
        Self {
            rotation,
            saturation: saturation.clamp(-100, 100) as f32 / 100.,
            light: light.clamp(-100, 100) as f32 / 100.,
        }
    }

    pub fn active(&self) -> bool {
        self.rotation != 0. || self.saturation != 0. || self.light != 0.
    }

    pub fn apply(&self, img: &mut RgbaImage) {
        for pixel in img.pixels_mut() {
            let [r, g, b, a] = pixel.0;
            if a == 0 {
                continue;
            }
            let rgb = [r, g, b];
            let (low, high) = extrema(rgb);
            if low == high && self.light == 0. {
                continue;
            }
            let mut channels = [low as f32; 3];
            if high != low {
                let h = (hue(rgb, low, high) + self.rotation).rem_euclid(6.);
                let mut span = (high - low) as f32;
                let sum = low as f32 + high as f32;
                // The maximum chroma at this lightness is limited by the
                // nearest endpoint of the black-to-white axis.
                span = if self.saturation > 0. {
                    span + (sum.min(510. - sum) - span) * self.saturation
                } else {
                    span * (1. + self.saturation)
                };
                let floor = (sum - span) * 0.5;
                let x = span * (1. - (h % 2. - 1.).abs());
                channels = match h as u8 {
                    0 | 6 => [span, x, 0.],
                    1 => [x, span, 0.],
                    2 => [0., span, x],
                    3 => [0., x, span],
                    4 => [x, 0., span],
                    _ => [span, 0., x],
                }
                .map(|c| c + floor);
            }
            let rgb = channels
                .map(|c| (c * (1. - self.light.abs()) + 255. * self.light.max(0.)).round() as u8);
            pixel.0[..3].copy_from_slice(&rgb);
        }
    }
}
