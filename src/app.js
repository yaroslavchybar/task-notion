/**
 * Main Application
 * Orchestrates components and handles Notion API calls
 */

// Component instances
let taskBar;
let taskList;
let activeTask;

// State
let isExpanded = false;
let currentTab = 'today';
const tasksCache = new Map();
const tasksRequestSeq = new Map();
let lastRefreshTime = 0;
let pollingInterval = null;

function setCachedTasks(tab, tasks) {
    tasksCache.set(tab, { tasks, updatedAt: Date.now() });
}

function getCachedTasks(tab) {
    return tasksCache.get(tab)?.tasks ?? null;
}

function syncCacheFromUI(tab) {
    if (!taskList || !Array.isArray(taskList.tasks)) return;
    setCachedTasks(tab, taskList.tasks.slice());
}

function invalidateTasksCache() {
    const keep = tasksCache.has(currentTab) ? tasksCache.get(currentTab) : null;
    tasksCache.clear();
    tasksRequestSeq.clear();
    if (keep) {
        tasksCache.set(currentTab, keep);
    }
}

/**
 * Initialize the application
 */
async function init() {
    console.log('App initializing...');
    initComponents();
    console.log('Components initialized');
    await loadCounts();
    console.log('Counts loaded');
    await refreshTasks(currentTab, { showLoading: true });
    console.log('Initial tasks loaded');
    startPolling();
}

/**
 * Initialize UI components
 */
function initComponents() {
    // Task Bar (collapsed view)
    taskBar = new TaskBar(document.getElementById('collapsed-bar'), {
        onExpand: handleExpand,
        onCreateTask: handleCreateTask,
        onTimerClick: handleTimerClick,
        onOpenSettings: handleOpenSettings
    });

    // Task List (expanded view)
    taskList = new TaskList(document.getElementById('expanded-view'), {
        onTaskComplete: handleTaskComplete,
        onTaskStart: handleTaskStart,
        onTabChange: handleTabChange
    });

    // Active Task (timer view)
    activeTask = new ActiveTask(document.getElementById('active-task-view'), {
        onComplete: handleActiveTaskComplete,
        onCancel: handleActiveTaskCancel,
        onAddTask: handleInlineAddTask
    });
}

/**
 * Open settings window
 */
function handleOpenSettings() {
    window.electronAPI.openSettings();
}

/**
 * Calculate and update window height based on content
 */
async function updateWindowHeight() {
    if (!isExpanded) {
        await window.electronAPI.toggleExpand(false); // Reset to collapsed height
        return;
    }

    // Calculate height
    // Header (collapsed bar) is hidden but we have tabs and list
    // Actually in expanded mode:
    // We have #expanded-view visible.
    // The #collapsed-bar is still there? No, taskBar.hide() is called?
    // Let's check handleExpand.

    // We need to wait for DOM to update
    await new Promise(resolve => requestAnimationFrame(resolve));

    const app = document.getElementById('app');
    const contentHeight = app.scrollHeight;

    // Safety check - if height is too small (e.g. valid collapse), ensure min
    const finalHeight = Math.max(contentHeight, 64);

    // Add a bit of padding for borders/shadows if needed, though scrollHeight usually covers it.
    // Also consider max height constraints
    const constrainedHeight = Math.min(finalHeight, 500); // Max 500px

    await window.electronAPI.toggleExpand(true, constrainedHeight);
}

/**
 * Handle expand/collapse toggle
 */
async function handleExpand(expanded) {
    isExpanded = expanded;

    if (expanded) {
        taskList.show();
        await updateWindowHeight();
    } else {
        taskList.hide();
        await window.electronAPI.toggleExpand(false);
    }
}

/**
 * Handle creating a new task (returns promise for visual feedback)
 */
async function handleCreateTask(title) {
    const newTask = await window.electronAPI.createTask(title);
    if (newTask) {
        if (currentTab === 'inbox') {
            taskList.addTask(newTask);
            syncCacheFromUI(currentTab);
        }
        invalidateTasksCache();
        await loadCounts();
        if (isExpanded) await updateWindowHeight();
    }
    return newTask;
}

