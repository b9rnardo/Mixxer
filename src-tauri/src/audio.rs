use anyhow::{ensure, Context, Result};
use soundtouch::SoundTouch;
use std::io::Cursor;
use symphonia::core::{audio::SampleBuffer, errors::Error, io::MediaSourceStream, probe::Hint};

struct Wave<'a> {
    format: &'a [u8],
    data: &'a [u8],
    frames: Option<usize>,
}

// Read chunks instead of assuming that sample data starts at byte 44.
fn wave(bytes: &[u8]) -> Option<Wave<'_>> {
    if !bytes.starts_with(b"RIFF") || bytes.get(8..12)? != b"WAVE" {
        return None;
    }
    let mut chunks = &bytes[12..];
    let mut format = None;
    let mut frames = None;
    while chunks.len() >= 8 {
        let len = u32::from_le_bytes(chunks[4..8].try_into().ok()?) as usize;
        let body = &chunks[8..];
        match &chunks[..4] {
            b"data" => {
                return Some(Wave {
                    format: format?,
                    data: &body[..len.min(body.len())],
                    frames,
                })
            }
            b"fmt " if len >= 16 => format = Some(body.get(..len)?),
            b"fact" if len >= 4 => {
                frames = Some(u32::from_le_bytes(body.get(..4)?.try_into().ok()?) as usize)
            }
            _ => (),
        }
        chunks = body.get(len.checked_add(len % 2)?..)?;
    }
    None
}

// Some skins use a container with no audio frames as a placeholder. Check
// the structure, not the volume or a file size threshold: silence is valid.
pub fn empty(bytes: &[u8]) -> bool {
    if bytes.is_empty() {
        return true;
    }
    if let Some(w) = wave(bytes) {
        let frame_size = u16::from_le_bytes([w.format[12], w.format[13]]) as usize;
        return w.data.is_empty() || (w.format[..2] == [1, 0] && w.data.len() < frame_size);
    }
    // Three Vorbis headers, sometimes followed by a single priming packet.
    // A positive granule position or a second audio packet means real audio.
    if bytes.starts_with(b"OggS") && bytes.get(28..35) == Some(b"\x01vorbis") {
        let mut pages = bytes;
        let mut packets = 0;
        while !pages.is_empty() {
            if pages.len() < 27 || !pages.starts_with(b"OggS") || pages[6..14] != [0; 8] {
                return false;
            }
            let end = 27 + usize::from(pages[26]);
            let Some(segments) = pages.get(27..end) else {
                return false;
            };
            packets += segments.iter().filter(|&&n| n < 255).count();
            if packets > 4 {
                return false;
            }
            let size = segments.iter().map(|&n| usize::from(n)).sum::<usize>();
            let Some(rest) = pages.get(end + size..) else {
                return false;
            };
            pages = rest;
        }
        return matches!(packets, 3 | 4);
    }
    false
}

pub fn wav(samples: &[f32], rate: u32, channels: u16) -> Result<Vec<u8>> {
    let mut cursor = Cursor::new(Vec::new());
    let mut writer = hound::WavWriter::new(
        &mut cursor,
        hound::WavSpec {
            sample_rate: rate,
            channels,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        },
    )?;
    for s in samples {
        writer.write_sample((s.clamp(-1., 1.) * 32767.).round() as i16)?
    }
    writer.finalize()?;
    Ok(cursor.into_inner())
}
pub fn render(bytes: &[u8], pitch: i32, speed: u32) -> Result<Vec<u8>> {
    render_clip(bytes, pitch, speed)?.context("Empty audio file.")
}

