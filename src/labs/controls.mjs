// All templates here use fixed interface copy and numeric state. Editorial prose is rendered by Astro.
export function start(root, mount) {
  const t = (en, cn) => (root.dataset.locale === 'zh-CN' ? cn : en);
  const tabs = [...root.querySelectorAll('[data-scene]')];
  const stage = root.querySelector('.lab-stage');
  const side = root.querySelector('.lab-controls');
  const get = (id) => root.querySelector('#lab-' + id);
  const number = (id) => Number(get(id).value);
  const write = (id, value) => {
    get(id).textContent = value;
  };
  const result = (title, detail) => {
    write('result', title);
    write('detail', detail);
  };
  const range = (id, label, min, max, value, step = 1) =>
    `<label>${label} <output id="lab-${id}-value">${value}</output><input type="range" id="lab-${id}" min="${min}" max="${max}" value="${value}" step="${step}"></label>`;
  const check = (id, label, on = false) =>
    `<label class="toggle"><input type="checkbox" id="lab-${id}" ${on ? 'checked' : ''}>${label}</label>`;
  const select = (id, label, options, index = 0) =>
    `<label>${label}<select id="lab-${id}">${options.map((s, i) => `<option value="${i}" ${i === index ? 'selected' : ''}>${s}</option>`).join('')}</select></label>`;
  const button = (id, label) => `<button type="button" id="lab-${id}">${label}</button>`;
  let current = 0,
    dispose;
  function activate(i) {
    dispose?.();
    current = i;
    tabs.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
    stage.replaceChildren();
    side.replaceChildren();
    side.oninput = null;
    stage.oninput = null;
    dispose = mount({ i, t, stage, side, get, number, write, result, range, check, select, button });
  }
  tabs.forEach((b, i) => (b.onclick = () => activate(i)));
  get('reset').onclick = () => activate(current);
  activate(0);
  root.hidden = false;
  window.addEventListener('pagehide', () => dispose?.());
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) activate(current);
  });
}
