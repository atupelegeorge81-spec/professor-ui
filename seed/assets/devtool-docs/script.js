// Live filter for the sidebar and copy buttons on code blocks.
const q = document.getElementById('q');
q.addEventListener('input', () => {
  const t = q.value.trim().toLowerCase();
  document.querySelectorAll('#nav a').forEach((a) => { a.style.display = !t || a.textContent.toLowerCase().includes(t) ? '' : 'none'; });
});
document.querySelectorAll('.copy').forEach((b) => b.addEventListener('click', async () => {
  const text = b.parentElement.querySelector('code').innerText;
  try { await navigator.clipboard.writeText(text); } catch (e) { /* clipboard blocked */ }
  b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1400);
}));
