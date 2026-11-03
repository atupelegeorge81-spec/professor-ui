// Gentle parallax on the aurora blobs. Remove this file if you prefer a static background.
const blobs = document.querySelectorAll('.aurora i');
window.addEventListener('pointermove', (e) => {
  const x = (e.clientX / innerWidth - 0.5) * 2, y = (e.clientY / innerHeight - 0.5) * 2;
  blobs.forEach((b, i) => { b.style.translate = (x * (i + 1) * 14) + 'px ' + (y * (i + 1) * 10) + 'px'; });
});
