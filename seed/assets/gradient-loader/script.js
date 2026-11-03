// The progress loader fills in steps and starts over.
const bar = document.querySelector('.prog i'); let p = 0;
setInterval(() => { p = p >= 100 ? 0 : p + 25; bar.style.width = p + '%'; }, 700);
