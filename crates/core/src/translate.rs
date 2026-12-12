use std::time::Duration;

use crate::{Error, Result};

pub const TRANSLATE_URL: &str = "https://translate.googleapis.com/translate_a/single";

const TIMEOUT: Duration = Duration::from_secs(15);
const MAX_CHUNK_BYTES: usize = 3200;
const RAW_TAGS: [&str; 3] = ["img", "code", "youtube"];
const INLINE_TAGS: [&str; 8] = ["b", "i", "u", "s", "size", "url", "color", "font"];

pub fn translate_bbcode(text: &str, target_lang: &str) -> Result<String> {
    static AGENT: std::sync::OnceLock<ureq::Agent> = std::sync::OnceLock::new();
    let target = normalize_lang(target_lang);
    let agent = AGENT.get_or_init(|| {
        ureq::Agent::config_builder()
            .http_status_as_error(false)
            .timeout_global(Some(TIMEOUT))
            .user_agent(concat!("Tessera/", env!("CARGO_PKG_VERSION")))
            .build()
            .new_agent()
    });
    translate_bbcode_with(text, &target, |chunk| translate_chunk(agent, TRANSLATE_URL, &target, chunk))
}

pub fn translate_bbcode_with<F>(text: &str, target_lang: &str, mut translate_chunk: F) -> Result<String>
where
    F: FnMut(&str) -> Result<String>,
{
    if text.trim().is_empty() {
        return Ok(text.to_owned());
    }
    let target = normalize_lang(target_lang);
    let (masked, plain, tokens) = mask_bbcode(text);
    if !needs_translation(&plain, &target) {
        return Ok(text.to_owned());
    }
    let chunks = split_chunks(&masked, MAX_CHUNK_BYTES);
    let mut translated = Vec::with_capacity(chunks.len());
    for chunk in chunks {
        if has_translatable_letters(&chunk) {
            translated.push(translate_chunk(&chunk)?);
        } else {
            translated.push(chunk);
        }
    }
    Ok(restore_bbcode(&translated.join("\n"), &tokens))
}

fn normalize_lang(lang: &str) -> String {
    let base = lang.trim().split(['-', '_']).next().unwrap_or("ru").to_ascii_lowercase();
    if base.is_empty() || !base.bytes().all(|b| b.is_ascii_alphabetic()) {
        "ru".into()
    } else {
        base
    }
}

fn needs_translation(plain: &str, target: &str) -> bool {
    let mut total = 0usize;
    let mut cyrillic = 0usize;
    for ch in plain.chars() {
        if ch.is_alphabetic() {
            total += 1;
            if ('\u{0400}'..='\u{04FF}').contains(&ch) {
                cyrillic += 1;
            }
        }
    }
    if total == 0 {
        return false;
    }
    if target == "ru" && cyrillic * 100 >= total * 55 {
        return false;
    }
    true
}

fn has_translatable_letters(masked_chunk: &str) -> bool {
    let mut i = 0;
    let bytes = masked_chunk.as_bytes();
    while i < bytes.len() {
        if bytes[i] == b'<' {
            if let Some(end) = masked_chunk[i..].find('>') {
                i += end + 1;
                continue;
            }
        }
        let ch = masked_chunk[i..].chars().next().unwrap();
        if ch.is_alphabetic() {
            return true;
        }
        i += ch.len_utf8();
    }
    false
}