pub fn render_clip(bytes: &[u8], pitch: i32, speed: u32) -> Result<Option<Vec<u8>>> {
    ensure!(
        (-12..=12).contains(&pitch) && (50..=200).contains(&speed),
        "Invalid pitch or speed."
    );
    let Some(Clip {
        mut samples,
        rate,
        channels,
    }) = decode(bytes)?
    else {
        return Ok(None);
    };
    if pitch != 0 || speed != 100 {
        let mut fx = SoundTouch::new();
        fx.set_sample_rate(rate)
            .set_channels(channels as u32)
            .set_pitch_semitones(pitch)
            .set_tempo(speed as f64 / 100.);
        let mut output = Vec::new();
        let mut drain = |fx: &mut SoundTouch| {
            let mut buf = [0.; 8192];
            loop {
                let n = fx.receive_samples(&mut buf, 8192 / channels);
                if n == 0 {
                    break;
                }
                output.extend_from_slice(&buf[..n * channels]);
            }
        };
        for chunk in samples.chunks(8192) {
            fx.put_samples(chunk, chunk.len() / channels);
            drain(&mut fx)
        }
        // Drain after flushing as well: short percussive clips can fit entirely in the pipeline.
        fx.flush();
        drain(&mut fx);
        samples = output;
    }
    ensure!(!samples.is_empty(), "Could not render this clip.");
    wav(&samples, rate, channels as u16).map(Some)
}

struct Clip {
    samples: Vec<f32>,
    rate: u32,
    channels: usize,
}

fn decode(bytes: &[u8]) -> Result<Option<Clip>> {
    if empty(bytes) {
        return Ok(None);
    }
    if let Some(w) = wave(bytes).filter(|w| w.format[..2] == [0x31, 0]) {
        return decode_gsm(w).map(Some);
    }
    let stream = MediaSourceStream::new(Box::new(Cursor::new(bytes.to_vec())), Default::default());
    let mut format = symphonia::default::get_probe()
        .format(
            &Hint::new(),
            stream,
            &Default::default(),
            &Default::default(),
        )?
        .format;
    let track = format.default_track().context("No audio track found.")?;
    let id = track.id;
    let mut decoder =
        symphonia::default::get_codecs().make(&track.codec_params, &Default::default())?;
    let mut samples = Vec::new();
    let mut spec = None;
    loop {
        let packet = match format.next_packet() {
            Ok(p) => p,
            Err(Error::IoError(e)) if e.kind() == std::io::ErrorKind::UnexpectedEof => break,
            Err(e) => return Err(e.into()),
        };
        if packet.track_id() != id {
            continue;
        }
        let audio = decoder.decode(&packet)?;
        let s = *audio.spec();
        ensure!(
            spec.is_none_or(|previous| previous == s),
            "Audio format changed."
        );
        spec = Some(s);
        ensure!(
            (1..=2).contains(&s.channels.count()) && (8000..=192000).contains(&s.rate),
            "Choose mono or stereo audio at 8–192 kHz."
        );
        let mut buffer = SampleBuffer::<f32>::new(audio.capacity() as u64, s);
        buffer.copy_interleaved_ref(audio);
        samples.extend_from_slice(buffer.samples());
        ensure!(samples.len() <= 24_000_000, "Clip too long to edit.");
    }
    if samples.is_empty() {
        return Ok(None);
    }
    let spec = spec.context("Missing audio format.")?;
    Ok(Some(Clip {
        samples,
        rate: spec.rate,
        channels: spec.channels.count(),
    }))
}

// Microsoft GSM packs two 160-sample frames into each 65-byte WAV block.
// Skin sounds often use a different playback rate from telephony GSM.
fn decode_gsm(w: Wave<'_>) -> Result<Clip> {
    use soundkit::audio_packet::Decoder;
    use soundkit_gsm::{GsmDecoder, GSM_FRAME_SAMPLES, GSM_MS_FRAME_BYTES};
    let rate = u32::from_le_bytes(w.format[4..8].try_into()?);
    let block = u16::from_le_bytes(w.format[12..14].try_into()?) as usize;
    ensure!(
        w.format[2..4] == [1, 0]
            && (8000..=192000).contains(&rate)
            && block == GSM_MS_FRAME_BYTES
            && w.data.len().is_multiple_of(block),
        "Invalid GSM WAV file."
    );
    let count = w.data.len() / block * (2 * GSM_FRAME_SAMPLES);
    ensure!(count <= 24_000_000, "Clip too long to edit.");
    let mut pcm = vec![0i16; count];
    let written = GsmDecoder::new_microsoft()
        .decode_i16(w.data, &mut pcm, false)
        .map_err(anyhow::Error::msg)?;
    let frames = w.frames.filter(|n| *n > 0).unwrap_or(written).min(written);
    let samples = pcm[..frames].iter().map(|&v| v as f32 / 32768.).collect();
    Ok(Clip {
        samples,
        rate,
        channels: 1,
    })
}
