document.addEventListener('DOMContentLoaded', async () => {
    let currentWindow = null;
    try {
        currentWindow = window.__TAURI__.window.getCurrentWindow();
    } catch { }

    async function closeSelf() {
        try {
            if (window.electronAPI?.closeSnooze) {
                await window.electronAPI.closeSnooze();
                return;
            }
            if (currentWindow) await currentWindow.close();
        } catch { }
    }

    try {
        if (currentWindow) {
            await currentWindow.listen('tauri://blur', async () => {
                await closeSelf();
            });
        }
    } catch { }

    document.addEventListener('keydown', async (e) => {
        if (e.key === 'Escape') await closeSelf();
    }, true);

    document.addEventListener('click', async (e) => {
        const btn = e.target?.closest?.('[data-action]');
        if (!btn) return;
        const action = btn.getAttribute('data-action');
        const durationMsRaw = btn.getAttribute('data-duration');
        const durationMs = durationMsRaw ? Number(durationMsRaw) : null;

        try {
            if (action === 'close') {
                await closeSelf();
                return;
            }
            if (action === 'hide') {
                const ms = Number.isFinite(durationMs) ? Math.max(0, Math.floor(durationMs)) : 0;
                if (ms > 0) await window.electronAPI.hideFor(ms);
            }
            if (action === 'toggle') await window.electronAPI.toggleVisibility();
            if (action === 'settings') await window.electronAPI.openSettings();
            if (action === 'quit') await window.electronAPI.closeApp();
        } catch { }

        await closeSelf();
    }, true);
});
