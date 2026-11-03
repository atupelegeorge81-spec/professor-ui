const COLS = [['todo', 'To do', '#ffc24d'], ['doing', 'In progress', '#2fe0b4'], ['done', 'Done', '#7aa8ff']];
const KEY = 'kanban-demo-v1';
let cards;
try { cards = JSON.parse(localStorage.getItem(KEY)); } catch (e) { cards = null; }
if (!Array.isArray(cards)) cards = [
  { id: 1, t: 'Write the API docs', c: 'todo' }, { id: 2, t: 'Fix login redirect', c: 'todo' }, { id: 3, t: 'Design the pricing page', c: 'doing' },
  { id: 4, t: 'Set up CI', c: 'doing' }, { id: 5, t: 'Ship v1.0', c: 'done' }, { id: 6, t: 'Add dark mode', c: 'done' }];
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cards)); } catch (e) { /* storage blocked */ } };
const board = document.getElementById('board');
function render() {
  board.innerHTML = COLS.map(([id, name, color]) => {
    const list = cards.filter((c) => c.c === id);
    return '<section class="col" data-col="' + id + '"><h2>' + name + '<span>' + list.length + '</span></h2>' +
      list.map((c) => '<div class="card" draggable="true" data-id="' + c.id + '"><i style="background:' + color + '"></i><b>' + c.t.replace(/[<>&]/g, '') + '</b><button aria-label="Delete" data-del="' + c.id + '">×</button></div>').join('') + '</section>';
  }).join('');
}
board.addEventListener('dragstart', (e) => { const c = e.target.closest('.card'); if (c) { e.dataTransfer.setData('text/plain', c.dataset.id); c.classList.add('drag'); } });
board.addEventListener('dragend', (e) => { const c = e.target.closest('.card'); if (c) c.classList.remove('drag'); document.querySelectorAll('.over').forEach((x) => x.classList.remove('over')); });
board.addEventListener('dragover', (e) => { const col = e.target.closest('.col'); if (col) { e.preventDefault(); col.classList.add('over'); } });
board.addEventListener('dragleave', (e) => { const col = e.target.closest('.col'); if (col && !col.contains(e.relatedTarget)) col.classList.remove('over'); });
board.addEventListener('drop', (e) => {
  const col = e.target.closest('.col'); if (!col) return; e.preventDefault();
  const card = cards.find((c) => String(c.id) === e.dataTransfer.getData('text/plain')); if (card) { card.c = col.dataset.col; save(); render(); }
});
board.addEventListener('click', (e) => { const d = e.target.closest('[data-del]'); if (d) { cards = cards.filter((c) => String(c.id) !== d.dataset.del); save(); render(); } });
document.getElementById('add').addEventListener('submit', (e) => {
  e.preventDefault(); const i = document.getElementById('title'); const t = i.value.trim(); if (!t) return;
  cards.push({ id: Date.now(), t, c: 'todo' }); i.value = ''; save(); render();
});
render();
