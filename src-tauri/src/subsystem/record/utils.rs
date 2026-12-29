/// Map a canonical resolution label to concrete pixel dimensions.
pub fn resolution_label_to_size(label: &str) -> Option<(u32, u32)> {
    match label {
        "720p" => Some((1280, 720)),
        "1080p" => Some((1920, 1080)),
        "1440p" => Some((2560, 1440)),
        "2160p" => Some((3840, 2160)),
        _ => None,
    }
}
/// Encode a raw RGBA frame into the requested format.
pub fn encode_raw_frame(raw: &[u8], width: u32, height: u32, format: &str) -> Result<Vec<u8>, String> {
    let image = image::RgbaImage::from_raw(width, height, raw.to_vec()).ok_or_else(|| "raw frame has invalid dimensions".to_string())?;
    match format {
        "png" => crate::subsystem::encode_png_bytes(&image),
        _ => crate::subsystem::encode_jpeg_bytes(&image, crate::subsystem::record::types::PREVIEW_JPEG_QUALITY),
    }
}
/// Map an internal format tag to a file extension.
pub fn extension_for_format(format: &str) -> String {
    match format {
        "png" => "png".to_string(),
        "jpeg" | "jpg" => "jpg".to_string(),
        other => other.to_string(),
    }
}
pub fn encode_png_bytes(image: &image::RgbaImage) -> Result<Vec<u8>, String> {
    let mut png_bytes: Vec<u8> = Vec::new();
    {
        let mut cursor = std::io::Cursor::new(&mut png_bytes);
        let encoder = image::codecs::png::PngEncoder::new(&mut cursor);
        image::ImageEncoder::write_image(encoder, image.as_raw(), image.width(), image.height(), image::ExtendedColorType::Rgba8).map_err(|e| format!("failed to encode PNG: {}", e))?;
    }
    Ok(png_bytes)
}
pub fn encode_jpeg_bytes(image: &image::RgbaImage, quality: u8) -> Result<Vec<u8>, String> {
    let width = image.width();
    let height = image.height();
    let rgb = image::DynamicImage::ImageRgba8(image.clone()).into_rgb8();
    let mut buf: Vec<u8> = Vec::with_capacity((width as usize * height as usize) / 4);
    {
        let mut cursor = std::io::Cursor::new(&mut buf);
        let encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut cursor, quality);
        image::ImageEncoder::write_image(encoder, rgb.as_raw(), width, height, image::ExtendedColorType::Rgb8).map_err(|e| format!("failed to encode JPEG: {}", e))?;
    }
    Ok(buf)
}
pub fn encode_captured_frame(image: image::RgbaImage, format: &str) -> Result<(Vec<u8>, u32, u32, String), String> {
    let width = image.width();
    let height = image.height();
    match format {
        "png" => {
            let bytes = encode_png_bytes(&image)?;
            Ok((bytes, width, height, "png".into()))
        }
        _ => {
            let bytes = encode_jpeg_bytes(&image, crate::subsystem::record::types::PREVIEW_JPEG_QUALITY)?;
            Ok((bytes, width, height, "jpeg".into()))
        }
    }
}