fn mask_bbcode(src: &str) -> (String, String, Vec<String>) {
    let mut masked = String::with_capacity(src.len());
    let mut plain = String::with_capacity(src.len());
    let mut tokens = Vec::new();
    let mut i = 0;

    let push_token = |tokens: &mut Vec<String>, masked: &mut String, raw: &str, inline: bool| {
        let id = tokens.len();
        tokens.push(raw.to_owned());
        if inline {
            masked.push_str(&format!("<b id=\"{id}\"></b>"));
        } else {
            masked.push_str(&format!("<hr id=\"{id}\">"));
        }
    };

    while i < src.len() {
        let rest = &src[i..];
        if rest.starts_with('[') {
            if let Some((tag_len, name, closing)) = parse_bbcode_tag(rest) {
                if !closing && RAW_TAGS.contains(&name.as_str()) {
                    let close = format!("[/{name}]");
                    let block_len = find_ascii_case_insensitive(&rest[tag_len..], &close)
                        .map_or(rest.len(), |pos| tag_len + pos + close.len());
                    push_token(&mut tokens, &mut masked, &rest[..block_len], false);
                    i += block_len;
                    continue;
                }
                let inline = INLINE_TAGS.contains(&name.as_str());
                push_token(&mut tokens, &mut masked, &rest[..tag_len], inline);
                i += tag_len;
                continue;
            }
        }
        if let Some(url_len) = bare_url_len(rest) {
            push_token(&mut tokens, &mut masked, &rest[..url_len], true);
            i += url_len;
            continue;
        }
        let ch = rest.chars().next().unwrap();
        plain.push(ch);
        match ch {
            '&' => masked.push_str("&amp;"),
            '<' => masked.push_str("&lt;"),
            '>' => masked.push_str("&gt;"),
            _ => masked.push(ch),
        }
        i += ch.len_utf8();
    }

    (masked, plain, tokens)
}

fn parse_bbcode_tag(s: &str) -> Option<(usize, String, bool)> {
    let rest = s.strip_prefix('[')?;
    let (closing, rest) = match rest.strip_prefix('/') {
        Some(r) => (true, r),
        None => (false, rest),
    };
    let name_len = if rest.starts_with('*') {
        1
    } else {
        let len = rest.bytes().take_while(|b| b.is_ascii_alphanumeric()).count();
        if len == 0 || len > 10 || !rest.as_bytes()[0].is_ascii_alphabetic() {
            return None;
        }
        len
    };
    let name = rest[..name_len].to_ascii_lowercase();
    let after_name = &rest[name_len..];
    let end_rel = if after_name.starts_with(']') {
        0
    } else if !closing && after_name.starts_with('=') {
        let close_pos = after_name.find([']', '\n'])?;
        if after_name.as_bytes()[close_pos] != b']' {
            return None;
        }
        close_pos
    } else {
        return None;
    };
    let total = 1 + usize::from(closing) + name_len + end_rel + 1;
    Some((total, name, closing))
}

fn find_ascii_case_insensitive(haystack: &str, needle: &str) -> Option<usize> {
    let n = needle.as_bytes();
    let h = haystack.as_bytes();
    if n.is_empty() || n.len() > h.len() {
        return None;
    }
    (0..=h.len() - n.len()).find(|&i| h[i..i + n.len()].eq_ignore_ascii_case(n))
}

fn bare_url_len(s: &str) -> Option<usize> {
    let bytes = s.as_bytes();
    let prefix = if bytes.get(..8).is_some_and(|b| b.eq_ignore_ascii_case(b"https://")) {
        8
    } else if bytes.get(..7).is_some_and(|b| b.eq_ignore_ascii_case(b"http://")) {
        7
    } else {
        return None;
    };
    let len = s
        .char_indices()
        .skip_while(|&(idx, _)| idx < prefix)
        .find(|&(_, ch)| ch.is_whitespace() || matches!(ch, '[' | ']' | '<' | '>' | '"' | '\''))
        .map_or(s.len(), |(idx, _)| idx);
    let trimmed = s[..len].trim_end_matches(['.', ',', ';', ')', '!', '?']);
    (trimmed.len() > prefix).then_some(trimmed.len())
}

fn split_chunks(masked: &str, max_bytes: usize) -> Vec<String> {
    let mut chunks = Vec::new();
    let mut current = String::new();
    for line in masked.split('\n') {
        if !current.is_empty() && current.len() + 1 + line.len() > max_bytes {
            chunks.push(std::mem::take(&mut current));
        }
        if line.len() > max_bytes {
            if !current.is_empty() {
                chunks.push(std::mem::take(&mut current));
            }
            for piece in split_long_line(line, max_bytes) {
                chunks.push(piece);
            }
            continue;
        }
        if !current.is_empty() {
            current.push('\n');
        }
        current.push_str(line);
    }
    chunks.push(current);
    chunks
}

