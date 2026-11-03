// Only one FAQ item open at a time.
document.querySelectorAll('.faq details').forEach((d) => d.addEventListener('toggle', () => {
  if (d.open) document.querySelectorAll('.faq details').forEach((o) => { if (o !== d) o.open = false; });
}));
