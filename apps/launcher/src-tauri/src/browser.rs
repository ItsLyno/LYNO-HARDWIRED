use std::sync::{Arc, Mutex};

#[cfg(windows)]
use lyno_core::nxm::BrowserKind;
use tauri::AppHandle;

#[cfg(any(windows, test))]
pub const POPUP_WIDTH: u32 = 980;
#[cfg(any(windows, test))]
pub const POPUP_HEIGHT: u32 = 780;

#[derive(Clone, Copy)]
struct PopupWindow {
    #[cfg(windows)]
    hwnd: isize,
    #[cfg(windows)]
    kind: BrowserKind,
}

#[derive(Default)]
pub struct PopupTracker {
    active: Arc<Mutex<Option<PopupWindow>>>,
}

impl PopupTracker {
    pub fn is_open(&self) -> bool {
        self.active.lock().unwrap().is_some()
    }

    pub fn close(&self) {
        let popup = self.active.lock().unwrap().take();
        if let Some(p) = popup {
            platform::close(p);
        }
    }

    pub fn open(&self, app: &AppHandle, url: &str, on_closed: impl FnOnce() + Send + 'static) -> Result<(), String> {
        self.close();
        platform::open(app, Arc::clone(&self.active), url, on_closed)
    }
}

#[cfg(any(windows, test))]
pub fn center_rect(parent: Option<(i32, i32, i32, i32)>, screen: (i32, i32), width: i32, height: i32) -> (i32, i32) {
    let (raw_x, raw_y) = match parent {
        Some((px, py, pw, ph)) => (px + (pw - width) / 2, py + (ph - height) / 2),
        None => ((screen.0 - width) / 2, (screen.1 - height) / 2),
    };
    let max_x = (screen.0 - width).max(0);
    let max_y = (screen.1 - height).max(0);
    (raw_x.clamp(0, max_x), raw_y.clamp(0, max_y))
}

#[cfg(windows)]
mod platform {
    use std::collections::HashSet;
    use std::process::Command;
    use std::sync::{Arc, Mutex};
    use std::time::{Duration, Instant};

