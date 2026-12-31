//! Synk-motoren i Skjold Drive for Mac og Windows. Ren Rust uten Tauri, så den kan testes for seg.
//!
//! - [`plan`]: hva som skal gjøres, ut fra lokal tilstand og endringer fra serveren (ren logikk)
//! - [`motor`]: utfører planen mot serveren og disken, i egen tråd
//! - [`api`]: klienten for Skjold Drive-API-et (kontrakten v1)
//! - [`tilstand`]: grunnlaget i SQLite (sti, etag, mtime, størrelse) og cursor
//! - [`ignorer`], [`konflikt`], [`skann`], [`strupe`], [`pkce`]: hjelpere

pub mod api;
pub mod ignorer;
pub mod konflikt;
pub mod modell;
pub mod motor;
pub mod pkce;
pub mod plan;
pub mod skann;
pub mod strupe;
pub mod tilstand;

#[cfg(windows)]
mod sky;

#[cfg(windows)]
mod lagring;

#[cfg(windows)]
mod utforsker;