fn split_long_line(line: &str, max_bytes: usize) -> Vec<String> {
    let mut out = Vec::new();
    let mut rest = line;
    while rest.len() > max_bytes {
        let mut cut = max_bytes;
        while cut > 0 && !rest.is_char_boundary(cut) {
            cut -= 1;
        }
        let prefix = &rest[..cut];
        let safe_cut = if let Some(lt) = prefix.rfind('<') {
            if !prefix[lt..].contains('>') && lt > 0 {
                lt
            } else {
                prefix.rfind(' ').filter(|&p| p > 0).unwrap_or(cut)
            }
        } else {
            prefix.rfind(' ').filter(|&p| p > 0).unwrap_or(cut)
        };
        out.push(rest[..safe_cut].to_owned());
        rest = rest[safe_cut..].trim_start_matches(' ');
    }
    if !rest.is_empty() {
        out.push(rest.to_owned());
    }
    out
}

fn restore_bbcode(src: &str, tokens: &[String]) -> String {
    let mut out = String::with_capacity(src.len());
    let mut i = 0;
    while i < src.len() {
        let rest = &src[i..];
        if rest.starts_with('<') {
            if let Some((len, id)) = parse_placeholder(rest) {
                if let Some(token) = tokens.get(id) {
                    out.push_str(token);
                }
                i += len;
                continue;
            }
        }
        if let Some(ch) = unescape_entity(rest) {
            out.push(ch.0);
            i += ch.1;
            continue;
        }
        let ch = rest.chars().next().unwrap();
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

fn parse_placeholder(s: &str) -> Option<(usize, usize)> {
    let end = s.find('>')?;
    let inner = s[1..end].trim();
    let (is_b, attrs) = if let Some(rest) = inner.strip_prefix("b").or_else(|| inner.strip_prefix("B")) {
        if !rest.starts_with(char::is_whitespace) {
            return None;
        }
        (true, rest.trim())
    } else {
        let rest = inner.strip_prefix("hr").or_else(|| inner.strip_prefix("HR"))?;
        if !rest.starts_with(char::is_whitespace) {
            return None;
        }
        (false, rest.trim().trim_end_matches('/').trim())
    };
    let id = parse_id_attr(attrs)?;
    if !is_b {
        return Some((end + 1, id));
    }
    let after = &s[end + 1..];
    let close_start = after.find('<')?;
    if !after[..close_start].trim().is_empty() {
        return None;
    }
    let close_end = after[close_start..].find('>')?;
    let close_inner = after[close_start + 1..close_start + close_end].trim();
    if close_inner.eq_ignore_ascii_case("/b") {
        Some((end + 1 + close_start + close_end + 1, id))
    } else {
        None
    }
}

fn parse_id_attr(attrs: &str) -> Option<usize> {
    let rest = attrs.strip_prefix("id").or_else(|| attrs.strip_prefix("ID"))?.trim_start();
    let rest = rest.strip_prefix('=')?.trim_start();
    let rest = rest.strip_prefix('"').or_else(|| rest.strip_prefix('\''))?;
    let digits_len = rest.bytes().take_while(u8::is_ascii_digit).count();
    if digits_len == 0 {
        return None;
    }
    let after = &rest[digits_len..];
    if !after.starts_with('"') && !after.starts_with('\'') {
        return None;
    }
    rest[..digits_len].parse().ok()
}

fn unescape_entity(s: &str) -> Option<(char, usize)> {
    if s.starts_with("&lt;") {
        Some(('<', 4))
    } else if s.starts_with("&gt;") {
        Some(('>', 4))
    } else if s.starts_with("&amp;") {
        Some(('&', 5))
    } else {
        None
    }
}

fn translate_chunk(agent: &ureq::Agent, base: &str, target: &str, chunk: &str) -> Result<String> {
    let url = format!("{base}?client=gtx&sl=auto&tl={target}&dt=t");
    let body = format!("q={}", encode_form_value(chunk));
    let mut resp = agent
        .post(&url)
        .header("Content-Type", "application/x-www-form-urlencoded")
        .send(body)
        .map_err(|e| Error::Download(format!("Translate: {e}")))?;
    let status = resp.status().as_u16();
    if !(200..300).contains(&status) {
        return Err(Error::Download(format!("Translate HTTP {status}")));
    }
    let v: serde_json::Value = resp.body_mut().read_json().map_err(|e| Error::Download(format!("Translate: {e}")))?;
    parse_response(&v)
}

fn parse_response(v: &serde_json::Value) -> Result<String> {
    let segments = v[0].as_array().ok_or_else(|| Error::Download("Translate: unexpected answer".into()))?;
    let mut out = String::new();
    for seg in segments {
        if let Some(piece) = seg[0].as_str() {
            for ch in piece.chars() {
                if ch != '\u{200b}' {
                    out.push(ch);
                }
            }
        }
    }
    Ok(out)
}

fn encode_form_value(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for byte in s.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(byte as char),
            _ => {
                out.push('%');
                out.push(hex(byte >> 4));
                out.push(hex(byte & 0x0f));
            }
        }
    }
    out
}

