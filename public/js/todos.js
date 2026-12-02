(function () {
    'use strict';

    const { api, qs, esc, toast, fmtDateTime, fromLocalInput } = NoteIt;
    const $ = (id) => document.getElementById(id);

    let status = 'all';

    function showError(message) {
        const node = $('todo-error');
        node.textContent = message;
        node.hidden = !message;
    }

    function renderTodos(todos) {
        const list = $('todo-list');

        if (!todos.length) {
            list.innerHTML = '<li class="empty">Nothing here.</li>';
            return;
        }

        list.innerHTML = todos.map((todo) => `
            <li class="todo ${todo.is_done ? 'done' : ''}" data-id="${todo.id}">
                <input type="checkbox" ${todo.is_done ? 'checked' : ''} aria-label="Mark as done">
                <div class="grow">
                    <strong>${esc(todo.title)}</strong>
                    <small class="${todo.is_overdue ? 'overdue' : ''}">
                        ${todo.due_at ? 'due ' + esc(fmtDateTime(todo.due_at)) : 'no due date'}${todo.is_overdue ? ' · overdue' : ''}
                    </small>
                </div>
                <span class="badge ${esc(todo.priority)}">${esc(todo.priority)}</span>
                <button type="button" class="btn small danger" data-action="delete">Delete</button>
            </li>`).join('');
    }

    async function load() {
        const response = await api.get('/todos' + qs({ status, per_page: 100 }));
        renderTodos(response.data);
    }

    async function addTodo(event) {
        event.preventDefault();
        showError('');

        try {
            await api.post('/todos', {
                title: $('todo-title').value.trim(),
                due_at: fromLocalInput($('todo-due').value),
                priority: $('todo-priority').value,
            });

            $('todo-form').reset();
            $('todo-priority').value = 'medium';
            await load();
            toast('To-do added');
        } catch (error) {
            showError(error.message);
        }
    }

    $('todo-form').addEventListener('submit', addTodo);

    $('todo-filter').addEventListener('click', (event) => {
        const tab = event.target.closest('[data-status]');
        if (!tab) return;

        status = tab.dataset.status;
        document.querySelectorAll('#todo-filter .tab').forEach((t) => t.classList.toggle('active', t === tab));
        load().catch((error) => showError(error.message));
    });

    $('todo-list').addEventListener('change', async (event) => {
        const item = event.target.closest('li[data-id]');
        if (!item || event.target.type !== 'checkbox') return;

        try {
            await api.patch('/todos/' + item.dataset.id, { is_done: event.target.checked });
            await load();
        } catch (error) {
            showError(error.message);
        }
    });

    $('todo-list').addEventListener('click', async (event) => {
        const button = event.target.closest('[data-action="delete"]');
        if (!button) return;

        const item = button.closest('li[data-id]');
        try {
            await api.del('/todos/' + item.dataset.id);
            await load();
            toast('To-do deleted');
        } catch (error) {
            showError(error.message);
        }
    });

    load().catch((error) => showError(error.message));
})();
