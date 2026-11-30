//! Valgfri båndbreddebegrensning: en enkel bøtte med «tokens» (byte) som fylles med fast fart.

use std::io::Read;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// Delt mellom alle overføringer i én retning. Fart 0 = ingen grense.
pub struct Strupe {
    byte_per_s: AtomicU64,
    botte: Mutex<(f64, Instant)>,
}

impl Strupe {
    pub fn ny(byte_per_s: u64) -> Arc<Self> {
        Arc::new(Self { byte_per_s: AtomicU64::new(byte_per_s), botte: Mutex::new((0.0, Instant::now())) })
    }

    pub fn sett(&self, byte_per_s: u64) {
        self.byte_per_s.store(byte_per_s, Ordering::Relaxed);
    }

    pub fn fart(&self) -> u64 {
        self.byte_per_s.load(Ordering::Relaxed)
    }

    /// Venter til `n` byte kan sendes. Returnerer hvor lenge det ble ventet.
    pub fn ta(&self, n: usize) -> Duration {
        let fart = self.fart();
        if fart == 0 || n == 0 {
            return Duration::ZERO;
        }
        let vent = {
            let mut b = self.botte.lock().unwrap();
            let na = Instant::now();
            // Bøtta rommer ett sekund.
            let fylt = (b.0 + na.duration_since(b.1).as_secs_f64() * fart as f64).min(fart as f64);
            let rest = fylt - n as f64;
            *b = (rest, na);
            if rest < 0.0 { Duration::from_secs_f64(-rest / fart as f64) } else { Duration::ZERO }
        };
        if !vent.is_zero() {
            std::thread::sleep(vent);
        }
        vent
    }
}

/// En `Read` som holder farten under grensen.
pub struct StrupetLeser<R> {
    indre: R,
    strupe: Arc<Strupe>,
}

impl<R: Read> StrupetLeser<R> {
    pub fn ny(indre: R, strupe: Arc<Strupe>) -> Self {
        Self { indre, strupe }
    }
}

impl<R: Read> Read for StrupetLeser<R> {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        // Små biter, så ventingen blir jevn.
        let maks = match self.strupe.fart() {
            0 => buf.len(),
            f => buf.len().min((f as usize / 8).clamp(1024, 256 * 1024)),
        };
        let n = self.indre.read(&mut buf[..maks])?;
        self.strupe.ta(n);
        Ok(n)
    }
}

#[cfg(test)]
mod tester {
    use super::*;

    #[test]
    fn uten_grense_ventes_det_ikke() {
        let s = Strupe::ny(0);
        assert_eq!(s.ta(10_000_000), Duration::ZERO);
    }

    #[test]
    fn grensen_holdes() {
        // 200 kB med 400 kB/s skal ta rundt et halvt sekund.
        let s = Strupe::ny(400_000);
        let data = vec![0u8; 200_000];
        let start = Instant::now();
        let mut les = StrupetLeser::ny(&data[..], s);
        let mut ut = Vec::new();
        les.read_to_end(&mut ut).unwrap();
        let tid = start.elapsed();
        assert_eq!(ut.len(), 200_000);
        assert!(tid >= Duration::from_millis(400), "for raskt: {tid:?}");
        assert!(tid < Duration::from_millis(1500), "for tregt: {tid:?}");
    }
}
