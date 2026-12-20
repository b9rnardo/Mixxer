use anyhow::{ensure, Result};
use image::{ImageFormat, ImageReader, RgbaImage};
use std::io::Cursor;
pub fn read(data: &[u8]) -> Result<RgbaImage> {
    let mut reader = ImageReader::new(Cursor::new(data)).with_guessed_format()?;
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(8192);
    limits.max_image_height = Some(8192);
    limits.max_alloc = Some(192 * 1024 * 1024);
    reader.limits(limits);
    Ok(reader.decode()?.into_rgba8())
}
pub fn encode(img: &RgbaImage, jpeg: bool) -> Result<Vec<u8>> {
    let mut data = Cursor::new(Vec::new());
    if jpeg {
        image::DynamicImage::ImageRgba8(img.clone())
            .into_rgb8()
            .write_to(&mut data, ImageFormat::Jpeg)?
    } else {
        img.write_to(&mut data, ImageFormat::Png)?
    }
    Ok(data.into_inner())
}
pub fn rgb(color: &str) -> Result<[u8; 3]> {
    ensure!(
        color.len() == 7 && color.starts_with('#') && color.is_ascii(),
        "Invalid color."
    );
    let n = u32::from_str_radix(&color[1..], 16)?;
    Ok([(n >> 16) as u8, (n >> 8) as u8, n as u8])
}
// Gameplay applies the combo colour multiplicatively to the base circle only.
pub fn combo_color(img: &mut RgbaImage, color: [u8; 3]) {
    for p in img.pixels_mut() {
        for i in 0..3 {
            p[i] = ((p[i] as u16 * color[i] as u16 + 127) / 255) as u8;
        }
    }
}
