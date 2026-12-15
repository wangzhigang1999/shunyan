//! PCM packet sizing shared by realtime streaming sessions (16 kHz, 16-bit mono).

/// The rate of the PCM every realtime session takes: 16 kHz, 16-bit mono.
pub const SAMPLE_RATE: u32 = 16_000;
/// Bytes of one millisecond of that PCM.
pub const BYTES_PER_MS: usize = 32;
/// The longest packet of audio a live session sends: 100 ms.
pub const LIVE_PACKET_BYTES: usize = 100 * BYTES_PER_MS;

/// Split `pcm` (16-bit) into the fewest packets of at most [`LIVE_PACKET_BYTES`], aligned to whole
/// samples, so live audio reaches the service without waiting for a full buffer.
pub fn live_packets(pcm: &[u8]) -> impl Iterator<Item = &[u8]> {
    let samples = pcm.len().div_ceil(2);
    let count = samples.div_ceil(LIVE_PACKET_BYTES / 2);
    let edge = move |i: usize| if i == count { pcm.len() } else { 2 * (i * samples / count) };
    (0..count).map(move |i| &pcm[edge(i)..edge(i + 1)])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn live_packets_splits_on_sample_boundaries() {
        let pcm = vec![0u8; LIVE_PACKET_BYTES * 2 + 100];
        let packets: Vec<&[u8]> = live_packets(&pcm).collect();
        assert_eq!(packets.len(), 3);
        assert!(packets.iter().all(|p| p.len() <= LIVE_PACKET_BYTES && p.len() % 2 == 0));
        assert_eq!(packets.iter().map(|p| p.len()).sum::<usize>(), pcm.len());
    }
}
