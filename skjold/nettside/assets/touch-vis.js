(() => {
  const box = document.querySelector('.touch-vis');
  if (!box) return;
  const screen = box.querySelector('img');
  for (const link of box.querySelectorAll('a')) {
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      box.querySelector('[aria-current]')?.removeAttribute('aria-current');
      link.setAttribute('aria-current', 'true');
      screen.alt = link.textContent + ' på Touch';
      screen.src = link.href;
    });
  }
})();