/**
 * Handle inline add task from active task view
 */
async function handleInlineAddTask(title) {
    const newTask = await window.electronAPI.createTask(title);
    if (newTask) {
        if (currentTab === 'inbox') {
            taskList.addTask(newTask);
            syncCacheFromUI(currentTab);
        }
        invalidateTasksCache();
        await loadCounts();
        if (isExpanded) await updateWindowHeight();
    }
    return newTask;
}

/**
 * Handle timer click in bar
 */
function handleTimerClick() {
    // Could show/hide expanded view
}

/**
 * Handle task completion from list
 */
async function handleTaskComplete(taskId) {
    try {
        // Check for stored time
        let timeSaved = false;
        try {
            const storedSeconds = localStorage.getItem(`task_time_seconds:${taskId}`);
            const seconds = Number(storedSeconds);

            if (Number.isFinite(seconds) && seconds > 0) {
                const timeText = formatDuration(seconds);
                const minutes = Math.round((seconds / 60) * 100) / 100;

                if (typeof timeText === 'string' && timeText.length > 0) {
                    await window.electronAPI.updateTask(taskId, {
                        timeForTaskText: timeText,
                        timeForTaskMinutes: minutes
                    });
                    timeSaved = true;
                }
            }
        } catch (e) {
            console.error('Error saving time before complete:', e);
        }

        await window.electronAPI.completeTask(taskId);

        if (timeSaved) {
            try {
                localStorage.removeItem(`task_time_seconds:${taskId}`);
            } catch { }
        }

        taskList.removeTask(taskId);
        syncCacheFromUI(currentTab);
        invalidateTasksCache();
        await loadCounts();
        if (isExpanded) await updateWindowHeight();
    } catch (error) {
        console.error('Error completing task:', error);
    }
}

/**
 * Handle starting timer on a task
 */
function handleTaskStart(taskId, taskTitle) {
    // Stop any existing timer
    if (activeTask.isActive()) {
        activeTask.stop();
    }

    // Start new timer
    activeTask.start(taskId, taskTitle);

    // Hide other views and show active task view
    taskBar.hide();
    taskList.hide();
    isExpanded = false;
    taskBar.setExpanded(false);
    window.electronAPI.toggleExpand(false);
}

/**
 * Handle completing the active task
 */
async function handleActiveTaskComplete(taskId, totalSeconds) {
    const seconds = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : null;
    const timeText = Number.isFinite(seconds) ? formatDuration(seconds) : null;
    const minutes = Number.isFinite(seconds) ? Math.round((seconds / 60) * 100) / 100 : null;
    let timeSaved = false;
    try {
        if (typeof timeText === 'string' && timeText.length > 0) {
            timeSaved = await window.electronAPI.updateTask(taskId, { timeForTaskText: timeText, timeForTaskMinutes: minutes });
        }
        await window.electronAPI.completeTask(taskId);
        taskList.removeTask(taskId);
        syncCacheFromUI(currentTab);
        invalidateTasksCache();
        await loadCounts();
        if (isExpanded) await updateWindowHeight();
    } catch (error) {
        console.error('Error completing task:', error);
    }

    if (timeSaved) {
        try {
            localStorage.removeItem(`task_time_seconds:${taskId}`);
        } catch { }
    }

    showCollapsedBar();
}

function formatDuration(totalSeconds) {
    const seconds = Math.max(0, Math.floor(totalSeconds));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    const parts = [];
    if (hours > 0) parts.push(`${hours}h`);
    if (minutes > 0 || hours > 0) parts.push(`${minutes}m`);
    if (hours === 0) parts.push(`${secs}s`);
    return parts.join(' ');
}

/**
 * Handle canceling the active task timer
 */
function handleActiveTaskCancel() {
    refreshTasks(currentTab, { showLoading: false });
    showCollapsedBar();
}

/**
 * Handle add task button in active view
 */
