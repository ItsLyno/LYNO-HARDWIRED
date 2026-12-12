use std::fs::File;
use std::io::Read;
use std::path::Path;

use crate::{Error, Result};

pub fn blake3_file(path: &Path) -> Result<String> {
    let mut buf = [0u8; 64 * 1024];
    blake3_file_with_buf(path, &mut buf)
}

pub fn blake3_file_with_buf(path: &Path, buf: &mut [u8]) -> Result<String> {
    let mut file = File::open(path).map_err(|e| Error::io(path, e))?;
    let mut hasher = blake3::Hasher::new();
    loop {
        let n = file.read(buf).map_err(|e| Error::io(path, e))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hasher.finalize().to_hex().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hashes_known_content() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("a.txt");
        std::fs::write(&p, b"hello").unwrap();
        assert_eq!(blake3_file(&p).unwrap(), blake3::hash(b"hello").to_hex().to_string());
        let mut buf = [0u8; 4];
        assert_eq!(blake3_file_with_buf(&p, &mut buf).unwrap(), blake3::hash(b"hello").to_hex().to_string());
    }
}
