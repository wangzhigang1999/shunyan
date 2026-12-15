//! Lightweight passthrough frame buffer replacing WebRTC AEC3 (`sonora`) to keep binary size minimal.

use std::collections::VecDeque;

use crate::recorder::MIX_RATE_HZ;

/// Samples per frame: 10 ms at [`MIX_RATE_HZ`].
pub const FRAME: usize = (MIX_RATE_HZ / 100) as usize;

/// Pass-through microphone frame buffer preserving the exact [`FRAME`] delay contract.
#[derive(Debug)]
pub struct EchoCanceller {
    ready: VecDeque<f32>,
}

impl Default for EchoCanceller {
    fn default() -> Self {
        Self::new()
    }
}

impl EchoCanceller {
    /// Creates a new pass-through frame buffer.
    pub fn new() -> Self {
        let mut ready = VecDeque::with_capacity(2 * FRAME + 1);
        ready.extend(std::iter::repeat_n(0.0, FRAME));
        Self { ready }
    }

    /// Passes `mic` through with the same [`FRAME`] latency contract as the former AEC3 wrapper.
    pub fn process(&mut self, mic: &[f32], _far: &[f32], out: &mut Vec<f32>) {
        for &m in mic {
            self.ready.push_back(m);
            out.push(self.ready.pop_front().unwrap_or(0.0));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_chunk_size_gets_its_length_back_and_the_same_samples() {
        let mic: Vec<f32> = (0..8_000).map(|n| 0.2 * (n as f32 * 0.07).sin()).collect();
        let far: Vec<f32> = (0..8_000).map(|n| 0.2 * (n as f32 * 0.031).sin()).collect();
        let whole = {
            let mut c = EchoCanceller::new();
            let mut out = Vec::new();
            c.process(&mic, &far, &mut out);
            out
        };
        assert_eq!(whole.len(), mic.len());
        assert!(whole[..FRAME].iter().all(|s| *s == 0.0));
        assert!(whole[FRAME..].iter().any(|s| s.abs() > 1e-3));
        for chunk in [1, 7, 159, 160, 161, 480, 1024] {
            let mut c = EchoCanceller::new();
            let mut out = Vec::new();
            for (m, f) in mic.chunks(chunk).zip(far.chunks(chunk)) {
                c.process(m, f, &mut out);
            }
            assert_eq!(out, whole, "chunks of {chunk}");
        }
    }
}
