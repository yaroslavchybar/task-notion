/**
 * TaskBar Component
 * Collapsed bar view with input and timer display
 */

class TaskBar {
    constructor(container, options = {}) {
        this.container = container;
        this.onExpand = options.onExpand || (() => { });
        this.onCreateTask = options.onCreateTask || (() => { });
        this.onTimerClick = options.onTimerClick || (() => { });
        this.onOpenSettings = options.onOpenSettings || (() => { });

        this.isExpanded = false;
        this.timerSeconds = 0;
        this.timerInterval = null;

        this.render();
        this.bindEvents();
    }

    render() {
        this.container.innerHTML = `
      <div class="pill-container">
        <input 
            type="text" 
            id="task-input" 
            class="task-input" 
            placeholder="Add a task or start timer..."
        >
        <div class="divider"></div>
        <div class="bar-actions">
            <button id="expand-btn" class="icon-btn" title="Expand (right-click for settings)">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M4 6h16M4 12h16M4 18h7"></path>
            </svg>
            <svg class="chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M6 9l6 6 6-6"/>
            </svg>
            </button>
            <div id="timer-display" class="timer-display">0:00</div>
        </div>
      </div>
    `;

        this.input = this.container.querySelector('#task-input');
        this.expandBtn = this.container.querySelector('#expand-btn');
        this.timerDisplay = this.container.querySelector('#timer-display');
    }

    bindEvents() {
        // Window dragging
        this.container.addEventListener('mousedown', (e) => {
            // Check if clicking on interactive elements
            if (e.target.closest('input') ||
                e.target.closest('button') ||
                e.target.closest('.timer-display') ||
                e.target.closest('.task-checkbox')) {
                return;
            }

            // Only left click
            if (e.button === 0) {
                if (window.electronAPI && window.electronAPI.startDragging) {
                    window.electronAPI.startDragging();
                }
            }
        });

        this.expandBtn.addEventListener('click', () => this.toggleExpand());
        this.timerDisplay.addEventListener('click', () => this.toggleExpand());

        // Right-click to open settings
        this.expandBtn.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            this.onOpenSettings();
        });

        this.input.addEventListener('keypress', async (e) => {
            if (e.key === 'Enter' && this.input.value.trim()) {
                const title = this.input.value.trim();
                this.input.value = '';

                // Show pending state (orange)
                this.input.classList.add('pending');

                try {
                    await this.onCreateTask(title);
                    // Show success state (green)
                    this.input.classList.remove('pending');
                    this.input.classList.add('success');

                    // Clear success state after 1 second
                    setTimeout(() => {
                        this.input.classList.remove('success');
                    }, 1000);
                } catch (error) {
                    // Remove pending on error
                    this.input.classList.remove('pending');
                    console.error('Failed to create task:', error);
                }
            }
        });
    }

    toggleExpand() {
        this.isExpanded = !this.isExpanded;
        this.updateExpandIcon();
        this.onExpand(this.isExpanded);
    }

    updateExpandIcon() {
        if (this.isExpanded) {
            this.expandBtn.classList.add('expanded');
        } else {
            this.expandBtn.classList.remove('expanded');
        }
    }

    setExpanded(expanded) {
        this.isExpanded = expanded;
        this.updateExpandIcon();
    }

    // Timer methods
    startTimer() {
        this.timerSeconds = 0;
        this.timerInterval = setInterval(() => {
            this.timerSeconds++;
            this.updateTimerDisplay();
        }, 1000);
        this.timerDisplay.classList.add('active');
    }

    stopTimer() {
        if (this.timerInterval) {
            clearInterval(this.timerInterval);
            this.timerInterval = null;
        }
        this.timerSeconds = 0;
        this.timerDisplay.textContent = '0:00';
        this.timerDisplay.classList.remove('active');
    }

    updateTimerDisplay() {
        const minutes = Math.floor(this.timerSeconds / 60);
        const seconds = this.timerSeconds % 60;
        const display = `${minutes}:${seconds.toString().padStart(2, '0')}`;
        this.timerDisplay.textContent = display;
    }

    getTimerDisplay() {
        const minutes = Math.floor(this.timerSeconds / 60);
        const seconds = this.timerSeconds % 60;
        return `${minutes}:${seconds.toString().padStart(2, '0')}`;
    }

    focus() {
        this.input.focus();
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
    module.exports = TaskBar;
}