    use lyno_core::nxm::{self, BrowserKind};
    use tauri::{AppHandle, Manager};
    use windows_sys::core::BOOL;
    use windows_sys::Win32::Foundation::{HWND, LPARAM};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetClassNameW, GetSystemMetrics, GetWindow, GetWindowThreadProcessId, IsWindow, IsWindowVisible,
        IsZoomed, PostMessageW, SetWindowPos, ShowWindow, GW_OWNER, SM_CXSCREEN, SM_CYSCREEN, SWP_NOZORDER,
        SW_RESTORE, WM_CLOSE,
    };

    use super::{center_rect, PopupWindow, POPUP_HEIGHT, POPUP_WIDTH};

    const DETECT_TIMEOUT: Duration = Duration::from_secs(6);
    const DETECT_TICK: Duration = Duration::from_millis(80);
    const WATCH_TICK: Duration = Duration::from_millis(400);

    fn class_name(kind: BrowserKind) -> &'static str {
        match kind {
            BrowserKind::Chromium => "Chrome_WidgetWin_1",
            BrowserKind::Firefox => "MozillaWindowClass",
        }
    }

    fn matches_class(hwnd: HWND, expected: &str) -> bool {
        let mut buf = [0u16; 128];
        let len = unsafe { GetClassNameW(hwnd, buf.as_mut_ptr(), buf.len() as i32) };
        if len <= 0 {
            return false;
        }
        String::from_utf16_lossy(&buf[..len as usize]) == expected
    }

    fn visible_browser_windows(kind: BrowserKind) -> HashSet<isize> {
        struct Ctx {
            expected: &'static str,
            self_pid: u32,
            found: HashSet<isize>,
        }
        unsafe extern "system" fn each(hwnd: HWND, param: LPARAM) -> BOOL {
            let ctx = &mut *(param as *mut Ctx);
            if IsWindowVisible(hwnd) == 0 || !GetWindow(hwnd, GW_OWNER).is_null() {
                return 1;
            }
            let mut pid = 0;
            GetWindowThreadProcessId(hwnd, &mut pid);
            if pid != ctx.self_pid && matches_class(hwnd, ctx.expected) {
                ctx.found.insert(hwnd as isize);
            }
            1
        }
        let mut ctx = Ctx { expected: class_name(kind), self_pid: std::process::id(), found: HashSet::new() };
        unsafe { EnumWindows(Some(each), &mut ctx as *mut Ctx as LPARAM) };
        ctx.found
    }

    fn parent_rect(app: &AppHandle) -> Option<(i32, i32, i32, i32)> {
        let win = app.get_webview_window("main")?;
        let pos = win.outer_position().ok()?;
        let size = win.outer_size().ok()?;
        Some((pos.x, pos.y, size.width as i32, size.height as i32))
    }

    fn place_window(hwnd: HWND, parent: Option<(i32, i32, i32, i32)>) {
        unsafe {
            if IsZoomed(hwnd) != 0 {
                ShowWindow(hwnd, SW_RESTORE);
            }
            let screen = (GetSystemMetrics(SM_CXSCREEN), GetSystemMetrics(SM_CYSCREEN));
            let (x, y) = center_rect(parent, screen, POPUP_WIDTH as i32, POPUP_HEIGHT as i32);
            SetWindowPos(hwnd, std::ptr::null_mut(), x, y, POPUP_WIDTH as i32, POPUP_HEIGHT as i32, SWP_NOZORDER);
        }
    }

    pub(super) fn open(
        app: &AppHandle,
        active: Arc<Mutex<Option<PopupWindow>>>,
        url: &str,
        on_closed: impl FnOnce() + Send + 'static,
    ) -> Result<(), String> {
        let Some(exe) = nxm::default_browser_exe() else {
            tauri_plugin_opener::open_url(url, None::<&str>).map_err(|e| e.to_string())?;
            on_closed();
            return Ok(());
        };
        let Some((kind, args)) = nxm::browser_popup_args(&exe, url, POPUP_WIDTH, POPUP_HEIGHT) else {
            tauri_plugin_opener::open_url(url, None::<&str>).map_err(|e| e.to_string())?;
            on_closed();
            return Ok(());
        };
        let before = visible_browser_windows(kind);
        if Command::new(&exe).args(&args).spawn().is_err() {
            tauri_plugin_opener::open_url(url, None::<&str>).map_err(|e| e.to_string())?;
            on_closed();
            return Ok(());
        }
        let parent = parent_rect(app);
        std::thread::spawn(move || {
            let start = Instant::now();
            let mut created = None;
            while start.elapsed() < DETECT_TIMEOUT {
                std::thread::sleep(DETECT_TICK);
                let after = visible_browser_windows(kind);
                if let Some(&hwnd) = after.difference(&before).next() {
                    created = Some(hwnd);
                    break;
                }
            }
            let Some(hwnd) = created else {
                on_closed();
                return;
            };
            place_window(hwnd as HWND, parent);
            *active.lock().unwrap() = Some(PopupWindow { hwnd, kind });
            loop {
                std::thread::sleep(WATCH_TICK);
                let still_tracked = active.lock().unwrap().is_some_and(|p| p.hwnd == hwnd);
                if !still_tracked {
                    return;
                }
                let alive = unsafe { IsWindow(hwnd as HWND) != 0 && IsWindowVisible(hwnd as HWND) != 0 };
                if !alive {
                    let mut guard = active.lock().unwrap();
                    if guard.is_some_and(|p| p.hwnd == hwnd) {
                        *guard = None;
                        drop(guard);
                        on_closed();
                    }
                    return;
                }
            }
        });
        Ok(())
    }

    pub(super) fn close(popup: PopupWindow) {
        let hwnd = popup.hwnd as HWND;
        unsafe {
            if IsWindow(hwnd) != 0 && matches_class(hwnd, class_name(popup.kind)) {
                PostMessageW(hwnd, WM_CLOSE, 0, 0);
            }
        }
    }
}

#[cfg(not(windows))]
mod platform {
    use std::sync::{Arc, Mutex};

    use tauri::AppHandle;

    use super::PopupWindow;

    pub(super) fn open(
        _app: &AppHandle,
        _active: Arc<Mutex<Option<PopupWindow>>>,
        url: &str,
        on_closed: impl FnOnce() + Send + 'static,
    ) -> Result<(), String> {
        tauri_plugin_opener::open_url(url, None::<&str>).map_err(|e| e.to_string())?;
        on_closed();
        Ok(())
    }

    pub(super) fn close(_popup: PopupWindow) {}
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn centers_popup_over_parent_and_clamps_to_screen() {
        let (w, h) = (POPUP_WIDTH as i32, POPUP_HEIGHT as i32);
        assert_eq!(center_rect(Some((100, 50, 1200, 800)), (1920, 1080), w, h), (210, 60));
        assert_eq!(center_rect(None, (1920, 1080), w, h), (470, 150));
        assert_eq!(center_rect(Some((-300, -100, 400, 400)), (1920, 1080), w, h), (0, 0));
        assert_eq!(center_rect(Some((1500, 900, 600, 400)), (1920, 1080), w, h), (940, 300));
    }
}
