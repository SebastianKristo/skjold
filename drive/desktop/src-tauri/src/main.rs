// Ingen konsollvindu på Windows i utgivelsesbygg.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    skjold_drive_desktop_lib::run()
}
