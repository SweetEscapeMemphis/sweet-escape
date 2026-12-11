(() => {
  const desserts = {
    sundae: { path: 'cookie-dough', start: 4, end: 37, name: 'Cookie dough sundae' },
    sandwich: { path: 'cookie-ice-cream', start: 4, end: 44, name: 'Cookie ice cream sandwich' }
  };
  const slider = document.querySelector('#assembly');
  const photo = document.querySelector('#builder-photo');
  const output = document.querySelector('#percent');
  const choices = [...document.querySelectorAll('[data-dessert]')];
  let selected = 'sundae';

  function frameURL(dessert, amount) {
    const index = Math.round(dessert.start + amount * (dessert.end - dessert.start));
    return 'assets/media/' + dessert.path + '-mobile/frame-' + String(index).padStart(3, '0') + '.webp';
  }

  function updateBuilder() {
    const dessert = desserts[selected];
    photo.src = frameURL(dessert, slider.valueAsNumber / 100);
    photo.alt = dessert.name + ', ' + slider.value + '% assembled';
    output.value = slider.value + '%';
  }
  slider.addEventListener('input', updateBuilder);
  choices.forEach((button) => button.addEventListener('click', () => {
    selected = button.dataset.dessert;
    choices.forEach(choice => choice.setAttribute('aria-pressed', String(choice === button)));
    updateBuilder();
  }));

  updateBuilder();
})();
