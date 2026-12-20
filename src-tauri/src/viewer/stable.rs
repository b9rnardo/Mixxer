// Read only the local stable key counter resources. Never load a DLL as code,
// invoke a .NET deserializer, or attach these preview sprites to Skin.files.
use super::{Scene, Sprite};
use crate::{defaults, pixels, skin::Skin, uri};
use memchr::memmem;
use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    io::Read,
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
    time::SystemTime,
};
type Sprites = BTreeMap<String, Sprite>;

fn number(data: &[u8], at: usize) -> Option<usize> {
    Some(u32::from_le_bytes(data.get(at..at + 4)?.try_into().ok()?) as usize)
}

fn sized_string<'a>(data: &'a [u8], cursor: &mut usize) -> Option<&'a [u8]> {
    let mut len = 0usize;
    for shift in [0, 7, 14, 21] {
        let b = *data.get(*cursor)?;
        *cursor += 1;
        len |= usize::from(b & 127) << shift;
        if b < 128 {
            let s = data.get(*cursor..*cursor + len)?;
            *cursor += len;
            return Some(s);
        }
    }
    None
}

// .resources v2 stores UTF-16 names and offsets separately from payloads.
// Limit each payload to the next entry, including for serialized bitmaps.
fn resource_table<'a>(data: &'a [u8], out: &mut BTreeMap<String, &'a [u8]>) -> Option<()> {
    let mut pos = 12 + number(data, 8)?;
    let count = number(data, pos + 4)?;
    let types = number(data, pos + 8)?;
    if number(data, pos)? != 2 || count > 32768 || types > 1024 {
        return None;
    }
    pos += 12;
    for _ in 0..types {
        sized_string(data, &mut pos)?;
    }
    pos = pos.next_multiple_of(8) + count * 4;
    let names = pos + count * 4 + 4;
    let values = number(data, names - 4)?;
    let name_table = data.get(names..values)?;
    let mut entries = Vec::with_capacity(count);
    for i in 0..count {
        let mut p = number(data, pos + i * 4)?;
        let name = sized_string(name_table, &mut p)?;
        let offset = values + number(name_table, p)?;
        if offset >= data.len() {
            return None;
        }
        entries.push((offset, name));
    }
    entries.sort_unstable_by_key(|e| e.0);
    let mut end = data.len();
    for (offset, raw) in entries.into_iter().rev() {
        let value = &data[offset..end];
        end = offset;
        if raw.len() > 48
            || raw.len() % 2 != 0
            || !raw
                .as_chunks::<2>()
                .0
                .iter()
                .all(|p| p[1] == 0 && p[0].is_ascii())
        {
            continue;
        }
        let name: String = raw
            .iter()
            .step_by(2)
            .map(|b| b.to_ascii_lowercase() as char)
            .collect();
        if name == "aller" || name.starts_with("scoreentry-") {
            out.insert(name, value);
        }
    }
    Some(())
}

fn resources(data: &[u8]) -> Sprites {
    let mut raw = BTreeMap::new();
    let mut sprites = Sprites::new();
    for start in memmem::find_iter(data, b"\xce\xca\xef\xbe").take(16) {
        if let Some(table) = start
            .checked_sub(4)
            .and_then(|p| number(data, p))
            .and_then(|size| data.get(start..start + size))
        {
            resource_table(table, &mut raw);
        }
    }
    // ByteArray and Stream values consist of a type code, length, and bytes.
    if let Some(bytes) = raw
        .get("aller")
        .filter(|v| matches!(v.first(), Some(32 | 33)))
    {
        if let Some(face) = number(bytes, 1)
            .filter(|n| *n <= 4 * 1024 * 1024)
            .and_then(|len| bytes.get(5..5 + len))
            .and_then(|font| ttf_parser::Face::parse(font, 0).ok())
        {
            for label in ["K1", "K2", "M1", "M2"] {
                if let Some(png) = defaults::key_text(&face, label)
                    .and_then(|img| pixels::encode(&img, false).ok())
                {
                    sprites.insert(
                        format!("key-{label}"),
                        Sprite {
                            url: uri(&png),
                            width: 40.,
                            height: 24.,
                        },
                    );
                }
            }
        }
    }
    for digit in 0..10 {
        let key = format!("scoreentry-{digit}");
        for (suffix, scale) in [("@2x", 2.), ("", 1.)] {
            let Some(value) = raw
                .get(&format!("{key}{suffix}"))
                .filter(|v| v.len() <= 256 * 1024)
            else {
                continue;
            };
            let Some(start) = memmem::find(value, b"\x89PNG\r\n\x1a\n") else {
                continue;
            };
            let png = &value[start..];
            if let (Some(1..=256), Some(1..=256)) = (number_be(png, 16), number_be(png, 20)) {
                if let Ok(img) = pixels::read(png) {
                    if let Ok(bytes) = pixels::encode(&img, false) {
                        sprites.insert(
                            key.clone(),
                            Sprite {
                                url: uri(&bytes),
                                width: img.width() as f32 / scale,
                                height: img.height() as f32 / scale,
                            },
                        );
                        break;
                    }
                }
            }
        }
    }
    sprites
}

fn number_be(data: &[u8], offset: usize) -> Option<u32> {
    Some(u32::from_be_bytes(
        data.get(offset..offset + 4)?.try_into().ok()?,
    ))
}

