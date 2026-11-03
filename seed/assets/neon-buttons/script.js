document.getElementById('rip').addEventListener('click', (e) => {
  const b = e.currentTarget, r = b.getBoundingClientRect(), i = document.createElement('i');
  i.style.left = e.clientX - r.left + 'px'; i.style.top = e.clientY - r.top + 'px'; b.appendChild(i); setTimeout(() => i.remove(), 700);
});
const load = document.getElementById('load');
load.addEventListener('click', () => { load.classList.add('busy'); setTimeout(() => { load.classList.remove('busy'); load.textContent = 'Done ✓'; setTimeout(() => { load.textContent = 'Click to load'; }, 1400); }, 1500); });
