//! Command line of the desktop binary: remote controls for a running instance
//! (`--toggle`, `--edit-toggle`, `--cancel`, `--quit`, `--copy-last`) and `--list-devices`.

use std::io::Write;
use std::path::Path;

use clap::Parser;
use voltip_core::{EdgeSource, TakeKind};
use voltip_tauri_bridge::UiCommand;

/// Process exit codes for headless CLI actions.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ExitCode {
    /// Completed normally.
    Ok,
    /// Runtime error.
    Failed,
}

impl ExitCode {
    /// Numeric exit code.
    pub fn code(self) -> i32 {
        match self {
            Self::Ok => 0,
            Self::Failed => 1,
        }
    }
}

/// `voltip [FLAGS]`.
#[derive(Debug, Clone, PartialEq, Eq, Parser)]
#[command(name = "voltip", version = crate::APP_VERSION, about = "Voltip desktop: minimalist push-to-talk voice typing powered by DashScope.", disable_help_subcommand = true)]
pub struct Cli {
    /// Toggle dictation in the running instance.
    #[arg(long, conflicts_with_all = ["cancel", "edit_toggle", "list_devices"])]
    pub toggle: bool,
    /// Toggle a voice edit of the selected text in the running instance.
    #[arg(long, conflicts_with_all = ["cancel", "list_devices"])]
    pub edit_toggle: bool,
    /// Discard the running instance's recording or pending result.
    #[arg(long, conflicts_with_all = ["list_devices"])]
    pub cancel: bool,
    /// Start without showing the main window (tray and hotkey only).
    #[arg(long, conflicts_with_all = ["list_devices"])]
    pub start_hidden: bool,
    /// Quit the running instance; nothing happens when none runs.
    #[arg(long, conflicts_with_all = ["toggle", "edit_toggle", "cancel", "start_hidden", "list_devices"])]
    pub quit: bool,
    /// Put the running instance's newest result on the clipboard.
    #[arg(long, conflicts_with_all = ["toggle", "edit_toggle", "cancel", "quit", "start_hidden", "list_devices"])]
    pub copy_last: bool,
    /// Print the input devices (`id<TAB>name`, default first) and exit.
    #[arg(long)]
    pub list_devices: bool,
}

/// What the running instance is asked to do by a second `voltip` invocation.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Remote {
    /// `--toggle` → `HotkeyEdge { pressed: true, source: cli }`.
    Toggle,
    /// `--edit-toggle` → `HotkeyEdge { pressed: true, source: cli, purpose: edit }`.
    EditToggle,
    /// `--cancel` → `DictationCancel`.
    Cancel,
}

impl Remote {
    /// The bridge command for this remote control.
    pub fn command(self) -> UiCommand {
        let press = |purpose| UiCommand::HotkeyEdge { pressed: true, at_ms: voltip_core::now_ms(), source: EdgeSource::Cli, purpose, chorded: false };
        match self {
            Self::Toggle => press(TakeKind::Dictation),
            Self::EditToggle => press(TakeKind::Edit),
            Self::Cancel => UiCommand::DictationCancel,
        }
    }
}

/// What the process should do for a parsed command line.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Action {
    /// Run the GUI; `remote` is applied to the running instance instead when one exists.
    Gui {
        /// `--start-hidden`.
        start_hidden: bool,
        /// `--toggle` / `--edit-toggle` / `--cancel`.
        remote: Option<Remote>,
    },
    /// `--quit`: reach the running instance and exit.
    Quit,
    /// `--copy-last`: copy the newest result to the clipboard.
    CopyLast,
    /// `--list-devices`.
    ListDevices,
}

impl Cli {
    /// Parse `argv` (including the program name).
    pub fn parse_args<I, T>(args: I) -> Result<Self, clap::Error>
    where
        I: IntoIterator<Item = T>,
        T: Into<std::ffi::OsString> + Clone,
    {
        Self::try_parse_from(args)
    }

    /// The remote control carried by `argv`, if any.
    pub fn remote(&self) -> Option<Remote> {
        if self.toggle {
            Some(Remote::Toggle)
        } else if self.edit_toggle {
            Some(Remote::EditToggle)
        } else if self.cancel {
            Some(Remote::Cancel)
        } else {
            None
        }
    }

    /// What to do.
    pub fn action(&self) -> Action {
        if self.list_devices {
            return Action::ListDevices;
        }
        if self.quit {
            return Action::Quit;
        }
        if self.copy_last {
            return Action::CopyLast;
        }
        Action::Gui { start_hidden: self.start_hidden, remote: self.remote() }
    }
}

/// `--toggle` / `--edit-toggle` / `--cancel` from forwarded arguments.
pub fn remote_from_args(args: &[String]) -> Option<Remote> {
    Cli::parse_args(args).ok().and_then(|cli| cli.remote())
}

/// Whether a second instance's arguments ask this one to quit (`--quit`).
pub fn quit_from_args(args: &[String]) -> bool {
    Cli::parse_args(args).is_ok_and(|cli| cli.quit)
}

/// Whether a second instance's arguments ask this one to copy the last result (`--copy-last`).
pub fn copy_last_from_args(args: &[String]) -> bool {
    Cli::parse_args(args).is_ok_and(|cli| cli.copy_last)
}

/// Kept for compatibility; selection learning is removed in this build.
pub fn learn_selection_from_args(_args: &[String]) -> bool {
    false
}

/// Print the system's input devices as `id<TAB>name`.
pub fn list_devices(out: &mut dyn Write, err: &mut dyn Write) -> ExitCode {
    use voltip_audio::Backend as _;
    let backend = voltip_audio::CpalBackend::new();
    match backend.input_devices() {
        Ok(devices) => {
            for device in devices {
                let _ = writeln!(out, "{}\t{}", device.id, device.name);
            }
            ExitCode::Ok
        }
        Err(e) => {
            let _ = writeln!(err, "audio devices: {e}");
            ExitCode::Failed
        }
    }
}

/// Run a headless action and return its exit code.
pub fn run_headless(action: &Action, _data_dir: &Path, out: &mut dyn Write, err: &mut dyn Write) -> ExitCode {
    match action {
        Action::ListDevices => list_devices(out, err),
        Action::Gui { .. } | Action::Quit | Action::CopyLast => ExitCode::Ok,
    }
}
