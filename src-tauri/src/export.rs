//! Saving an export where the editor chooses (docs/decisions.md, D67).
//!
//! The web side sends the file's bytes and a suggested name. This command shows the Mac's
//! save dialog and writes the file to the place she picked. The web side never names a path,
//! so it gets no permission to read or write files. Nothing here uses the network.

use std::path::Path;
use tauri_plugin_dialog::DialogExt;

/// The file's extension, "xlsx" for "PayPal November 2026.xlsx", for the dialog's filter.
fn extension_of(file_name: &str) -> Option<&str> {
    Path::new(file_name)
        .extension()
        .and_then(|extension| extension.to_str())
}

/// Shows the save dialog and writes the bytes. Returns the saved file's name, or None when
/// the editor cancels. Errors are text for the developer; the screen shows its own message.
#[tauri::command]
pub async fn save_export(
    app: tauri::AppHandle,
    file_name: String,
    bytes: Vec<u8>,
) -> Result<Option<String>, String> {
    let mut dialog = app.dialog().file().set_file_name(&file_name);
    if let Some(extension) = extension_of(&file_name) {
        dialog = dialog.add_filter(extension, &[extension]);
    }
    // An async command runs off the main thread, where a blocking dialog is allowed.
    let Some(chosen) = dialog.blocking_save_file() else {
        return Ok(None);
    };
    let path = chosen.into_path().map_err(|error| error.to_string())?;
    std::fs::write(&path, bytes).map_err(|error| error.to_string())?;
    Ok(path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_extension() {
        assert_eq!(extension_of("PayPal November 2026.xlsx"), Some("xlsx"));
        assert_eq!(extension_of("letters"), None);
    }
}
