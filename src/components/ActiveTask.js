/**
 * ActiveTask Component
 * View shown when timer is running on a task
 */

class ActiveTask {
    constructor(container, options = {}) {
        this.container = container;
        this.onComplete = options.onComplete || (() => { });
        this.onCancel = options.onCancel || (() => { });
        this.onAddTask = options.onAddTask || (async () => { });
        this.defaultDurationSeconds = Number.isFinite(options.defaultDurationSeconds) ? options.defaultDurationSeconds : 10 * 60;
        this.persistKeyPrefix = typeof options.persistKeyPrefix === 'string' ? options.persistKeyPrefix : 'task_time_seconds:';

        this.activeTask = null;
        this.timerSeconds = 0;
        this.timerInterval = null;
        this.showingInlineInput = false;
        this.sessionElapsedSeconds = 0;
        this.sessionLastUpdateAtMs = null;

        this.render();
        this.bindEvents();
    }

    getStoredSeconds(taskId) {
        try {
            const raw = localStorage.getItem(`${this.persistKeyPrefix}${taskId}`);
            const value = Number(raw);
            return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
        } catch {
            return 0;
        }
    }

    setStoredSeconds(taskId, seconds) {
        try {
            localStorage.setItem(`${this.persistKeyPrefix}${taskId}`, String(Math.max(0, Math.floor(seconds))));
        } catch { }
    }

    clearStoredSeconds(taskId) {
        try {
            localStorage.removeItem(`${this.persistKeyPrefix}${taskId}`);
        } catch { }
    }

    persistSessionSeconds() {
        if (!this.activeTask) return 0;
        const taskId = this.activeTask.id;
        if (!taskId || this.sessionElapsedSeconds <= 0) return this.getStoredSeconds(taskId);

        const existing = this.getStoredSeconds(taskId);
        const total = existing + this.sessionElapsedSeconds;
        this.setStoredSeconds(taskId, total);
        this.sessionElapsedSeconds = 0;
        this.sessionLastUpdateAtMs = null;
        return total;
    }

    syncSessionElapsed() {
        if (!Number.isFinite(this.sessionLastUpdateAtMs)) return;
        const now = Date.now();
        const deltaSeconds = Math.floor((now - this.sessionLastUpdateAtMs) / 1000);
        if (deltaSeconds <= 0) return;
        this.sessionElapsedSeconds += deltaSeconds;
        this.sessionLastUpdateAtMs += deltaSeconds * 1000;
        this.timerSeconds = Math.max(0, this.timerSeconds - deltaSeconds);
    }

    render() {
        this.container.innerHTML = `
      <div class="drag-region"></div>
      <div id="active-indicator" class="active-indicator"></div>
      <span id="active-task-title" class="active-task-title">Task name</span>
      
      <!-- Inline add task input (hidden by default) -->
      <div id="inline-add-container" class="inline-add-container hidden">
        <input type="text" id="inline-task-input" class="inline-task-input" placeholder="Quick add task (Enter to return to active task)">
        <button id="inline-cancel" class="icon-btn" title="Back">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M19 12H5M12 19l-7-7 7-7"/>
          </svg>
        </button>
      </div>
      
      <div class="active-actions">
        <div id="primary-actions" class="primary-actions">
            <button id="complete-active" class="icon-btn success" title="Complete">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            </button>
            <button id="cancel-active" class="icon-btn danger" title="Cancel">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
            </button>
            <button id="add-task-btn" class="icon-btn" title="Add task">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="12" y1="5" x2="12" y2="19"></line>
                <line x1="5" y1="12" x2="19" y2="12"></line>
            </svg>
            </button>
        </div>
        <div class="timer-wrapper">
          <div id="active-timer" class="timer-display active clickable">0:00</div>
        </div>
      </div>
    `;

        this.activeIndicator = this.container.querySelector('#active-indicator');
        this.titleEl = this.container.querySelector('#active-task-title');
        this.timerEl = this.container.querySelector('#active-timer');
        this.completeBtn = this.container.querySelector('#complete-active');
        this.cancelBtn = this.container.querySelector('#cancel-active');
        this.addTaskBtn = this.container.querySelector('#add-task-btn');
        this.inlineContainer = this.container.querySelector('#inline-add-container');
        this.inlineInput = this.container.querySelector('#inline-task-input');
        this.inlineCancelBtn = this.container.querySelector('#inline-cancel');
        this.primaryActions = this.container.querySelector('#primary-actions');
    }