fn hex(n: u8) -> char {
    match n {
        0..=9 => (b'0' + n) as char,
        _ => (b'A' + (n - 10)) as char,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn skips_text_already_in_russian_even_with_english_bbcode_tags() {
        let src = "[center][b]Описание мода[/b][/center]\n[url=https://www.nexusmods.com/cyberpunk2077/mods/107]Требует CET[/url]\n[img]https://example.com/screen.png[/img]";
        let mut calls = 0;
        let out = translate_bbcode_with(src, "ru", |_| {
            calls += 1;
            Ok(String::new())
        })
        .unwrap();
        assert_eq!(calls, 0);
        assert_eq!(out, src);
    }

    #[test]
    fn preserves_bbcode_tags_raw_blocks_urls_and_angle_brackets() {
        let src = "[b]Adds cars[/b] (<10% fps drop)\n[code]Game.AddCar()[/code]\n[img]https://example.com/a.jpg[/img]\n[url=https://example.com/?a=1&b=2]Download here[/url]\nVisit https://example.com/wiki now.";
        let mut received = Vec::new();
        let out = translate_bbcode_with(src, "ru", |chunk| {
            received.push(chunk.to_owned());
            assert!(!chunk.contains("Game.AddCar"));
            assert!(!chunk.contains("https://example.com"));
            Ok(chunk
                .replace("Adds cars", "Добавляет машины")
                .replace("fps drop", "потеря fps")
                .replace("Download here", "Скачать здесь")
                .replace("Visit", "Откройте")
                .replace("now.", "сейчас."))
        })
        .unwrap();
        assert_eq!(received.len(), 1);
        assert_eq!(
            out,
            "[b]Добавляет машины[/b] (<10% потеря fps)\n[code]Game.AddCar()[/code]\n[img]https://example.com/a.jpg[/img]\n[url=https://example.com/?a=1&b=2]Скачать здесь[/url]\nОткройте https://example.com/wiki сейчас."
        );
    }

    #[test]
    fn splits_long_descriptions_into_chunks_and_restores_all_tokens() {
        let line = "[b]Feature[/b] adds a brand new mechanic to Night City.\n";
        let src = line.repeat(90);
        let mut chunks = 0;
        let out = translate_bbcode_with(&src, "ru", |chunk| {
            chunks += 1;
            assert!(chunk.len() <= 3500, "chunk too large: {}", chunk.len());
            Ok(chunk.replace("Feature", "Фича"))
        })
        .unwrap();
        assert!(chunks >= 2);
        assert_eq!(out, src.replace("Feature", "Фича"));
    }

    #[test]
    fn parses_google_translate_segments_and_strips_zero_width_spaces() {
        let v = serde_json::json!([
            [
                ["Первая \u{200b}строка.\n", "First line.\n", null, null, 3],
                ["Вторая строка.", "Second line.", null, null, 3]
            ],
            null,
            "en"
        ]);
        assert_eq!(parse_response(&v).unwrap(), "Первая строка.\nВторая строка.");
    }

    #[test]
    fn encodes_form_values_as_percent_encoded_utf8() {
        assert_eq!(encode_form_value("a & b=100%\nтест"), "a%20%26%20b%3D100%25%0A%D1%82%D0%B5%D1%81%D1%82");
    }
}
