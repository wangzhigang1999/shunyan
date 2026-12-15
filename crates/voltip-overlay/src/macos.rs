//! macOS overlay stacking over normal, floating, and native full-screen Space apps.
//!
//! macOS WindowServer refuses to place a regular `NSWindow` (what tao creates) onto another
//! application's full-screen Space, regardless of `NSWindowLevel` or `FullScreenAuxiliary`.
//! Only a non-activating `NSPanel` (`NSWindowStyleMask::NonactivatingPanel`) appears over
//! full-screen Chrome / Electron / Codex Spaces without activating ShunYan or triggering a Space
//! switch.
//!
//! [`prepare`] safely promotes the overlay `NSWindow` to `NSPanel` once (guarded by a runtime
//! instance-size check so `NSPanel` never exceeds the allocation of `TaoWindow`), applies
//! `NonactivatingPanel`, `NSPopUpMenuWindowLevel`, `CanJoinAllSpaces | FullScreenAuxiliary |
//! Stationary | IgnoresCycle`, and disables hide-on-deactivate. [`raise`] ensures the panel setup
//! and orders it to the front regardless of active application.

#![allow(unsafe_code)]

use std::ffi::c_void;

use objc2::ClassType as _;
use objc2_app_kit::{NSPanel, NSPopUpMenuWindowLevel, NSWindow, NSWindowCollectionBehavior, NSWindowStyleMask};

unsafe extern "C" {
    fn object_getClass(obj: *const c_void) -> *const c_void;
    fn object_setClass(obj: *mut c_void, cls: *const c_void) -> *const c_void;
    fn class_getInstanceSize(cls: *const c_void) -> usize;
}

/// Promote `ns_window` into a non-activating floating `NSPanel` (idempotent, main thread only).
/// Returns `true` if `ns_window` is now an `NSPanel`.
fn ensure_panel(ns_window: *mut c_void) -> bool {
    if ns_window.is_null() {
        return false;
    }
    let panel_cls = (NSPanel::class() as *const objc2::runtime::AnyClass).cast::<c_void>();
    // SAFETY: `ns_window` is a live AppKit `NSWindow` pointer owned by Tauri on the main thread.
    // We only swap the isa pointer to `NSPanel` when `NSPanel`'s instance size fits inside the
    // existing allocation, preventing any out-of-bounds ivar access.
    unsafe {
        let cur_cls = object_getClass(ns_window.cast_const());
        if cur_cls.is_null() {
            return false;
        }
        if cur_cls != panel_cls {
            if class_getInstanceSize(panel_cls) > class_getInstanceSize(cur_cls) {
                tracing::warn!("overlay: NSPanel instance size exceeds NSWindow; keeping NSWindow");
                return false;
            }
            let _ = object_setClass(ns_window, panel_cls);
        }
    }
    true
}

/// Configure the prewarmed overlay window as a non-activating floating `NSPanel` across all Spaces
/// (including native full-screen Spaces) before it is ever shown. Main thread only.
pub fn prepare(ns_window: *mut c_void) {
    if ns_window.is_null() {
        return;
    }
    let is_panel = ensure_panel(ns_window);
    // SAFETY: `ns_window` is a valid `NSWindow` (and `NSPanel` when `is_panel` is true) on the
    // main thread.
    let window = unsafe { &*ns_window.cast::<NSWindow>() };
    let mut style = NSWindowStyleMask::Borderless;
    if is_panel {
        style |= NSWindowStyleMask::NonactivatingPanel;
    }
    window.setStyleMask(style);
    if is_panel {
        // SAFETY: `ensure_panel` just verified the object's runtime class is `NSPanel`.
        let panel = unsafe { &*ns_window.cast::<NSPanel>() };
        panel.setFloatingPanel(true);
        panel.setWorksWhenModal(true);
        panel.setBecomesKeyOnlyIfNeeded(true);
    }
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
}

/// Put the pill panel at the front of `NSPopUpMenuWindowLevel` on the active Space (including
/// native full-screen apps) without activating ShunYan. Main thread only.
pub fn raise(ns_window: *mut c_void) {
    if ns_window.is_null() {
        return;
    }
    prepare(ns_window);
    // SAFETY: `ns_window` is a valid `NSWindow` / `NSPanel` on the main thread.
    let window = unsafe { &*ns_window.cast::<NSWindow>() };
    window.orderFrontRegardless();
}
