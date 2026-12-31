(function () {
  const scene = document.getElementById('scene');
  const controls = document.getElementById('controls');
  const models = window.SagaDraftScene.models;
  const ids = Object.keys(models);
  const defaults = [...ids];
  let values = [...defaults];
  function render() {
    scene.innerHTML = window.SagaDraftScene.markup(values.map((model, i) => model ? { model, id: String(i), name: models[model].label } : null));
    Array.from(controls.querySelectorAll('select')).forEach((select, i) => { select.value = values[i]; });
  }
  values.forEach((_, i) => {
    const label = document.createElement('label');
    label.textContent = i === 0 ? 'A · Current picker' : 'B · Observing rival';
    const select = document.createElement('select');
    select.add(new Option('Empty', ''));
    ids.forEach(id => select.add(new Option(models[id].label, id)));
    select.addEventListener('change', () => { values[i] = select.value; render(); });
    label.append(select);
    controls.append(label);
  });
  document.getElementById('shuffle').addEventListener('click', () => {
    values = [values[1], values[0]];
    render();
  });
  document.getElementById('clear').addEventListener('click', () => { values = ['', '']; render(); });
  document.getElementById('reset').addEventListener('click', () => { values = [...defaults]; render(); });
  render();
})();
