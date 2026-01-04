/**
 * Settings Component
 * Modal for configuring Notion credentials
 */

class Settings {
    constructor(container, options = {}) {
        this.container = container;
        this.onSave = options.onSave || (() => { });
        this.onClose = options.onClose || (() => { });

        this.isVisible = false;
        this.render();
        this.bindEvents();
    }

    render() {
        this.container.innerHTML = `
            <div class="settings-overlay" id="settings-overlay">
                <div class="settings-modal">
                    <div class="settings-header">
                        <h2>Settings</h2>
                        <button class="settings-close-btn" id="settings-close-btn">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M18 6L6 18M6 6l12 12"/>
                            </svg>
                        </button>
                    </div>
                    
                    <div class="settings-body">
                        <div class="settings-section">
                            <h3>Notion Integration</h3>
                            <p class="settings-hint">Connect to your Notion database to sync tasks.</p>
                        </div>
                        
                        <div class="settings-field">
                            <label for="notion-token">Notion API Token</label>
                            <input 
                                type="password" 
                                id="notion-token" 
                                class="settings-input"
                                placeholder="secret_xxxxxxxxxxxxx"
                                autocomplete="off"
                            >
                            <p class="field-hint">Get this from notion.so/my-integrations</p>
                        </div>
                        
                        <div class="settings-field">
                            <label for="notion-database-id">Database ID</label>
                            <input 
                                type="text" 
                                id="notion-database-id" 
                                class="settings-input"
                                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                                autocomplete="off"
                            >
                            <p class="field-hint">From your database URL: notion.so/[DATABASE_ID]</p>
                        </div>
                        
                        <div class="settings-status" id="settings-status"></div>
                    </div>
                    
                    <div class="settings-footer">
                        <button class="settings-btn secondary" id="test-connection-btn">
                            Test Connection
                        </button>
                        <div class="settings-footer-right">
                            <button class="settings-btn secondary" id="settings-cancel-btn">
                                Cancel
                            </button>
                            <button class="settings-btn primary" id="settings-save-btn">
                                Save
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `;

        this.overlay = this.container.querySelector('#settings-overlay');
        this.tokenInput = this.container.querySelector('#notion-token');
        this.databaseIdInput = this.container.querySelector('#notion-database-id');
        this.statusEl = this.container.querySelector('#settings-status');
        this.closeBtn = this.container.querySelector('#settings-close-btn');
        this.cancelBtn = this.container.querySelector('#settings-cancel-btn');
        this.saveBtn = this.container.querySelector('#settings-save-btn');
        this.testBtn = this.container.querySelector('#test-connection-btn');
    }

    bindEvents() {
        this.closeBtn.addEventListener('click', () => this.hide());
        this.cancelBtn.addEventListener('click', () => this.hide());
        this.saveBtn.addEventListener('click', () => this.save());
        this.testBtn.addEventListener('click', () => this.testConnection());

        // Close on overlay click
        this.overlay.addEventListener('click', (e) => {
            if (e.target === this.overlay) {
                this.hide();
            }
        });

        // Close on Escape key
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && this.isVisible) {
                this.hide();
            }
        });
    }

    async show() {
        this.isVisible = true;

        // Expand window to show settings modal
        await window.electronAPI.toggleExpand(true);

        this.overlay.classList.add('visible');
        this.clearStatus();

        // Load current settings
        try {
            const settings = await window.electronAPI.getSettings();
            this.tokenInput.value = settings.notionToken || '';
            this.databaseIdInput.value = settings.notionDatabaseId || '';
        } catch (error) {
            console.error('Error loading settings:', error);
        }

        this.tokenInput.focus();
    }

    hide() {
        this.isVisible = false;
        this.overlay.classList.remove('visible');

        // Collapse window back
        window.electronAPI.toggleExpand(false);

        this.onClose();
    }

    async save() {
        const settings = {
            notionToken: this.tokenInput.value.trim(),
            notionDatabaseId: this.databaseIdInput.value.trim()
        };

        if (!settings.notionToken || !settings.notionDatabaseId) {
            this.showStatus('Please fill in both fields', 'error');
            return;
        }

        this.showStatus('Saving...', 'pending');
        this.saveBtn.disabled = true;

        try {
            await window.electronAPI.saveSettings(settings);
            this.showStatus('Settings saved!', 'success');

            setTimeout(() => {
                this.hide();
                this.onSave();
            }, 500);
        } catch (error) {
            this.showStatus('Failed to save settings', 'error');
        } finally {
            this.saveBtn.disabled = false;
        }
    }

    async testConnection() {
        const settings = {
            notionToken: this.tokenInput.value.trim(),
            notionDatabaseId: this.databaseIdInput.value.trim()
        };

        if (!settings.notionToken || !settings.notionDatabaseId) {
            this.showStatus('Please fill in both fields', 'error');
            return;
        }

        this.showStatus('Testing connection...', 'pending');
        this.testBtn.disabled = true;

        try {
            const result = await window.electronAPI.testConnection(settings);

            if (result.success) {
                this.showStatus(result.message, 'success');
            } else {
                this.showStatus(result.message, 'error');
            }
        } catch (error) {
            this.showStatus('Connection test failed', 'error');
        } finally {
            this.testBtn.disabled = false;
        }
    }

    showStatus(message, type) {
        this.statusEl.textContent = message;
        this.statusEl.className = 'settings-status ' + type;
    }

    clearStatus() {
        this.statusEl.textContent = '';
        this.statusEl.className = 'settings-status';
    }
}

// Export for use in app.js
if (typeof module !== 'undefined' && module.exports) {
    module.exports = Settings;
}
