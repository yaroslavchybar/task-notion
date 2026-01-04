// Bridge to adapt Electron API calls to Tauri
// This allows reusing the existing app.js and settings.js logic

(function () {
    const { invoke } = window.__TAURI__.core;
    // We need to load the store plugin
    // window.__TAURI__.store is available if we load the plugin in script?
    // Actually, we usually import it. But withGlobalTauri exposes it?
    // In Tauri v2 withGlobalTauri, plugins are exposed under window.__TAURI__[pluginName] usually?
    // Or window.__TAURI__.store

    // For now, let's implement the API.

    window.electronAPI = {
        // Window controls
        toggleExpand: (expanded, contentHeight) => invoke('toggle_expand', { expanded, contentHeight }),
        closeApp: () => invoke('close_app'),
        minimizeApp: () => invoke('minimize_app'),
        openSettings: () => invoke('open_settings'),
        closeSettingsWindow: () => invoke('close_settings_window'),
        hideFor: (durationMs) => invoke('hide_main_for', { durationMs }),
        toggleVisibility: () => invoke('toggle_main_visibility'),
        startDragging: () => invoke('start_dragging'),
        openSnooze: (x, y) => invoke('open_snooze', { x, y }),
        closeSnooze: () => invoke('close_snooze_window'),

        // Mouse events
        // Tauri setIgnoreCursorEvents stops mouse events, so the 'mousemove' logic in app.js won't work to re-enable.
        // For now, we make this a no-op or simple toggle. 
        // If 'ignore' is true, we might not be able to come back if we lose mouse events.
        // Safest is to do nothing (window always interactive) or only ignore if we have an alternative wake up.
        setIgnoreMouseEvents: (ignore, options) => {
            // invoke('set_ignore_mouse_events', { ignore, forward: options?.forward })
            // console.log('setIgnoreMouseEvents', ignore);
        },

        // Notion operations
        getTasks: (filter) => invoke('notion_get_tasks', { filter }),
        createTask: (title) => invoke('notion_create_task', { title }),
        updateTask: (taskId, updates) => invoke('notion_update_task', { taskId, updates }),
        completeTask: (taskId) => invoke('notion_complete_task', { taskId }),
        getCounts: () => invoke('notion_get_counts'),

        // Settings
        getSettings: async () => {
            try {
                const settings = await invoke('get_settings');
                // Backend is auto-configured but get_settings just reads file.
                // We should configure backend if we have tokens.
                if (settings.notion_token && settings.notion_database_id) {
                    await invoke('configure_notion', {
                        token: settings.notion_token,
                        databaseId: settings.notion_database_id
                    });
                }
                return settings;
            } catch (e) {
                console.error('Error getting settings:', e);
                return { notion_token: '', notion_database_id: '', launch_on_startup: false };
            }
        },
        saveSettings: async (settings) => {
            try {
                // Save to disk and update backend state in one go
                await invoke('save_settings', { settings });
                return true;
            } catch (e) {
                console.error('Error saving settings:', e);
                throw e;
            }
        },
        savePosition: async (x, y) => {
            try {
                await invoke('save_window_position', { x, y });
            } catch (e) {
                console.error('Error saving position:', e);
            }
        },
        testConnection: async (settings) => {
            // We configure the backend temporarily and try to fetch one task
            try {
                await invoke('configure_notion', {
                    token: settings.notion_token,
                    databaseId: settings.notion_database_id
                });
                // Try to get counts or tasks
                await invoke('notion_get_counts');
                return { success: true, message: 'Connection successful!' };
            } catch (e) {
                return { success: false, message: 'Connection failed: ' + e };
            }
        }
    };
})();
