//! macOS (docs/dictation.md §32). tao puts an always-on-top window at the floating level, the
//! level of every other application's floating window (a pinned note, a player kept on top, Dock,
//! or an Electron toolbar), so those can cover the pill. [`raise`] elevates the pill to the
//! pop-up menu level (`NSPopUpMenuWindowLevel`, above floating windows, the Dock and status bars),
//! attaches it to every Space with `FullScreenAuxiliary | Stationary | IgnoresCycle`, disables
//! hide-on-deactivate, and orders it to the front without activating ShunYan.

#![allow(unsafe_code)]

use std::ffi::c_void;

use objc2_app_kit::{NSPopUpMenuWindowLevel, NSWindow, NSWindowCollectionBehavior};

/// Put the pill window at the front of the pop-up menu level across all Spaces without activating
/// the application. Main thread only (AppKit); `ns_window` is the pill's `NSWindow` (tauri's
/// `ns_window()`), a null pointer does nothing.
pub fn raise(ns_window: *mut c_void) {
    if ns_window.is_null() {
        return;
    }
    // SAFETY: the caller hands over the pill's NSWindow, which lives as long as the pill window,
    // on the main thread.
    let window = unsafe { &*ns_window.cast::<NSWindow>() };
    if window.level() < NSPopUpMenuWindowLevel {
        window.setLevel(NSPopUpMenuWindowLevel);
    }
    let behavior = NSWindowCollectionBehavior::CanJoinAllSpaces
        | NSWindowCollectionBehavior::FullScreenAuxiliary
        | NSWindowCollectionBehavior::Stationary
        | NSWindowCollectionBehavior::IgnoresCycle;
    window.setCollectionBehavior(behavior);
    window.setHidesOnDeactivate(false);
    window.setCanHide(false);
    window.orderFrontRegardless();
}