    bindEvents() {
        this.completeBtn.addEventListener('click', () => {
            if (this.activeTask) {
                this.syncSessionElapsed();
                const totalSeconds = this.persistSessionSeconds();
                this.onComplete(this.activeTask.id, totalSeconds);
            }
            this.stop();
        });

        this.cancelBtn.addEventListener('click', () => {
            this.syncSessionElapsed();
            this.persistSessionSeconds();
            this.onCancel();
            this.stop();
        });

        // Add task button - toggle inline input
        this.addTaskBtn.addEventListener('click', () => {
            this.toggleInlineInput();
        });

        // Timer click to add 5 minutes
        this.timerEl.addEventListener('click', () => {
            this.addTime(300); // 5 minutes = 300 seconds
        });

        // Inline input handling
        this.inlineInput.addEventListener('keypress', async (e) => {
            if (e.key === 'Enter' && this.inlineInput.value.trim()) {
                await this.submitInlineTask();
            }
        });

        this.inlineInput.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.hideInlineInput();
            }
        });

        this.inlineCancelBtn.addEventListener('click', () => {
            this.hideInlineInput();
        });
    }

    toggleInlineInput() {
        if (this.showingInlineInput) {
            this.hideInlineInput();
        } else {
            this.showInlineInput();
        }
    }

    showInlineInput() {
        this.showingInlineInput = true;
        this.titleEl.classList.add('hidden');
        this.activeIndicator.classList.add('hidden');
        this.primaryActions.classList.add('hidden');
        this.inlineContainer.classList.remove('hidden');
        this.inlineInput.focus();
    }

    hideInlineInput() {
        this.showingInlineInput = false;
        this.inlineInput.value = '';
        this.inlineInput.classList.remove('pending', 'success');
        this.inlineContainer.classList.add('hidden');
        this.primaryActions.classList.remove('hidden');
        this.activeIndicator.classList.remove('hidden');
        this.titleEl.classList.remove('hidden');
    }

    async submitInlineTask() {
        const title = this.inlineInput.value.trim();
        if (!title) return;

        this.inlineInput.value = '';

        // Show pending state (orange)
        this.inlineInput.classList.add('pending');

        try {
            await this.onAddTask(title);

            // Show success state (green)
            this.inlineInput.classList.remove('pending');
            this.inlineInput.classList.add('success');

            // Hide after success
            setTimeout(() => {
                this.hideInlineInput();
            }, 800);
        } catch (error) {
            this.inlineInput.classList.remove('pending');
            console.error('Failed to add task:', error);
        }
    }

    addTime(seconds) {
        this.timerSeconds = Math.max(0, this.timerSeconds + seconds);
        this.updateTimerDisplay();

        // Visual feedback
        this.timerEl.classList.add('increment-flash');
        setTimeout(() => {
            this.timerEl.classList.remove('increment-flash');
        }, 300);
    }

    start(taskId, taskTitle) {
        this.activeTask = { id: taskId, title: taskTitle };
        this.sessionElapsedSeconds = 0;
        this.sessionLastUpdateAtMs = Date.now();
        this.timerSeconds = this.defaultDurationSeconds;
        this.titleEl.textContent = taskTitle;
        this.updateTimerDisplay();

        this.timerInterval = setInterval(() => {
            this.syncSessionElapsed();
            this.updateTimerDisplay();

            if (this.timerSeconds <= 0) {
                clearInterval(this.timerInterval);
                this.timerInterval = null;
                this.timerSeconds = 0;
                this.updateTimerDisplay();
                this.persistSessionSeconds();
            }
        }, 1000);

        this.show();
    }

    stop() {
        if (this.timerInterval) {
            clearInterval(this.timerInterval);
            this.timerInterval = null;
        }
        this.syncSessionElapsed();
        this.persistSessionSeconds();
        this.activeTask = null;
        this.timerSeconds = 0;
        this.timerEl.textContent = '0:00';
        this.hideInlineInput();
        this.hide();
    }

    updateTimerDisplay() {
        const minutes = Math.floor(this.timerSeconds / 60);
        const seconds = this.timerSeconds % 60;
        this.timerEl.textContent = `${minutes}:${seconds.toString().padStart(2, '0')}`;
    }

    getTimerDisplay() {
        const minutes = Math.floor(this.timerSeconds / 60);
        const seconds = this.timerSeconds % 60;
        return `${minutes}:${seconds.toString().padStart(2, '0')}`;
    }

    isActive() {
        return this.activeTask !== null;
    }

    getActiveTask() {
        return this.activeTask;
    }

    show() {
        this.container.classList.remove('hidden');
    }

    hide() {
        this.container.classList.add('hidden');
    }
}

// Export for use in app.js
if (typeof module !== 'undefined' && module.exports) {
    module.exports = ActiveTask;
}