function handleAddTaskClick() {
    showCollapsedBar();
    taskBar.focus();
}

/**
 * Handle tab change
 */
function handleTabChange(tab) {
    currentTab = tab;

    const cachedTasks = getCachedTasks(tab);
    if (cachedTasks !== null) {
        taskList.setTasks(cachedTasks);
    } else {
        taskList.setLoading(true);
    }

    refreshTasks(tab, { showLoading: false });
    loadCounts();
    // Use timeout to allow render
    setTimeout(() => {
        if (isExpanded) updateWindowHeight();
    }, 50);
}

/**
 * Show collapsed bar view
 */
function showCollapsedBar() {
    isExpanded = false;
    taskBar.setExpanded(false);
    taskList.hide();
    taskBar.show();
    taskBar.stopTimer();
    activeTask.hide();
    window.electronAPI.toggleExpand(false);
}

/**
 * Start smart polling
 */
function startPolling() {
    // Poll every 60 seconds
    if (pollingInterval) clearInterval(pollingInterval);
    pollingInterval = setInterval(() => {
        refreshAll(true);
    }, 60000);

    // Refresh on focus (throttled to 10s)
    window.addEventListener('focus', () => {
        const now = Date.now();
        if (now - lastRefreshTime > 10000) {
            refreshAll(true);
        }
    });
}

/**
 * Refresh everything (silent update)
 */
async function refreshAll(silent = false) {
    lastRefreshTime = Date.now();
    // Don't await these, let them run in parallel
    refreshTasks(currentTab, { showLoading: !silent });
    loadCounts();
}

/**
 * Load task counts from Notion
 */
async function loadCounts() {
    try {
        const counts = await window.electronAPI.getCounts();
        taskList.setCounts(counts);
    } catch (error) {
        console.error('Error loading counts:', error);
    }
}

/**
 * Load tasks from Notion
 */
async function refreshTasks(filter, options = {}) {
    const showLoading = options.showLoading === true;
    if (showLoading) {
        taskList.setLoading(true);
    }

    const requestSeq = (tasksRequestSeq.get(filter) || 0) + 1;
    tasksRequestSeq.set(filter, requestSeq);

    try {
        const tasks = await window.electronAPI.getTasks(filter);
        setCachedTasks(filter, tasks);

        const isLatest = tasksRequestSeq.get(filter) === requestSeq;
        if (filter === currentTab && isLatest) {
            taskList.setTasks(tasks);
            if (isExpanded) updateWindowHeight();
        }
    } catch (error) {
        console.error('Error loading tasks:', error);
        setCachedTasks(filter, []);

        const isLatest = tasksRequestSeq.get(filter) === requestSeq;
        if (filter === currentTab && isLatest) {
            taskList.setTasks([]);
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const appEl = document.getElementById('app');
    if (!appEl) return;

    document.addEventListener('contextmenu', (e) => {
        if (!appEl.contains(e.target)) return;
        if (e.target?.closest?.('#expand-btn')) return;
        e.preventDefault();
        e.stopPropagation();
        try {
            window.electronAPI.openSnooze(e.screenX, e.screenY);
        } catch { }
    }, true);

    document.addEventListener('mousedown', async (e) => {
        const dragEl = e.target?.closest?.('.drag-region');
        if (!dragEl) return;
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        try {
            await window.electronAPI.startDragging();
        } catch { }
    }, true);
});

// Setup window move listener to save position
(async () => {
    try {
        let saveTimeout;
        const currentWindow = window.__TAURI__.window.getCurrentWindow();

        await currentWindow.listen('tauri://move', async (event) => {
            if (saveTimeout) clearTimeout(saveTimeout);

            saveTimeout = setTimeout(async () => {
                try {
                    const position = await currentWindow.outerPosition();
                    await window.electronAPI.savePosition(position.x, position.y);
                } catch (e) {
                    console.error('Error saving window position:', e);
                }
            }, 500); // Save 500ms after move stops
        });
    } catch (e) {
        console.error('Failed to setup window move listener:', e);
    }
})();

// Start the app
init();
