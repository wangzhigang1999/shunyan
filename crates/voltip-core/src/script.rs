//! Chinese script normalisation pass-through.
//! DashScope cloud ASR models natively output Simplified Chinese, so embedded OpenCC dictionaries
//! (~2.3 MB + rkyv) are intentionally omitted to keep the desktop binary small.

use std::borrow::Cow;

use crate::engines::ChineseScript;

/// Returns `text` unchanged without allocating.
pub fn normalize(_script: ChineseScript, text: &str) -> Cow<'_, str> {
    Cow::Borrowed(text)
}

/// [`normalize`] into an owned `String`.
pub fn normalized(script: ChineseScript, text: &str) -> String {
    normalize(script, text).into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn passthrough_returns_borrowed_text() {
        let sample = "今天下午三点开会。";
        assert!(matches!(normalize(ChineseScript::Simplified, sample), Cow::Borrowed(t) if t == sample));
        assert_eq!(normalized(ChineseScript::AsIs, sample), sample);
    }
}
