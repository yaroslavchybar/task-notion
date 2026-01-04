const tokenInput = document.getElementById('notion-token');
const databaseIdInput = document.getElementById('notion-database-id');
const launchStartupCheckbox = document.getElementById('launch-startup');
const statusEl = document.getElementById('status');
const testBtn = document.getElementById('test-btn');
const cancelBtn = document.getElementById('cancel-btn');
const saveBtn = document.getElementById('save-btn');

// Load current settings on page load
async function loadSettings() {
    try {
        const settings = await window.electronAPI.getSettings();
        tokenInput.value = settings.notion_token || '';
        databaseIdInput.value = settings.notion_database_id || '';
        launchStartupCheckbox.checked = settings.launch_on_startup || false;
    } catch (error) {
        console.error('Error loading settings:', error);
    }
}

function showStatus(message, type) {
    statusEl.textContent = message;
    statusEl.className = 'status ' + type;
}

function clearStatus() {
    statusEl.textContent = '';
    statusEl.className = 'status';
}

// Test connection
testBtn.addEventListener('click', async () => {
    const settings = {
        notion_token: tokenInput.value.trim(),
        notion_database_id: databaseIdInput.value.trim()
    };

    if (!settings.notion_token || !settings.notion_database_id) {
        showStatus('Please fill in both fields', 'error');
        return;
    }

    showStatus('Testing connection...', 'pending');
    testBtn.disabled = true;

    try {
        const result = await window.electronAPI.testConnection(settings);
        showStatus(result.message, result.success ? 'success' : 'error');
    } catch (error) {
        showStatus('Connection test failed', 'error');
    } finally {
        testBtn.disabled = false;
    }
});

// Save settings
saveBtn.addEventListener('click', async () => {
    const settings = {
        notion_token: tokenInput.value.trim(),
        notion_database_id: databaseIdInput.value.trim(),
        launch_on_startup: launchStartupCheckbox.checked
    };

    if (!settings.notion_token || !settings.notion_database_id) {
        showStatus('Please fill in both fields', 'error');
        return;
    }

    showStatus('Saving...', 'pending');
    saveBtn.disabled = true;

    try {
        await window.electronAPI.saveSettings(settings);
        showStatus('Settings saved!', 'success');

        setTimeout(() => {
            window.electronAPI.closeSettingsWindow();
        }, 500);
    } catch (error) {
        showStatus('Failed to save settings', 'error');
    } finally {
        saveBtn.disabled = false;
    }
});

// Cancel
cancelBtn.addEventListener('click', () => {
    window.electronAPI.closeSettingsWindow();
});

// Load settings on start
loadSettings();
tokenInput.focus();
