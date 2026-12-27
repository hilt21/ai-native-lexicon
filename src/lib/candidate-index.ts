const normalize = (value: string) => value.normalize('NFKC').toLowerCase().trim();

export function candidateIndex(section: HTMLElement) {
  const controls = section.querySelector<HTMLElement>('.candidate-controls')!;
  const query = controls.querySelector('input')!;
  const area = controls.querySelector<HTMLSelectElement>('[name=area]')!;
  const role = controls.querySelector<HTMLSelectElement>('[name=role]')!;
  const kinds = [...controls.querySelectorAll('button')];
  const count = section.querySelector<HTMLElement>('[role=status] span')!;
  const clear = section.querySelector<HTMLButtonElement>('[data-clear]')!;
  const empty = section.querySelector<HTMLElement>('.candidate-empty')!;
  const problems = [...section.querySelectorAll<HTMLElement>('.candidate-problem')].map(element => ({
    element, terms: normalize(element.dataset.terms!), seeds: element.dataset.seeds!.split(' '),
  }));
  const rows = [...section.querySelectorAll<HTMLDetailsElement>('.candidate')].map(element => {
    const related = problems.filter(problem => problem.seeds.includes(element.dataset.seed ?? ''));
    return {
      element, related, terms: normalize(element.dataset.terms!), kinds: element.dataset.kinds!.split(' '),
      areas: element.dataset.areas!.split(' '), roles: element.dataset.roles!.split(' '),
    };
  });
  let kind = '';

  function apply(edit: boolean) {
    const words = normalize(query.value).split(/\s+/).filter(Boolean);
    const matches = rows.filter(row => (!area.value || row.areas.includes(area.value))
      && (!role.value || row.roles.includes(role.value))
      && words.every(word => row.terms.includes(word) || row.related.some(problem => problem.terms.includes(word))));
    for (const button of kinds) {
      button.setAttribute('aria-pressed', String(button.value === kind));
      button.querySelector('span')!.textContent = String(matches.filter(row => !button.value || row.kinds.includes(button.value)).length);
    }
    const visible = new Set(matches.filter(row => !kind || row.kinds.includes(kind)));
    for (const row of rows) row.element.hidden = !visible.has(row);
    for (const problem of problems) {
      problem.element.hidden = !words.some(word => problem.terms.includes(word))
        || !matches.some(row => visible.has(row) && row.related.includes(problem));
    }
    count.textContent = String(visible.size);
    empty.hidden = visible.size !== 0;
    clear.hidden = !(query.value || area.value || role.value || kind);
    const url = new URL(location.href);
    for (const [key, value] of Object.entries({q:query.value, area:area.value, role:role.value, kind})) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (edit) url.hash = 'candidates';
    if (url.href !== location.href) history.replaceState(history.state, '', url);
  }

  function reset() {
    query.value = area.value = role.value = kind = '';
  }
  function restore(target: HTMLElement | null) {
    const params = new URLSearchParams(location.search);
    query.value = params.get('q') ?? '';
    for (const select of [area,role]) {
      select.value = params.get(select.name) ?? '';
      if (select.selectedIndex < 0) select.selectedIndex = 0;
    }
    kind = kinds.find(button => button.value === params.get('kind'))?.value ?? '';
    apply(false);
    // A permalink from another section wins over a conflicting previous filter.
    if (target instanceof HTMLDetailsElement && section.contains(target)) {
      if (target.hidden) { reset(); apply(false); }
      target.open = true;
    }
  }
  query.addEventListener('input', () => apply(true));
  for (const select of [area,role]) select.addEventListener('change', () => apply(true));
  for (const button of kinds) button.addEventListener('click', () => { kind = button.value; apply(true); });
  clear.addEventListener('click', () => { reset(); apply(true); query.focus(); });
  controls.hidden = false;
  return { restore };
}
