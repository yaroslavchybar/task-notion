/**
 * TaskList Component
 * Expanded view with tabs and task list
 */

class TaskList {
    constructor(container, options = {}) {
        this.container = container;
        this.onTaskComplete = options.onTaskComplete || (() => { });
        this.onTaskStart = options.onTaskStart || (() => { });
        this.onTabChange = options.onTabChange || (() => { });

        this.currentTab = 'today';
        this.tasks = [];
        this.counts = { today: 0, inbox: 0, upcoming: 0 };

        this.render();
        this.bindEvents();
    }

    render() {
        this.container.innerHTML = `
      <div class="tabs">
        <button class="tab active" data-tab="today">
          <span class="tab-label">Today View</span>
          <span id="today-count" class="tab-count" aria-label="Today tasks count">0</span>
        </button>
        <button class="tab" data-tab="inbox">
          <span class="tab-label">Inbox</span>
          <span id="inbox-count" class="tab-count" aria-label="Inbox tasks count">0</span>
        </button>
        <button class="tab" data-tab="upcoming">
          <span class="tab-label">Upcoming</span>
          <span id="upcoming-count" class="tab-count" aria-label="Upcoming tasks count">0</span>
        </button>
      </div>
      <div id="task-list" class="task-list">
        <div class="loading">Loading tasks...</div>
      </div>
    `;

        this.tabButtons = this.container.querySelectorAll('.tab');
        this.taskListEl = this.container.querySelector('#task-list');
        this.todayCountEl = this.container.querySelector('#today-count');
        this.inboxCountEl = this.container.querySelector('#inbox-count');
        this.upcomingCountEl = this.container.querySelector('#upcoming-count');
    }

    bindEvents() {
        const tabsContainer = this.container.querySelector('.tabs');
        if (tabsContainer) {
            tabsContainer.addEventListener('mousedown', (e) => {
                // Allow clicking on tabs
                if (e.target.closest('.tab')) return;

                if (e.button === 0) {
                    if (window.electronAPI && window.electronAPI.startDragging) {
                        window.electronAPI.startDragging();
                    }
                }
            });
        }

        this.tabButtons.forEach(tab => {
            tab.addEventListener('click', () => {
                const tabName = tab.dataset.tab;
                this.switchTab(tabName);
            });
        });
    }

    switchTab(tabName) {
        this.currentTab = tabName;

        this.tabButtons.forEach(tab => {
            if (tab.dataset.tab === tabName) {
                tab.classList.add('active');
            } else {
                tab.classList.remove('active');
            }
        });

        this.onTabChange(tabName);
    }

    setLoading(loading) {
        if (loading) {
            this.taskListEl.innerHTML = '<div class="loading">Loading tasks...</div>';
        }
    }

    setCounts(counts) {
        this.counts = counts;
        this.todayCountEl.textContent = counts.today;
        this.inboxCountEl.textContent = counts.inbox;
        this.upcomingCountEl.textContent = counts.upcoming;
    }

    setTasks(tasks) {
        this.tasks = tasks;
        this.renderTasks();
    }

    renderTasks() {
        if (this.tasks.length === 0) {
            this.taskListEl.innerHTML = '<div class="empty-state">No tasks here</div>';
            return;
        }

        this.taskListEl.innerHTML = this.tasks.map(task => `
      <div class="task-item" data-id="${task.id}">
        <div class="task-checkbox" data-id="${task.id}">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
        </div>
        <div class="task-content">
          <div class="task-title">${this.escapeHtml(task.title)}</div>
          <div class="task-meta">
            ${this.renderStatusBadge(task.status)}
            ${this.renderPriorityBadge(task.priority)}
            ${task.dueDate ? this.renderDueDate(task.dueDate) : ''}
            ${this.renderTimeSpent(task.id)}
          </div>
        </div>
        <button class="task-timer-btn" data-id="${task.id}" data-title="${this.escapeHtml(task.title)}" title="Start task" aria-label="Start task">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M8 5v14l11-7z"></path>
          </svg>
        </button>
      </div>
    `).join('');

        // Bind task events
        this.taskListEl.querySelectorAll('.task-checkbox').forEach(checkbox => {
            checkbox.addEventListener('click', (e) => {
                e.stopPropagation();
                const taskId = checkbox.dataset.id;
                this.onTaskComplete(taskId);
            });
        });

        this.taskListEl.querySelectorAll('.task-timer-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const taskId = btn.dataset.id;
                const taskTitle = btn.dataset.title;
                this.onTaskStart(taskId, taskTitle);
            });
        });
    }

    renderStatusBadge(status) {
        const statusClass = status.toLowerCase().replace(/\s+/g, '-');
        return `<span class="status-badge ${statusClass}">${status}</span>`;
    }

    renderPriorityBadge(priority) {
        if (!priority || priority === 'None') return '';
        const priorityClass = priority.toLowerCase();
        return `<span class="priority-badge ${priorityClass}">${priority}</span>`;
    }

    renderDueDate(dateStr) {
        const date = new Date(dateStr);
        const today = new Date();
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);

        let displayDate;
        if (date.toDateString() === today.toDateString()) {
            displayDate = 'Today';
        } else if (date.toDateString() === tomorrow.toDateString()) {
            displayDate = 'Tomorrow';
        } else {
            displayDate = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        }

        return `<span class="due-date">${displayDate}</span>`;
    }

    renderTimeSpent(taskId) {
        if (!taskId) return '';
        let seconds = 0;
        try {
            seconds = Number(localStorage.getItem(`task_time_seconds:${taskId}`));
        } catch { }
        if (!Number.isFinite(seconds) || seconds <= 0) return '';

        const totalSeconds = Math.floor(seconds);
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        const secs = totalSeconds % 60;

        const parts = [];
        if (hours > 0) parts.push(`${hours}h`);
        if (minutes > 0 || hours > 0) parts.push(`${minutes}m`);
        if (hours === 0) parts.push(`${secs}s`);
        const text = parts.join(' ');

        return `<span class="time-spent">${text}</span>`;
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    removeTask(taskId) {
        this.tasks = this.tasks.filter(t => t.id !== taskId);
        this.renderTasks();
    }

    addTask(task) {
        this.tasks.unshift(task);
        this.renderTasks();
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
    module.exports = TaskList;
}