fn local_sprites(path: &Path) -> Option<Sprites> {
    static CACHE: OnceLock<Mutex<Option<(PathBuf, SystemTime, Sprites)>>> = OnceLock::new();
    const LIMIT: u64 = 96 * 1024 * 1024;
    let info = path.symlink_metadata().ok()?;
    if !info.is_file() || info.len() > LIMIT {
        return None;
    }
    let modified = info.modified().ok()?;
    let mut cache = CACHE.get_or_init(Default::default).lock().ok()?;
    if let Some((source, stamp, sprites)) = cache.as_ref() {
        if source == path && *stamp == modified {
            return Some(sprites.clone());
        }
    }
    let mut data = Vec::new();
    fs::File::open(path)
        .ok()?
        .take(LIMIT)
        .read_to_end(&mut data)
        .ok()?;
    let sprites = resources(&data);
    *cache = Some((path.to_owned(), modified, sprites.clone()));
    Some(sprites)
}

pub fn key_overlay<'a>(scene: &mut Scene, skins: impl Iterator<Item = &'a Skin>) {
    if !["inputoverlay-key", "inputoverlay-background"]
        .iter()
        .all(|k| {
            scene
                .sprites
                .get(*k)
                .is_some_and(|s| s.width > 1. && s.height > 1.)
        })
    {
        return;
    }
    let roots = skins
        .filter_map(|s| s.folder.as_deref()?.parent())
        .filter(|p| {
            p.file_name()
                .is_some_and(|n| n.eq_ignore_ascii_case("skins"))
        })
        .filter_map(Path::parent)
        .map(Path::to_owned);
    #[cfg(windows)]
    let roots =
        roots.chain(std::env::var_os("LOCALAPPDATA").map(|dir| PathBuf::from(dir).join("osu!")));
    let mut seen = BTreeSet::new();
    for root in roots {
        if !seen.insert(root.clone()) {
            continue;
        }
        if let Some(sprites) = local_sprites(&root.join("osu!ui.dll")).filter(|s| !s.is_empty()) {
            for (key, sprite) in sprites {
                scene.sprites.entry(key).or_insert(sprite);
            }
            break;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::skin::Files;
    use anyhow::Result;
    use image::RgbaImage;

    // One .resources v2 byte-array entry with the CLI length prefix.
    fn fixture(key: &str, payload: &[u8]) -> Vec<u8> {
        let mut data = vec![0u8; 36];
        data[0..4].copy_from_slice(b"\xce\xca\xef\xbe");
        data[4] = 1;
        data[12] = 2;
        data[16] = 1;
        // No custom types: the name table begins at byte 36.
        let name: Vec<_> = key.encode_utf16().flat_map(u16::to_le_bytes).collect();
        data[32] = (36 + 1 + name.len() + 4) as u8;
        data.push(name.len() as u8);
        data.extend(name);
        data.extend(0u32.to_le_bytes());
        data.push(32);
        data.extend((payload.len() as u32).to_le_bytes());
        data.extend(payload);
        let mut dll = b"MZ".to_vec();
        dll.extend((data.len() as u32).to_le_bytes());
        dll.extend(data);
        dll
    }

    #[test]
    fn local_digits_are_preview_only_and_never_replace_skin_files() -> Result<()> {
        let temp = tempfile::tempdir()?;
        let folder = temp.path().join("Skins").join("base");
        fs::create_dir_all(&folder)?;
        let path = temp.path().join("osu!ui.dll");
        let payload = fixture(
            "scoreentry-8@2x",
            &pixels::encode(&RgbaImage::new(22, 28), false)?,
        );
        fs::write(&path, &payload)?;
        for i in 0..payload.len() {
            assert!(resources(&payload[..i]).is_empty());
        }
        let mut files = Files::new();
        let custom = pixels::encode(&RgbaImage::new(41, 44), false)?;
        for id in [
            "inputoverlay-background.png",
            "inputoverlay-key.png",
            "scoreentry-7.png",
        ] {
            files.insert(id.into(), custom.clone().into());
        }
        let mut skin = Skin::new(files, "test")?;
        skin.folder = Some(folder);
        let mut scene = super::super::scene(&skin.files, "default")?;
        key_overlay(&mut scene, std::iter::once(&skin));
        assert_eq!(scene.sprites["scoreentry-8"].width, 11.);
        assert_eq!(scene.sprites["scoreentry-8"].height, 14.);
        assert!(!skin.files.contains_key("scoreentry-8@2x.png"));
        assert_eq!(fs::read(&path)?, payload);
        skin.files
            .insert("scoreentry-8.png".into(), custom.clone().into());
        let mut scene = super::super::scene(&skin.files, "default")?;
        key_overlay(&mut scene, std::iter::once(&skin));
        assert_eq!(scene.sprites["scoreentry-8"].url, uri(&custom));
        Ok(())
    }

    #[test]
    fn preview_renders_four_labels_from_a_local_font() -> Result<()> {
        let mut db = fontdb::Database::new();
        db.load_system_fonts();
        let id = db
            .faces()
            .find(|face| {
                matches!(
                    face.post_script_name.as_str(),
                    "ArialMT" | "DejaVuSans" | "LiberationSans"
                )
            })
            .expect("a local test font")
            .id;
        let sprites = db
            .with_face_data(id, |data, _| resources(&fixture("Aller", data)))
            .unwrap();
        assert_eq!(sprites.len(), 4);
        assert_ne!(sprites["key-K1"].url, sprites["key-M1"].url);
        assert_ne!(sprites["key-K2"].url, sprites["key-M2"].url);
        assert!(resources(&fixture("Aller", b"broken")).is_empty());
        Ok(())
    }
}
