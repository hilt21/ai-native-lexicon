import { scenarios, version, readScene, readLocal } from "../domain/content/lab-scenarios.mjs";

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
  const id = root.dataset.lab;
  const { keys, challenge } = scenarios[id];
  const prompts = root.closest('.labs').querySelectorAll('[data-prompt]');
  const origins = [...root.querySelectorAll('[data-origin]')];
  const notice = get('notice');
  const share = get('share');
  let current = 0, dispose, link, origin;

  function activate(i, params = new URLSearchParams(), navigation = 'replaceState') {
    dispose?.();
    current = i;
    tabs.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
    prompts.forEach((prompt, j) => { prompt.hidden = j !== i; });
    stage.replaceChildren();
    side.replaceChildren();
    side.oninput = stage.oninput = null;
    notice.textContent = '';
    let inputs = [];
    let invalid = false;
    function restore(defaults) {
      inputs = [...root.querySelectorAll('input[type=range],input[type=checkbox],select')];
      const local = readLocal(params, defaults);
      const allowed = new Set(['v', 'scene', 'from', ...Object.keys(defaults)]);
      for (const input of inputs) {
        const key = input.id.slice(4);
        allowed.add(key);
        if (!params.has(key)) continue;
        const value = params.get(key);
        if (input.type === 'checkbox') {
          if (value !== '0' && value !== '1') invalid = true;
          input.checked = value === '1';
        } else {
          input.value = value;
          if (input.value !== value || value === '' || !input.validity.valid) invalid = true;
        }
      }
      if (params.has('scene') && [...params.keys()].some(key => !allowed.has(key))) invalid = true;
      if (id === 'hysteresis' && number('hi') <= number('lo')) invalid = true;
      if (!local) invalid = true;
      return local ?? defaults;
    }
    function save(local) {
      if (invalid) return;
      const next = new URL(location.pathname, location.origin);
      const query = next.searchParams;
      query.set('v', version);
      query.set('scene', keys[i]);
      if (origin) query.set('from', origin.dataset.origin);
      for (const input of inputs) {
        const value = input.type === 'checkbox' ? Number(input.checked) : input.value;
        query.set(input.id.slice(4), value);
      }
      for (const [key, value] of Object.entries(local)) query.set(key, value);
      if (link !== next.href) notice.textContent = '';
      link = next.href;
      if (navigation && link !== location.href) history[navigation](history.state, '', link);
      navigation = 'replaceState';
    }
    dispose = mount({ i, t, stage, side, get, number, write, result, range, check, select, button, restore, save });
    if (invalid) {
      activate(i, new URLSearchParams(), null);
      notice.textContent = t('Invalid settings. Showing scene defaults.', '参数无效，当前显示该场景的默认值。');
    }
  }
  function load() {
    const params = new URLSearchParams(location.search);
    origin = origins.find(a => a.dataset.origin === params.get('from'));
    for (const a of origins) a.hidden = a !== origin;
    const {index, valid} = readScene(id, params);
    activate(index, valid && params.has('scene') ? params : new URLSearchParams(), null);
    if (!valid) notice.textContent = t('Unknown scene or version. Showing the first example.', '场景或版本无法识别，当前显示首个示例。');
  }
  tabs.forEach((b, i) => (b.onclick = () => activate(i, undefined, 'pushState')));
  get('reset').onclick = () => activate(current);
  get('challenge').onclick = () => {
    activate(keys.indexOf(challenge), undefined, 'pushState');
    tabs[current].focus();
    tabs[current].scrollIntoView({block:'center'});
  };
  share.onclick = async () => {
    const snapshot = link;
    try {
      await navigator.clipboard.writeText(snapshot);
      if (link === snapshot) notice.textContent = t('Copied scene and settings.', '已复制场景与参数。');
    } catch {
      if (link === snapshot) notice.textContent = t('Copy this link manually. ', '请手动复制此链接。') + snapshot;
    }
  };
  load();
  root.hidden = false;
  window.addEventListener('pagehide', () => dispose?.());
  window.addEventListener('pageshow', event => { if (event.persisted) load(); });
  window.addEventListener('popstate', load);
}
