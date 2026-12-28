import { createHash } from 'node:crypto';
import { scenarios, version } from '../domain/content/lab-scenarios.mjs';
import { problemAliases } from '../domain/content/candidate-input.mjs';
import { samples, route } from '../labs/hysteresis.mjs';
import { trace } from '../labs/liveness.mjs';
import { decide } from '../labs/coyote-time.mjs';
import { plan } from '../labs/progressive-disclosure.mjs';
import { audit } from '../labs/vacuous-truth.mjs';
import { name, timely } from '../labs/batch.mjs';

export const schemaVersion = '1.1.0';

// These are explicit replay inputs. Compute the observations with the same functions as the controls.
function replay(lab, i) {
  switch (lab) {
    case 'hysteresis': {
      const points = samples[i];
      const params = { hi: 80, lo: 60, cost: 2, loss: 1, initial: 0, step: points.length - 1 };
      const run = lo => route(points, params.hi, lo, params.cost, params.loss, Boolean(params.initial));
      points.forEach((value, k) => { params['p' + k] = value; });
      return { params, expected: { single: run(null), dual: run(params.lo) } };
    }
    case 'liveness': {
      const params = [
        { limit: 3, restart: 1, keep: 1, step: 4 },
        { deadline: 30, reply: 0, cancel: 1, step: 3 },
        { effect: 1, known: 0, step: 5 },
      ][i];
      const options = i === 1 ? { ...params, reply: params.reply * 20 } : params;
      const atStep = adjusted => trace(i, options, adjusted)[params.step];
      return { params, expected: { task: name(17 + i), unit: ['attempts', 'seconds', 'writes'][i],
        original: atStep(false), revised: atStep(true) } };
    }
    case 'coyote-time': {
      const params = { offset: [80, 30, 20][i], width: 100, event: i, when: 20, held: 0 };
      return { params, expected: decide(params.offset, params.width, params.event, params.when) };
    }
    case 'progressive-disclosure': {
      const params = { order: i === 1 ? '10' : '0', policy: 1, evidence: Number(i !== 2), clear: Number(i !== 1), ran: 1 };
      return { params, expected: plan([...params.order].map(Number), Boolean(params.policy), Boolean(params.evidence)) };
    }
    case 'vacuous-truth': {
      const params = { batch: 0, scan: i, ten: 0, skipTime: 0, skipIds: 0, picked: 10 };
      const a = audit(params.scan, params.batch);
      return { params, expected: {
        admitted: a.tasks.length, scanned: a.rows.length, time_check_passed: a.pass, outcome: a.outcome,
        missing: a.tasks.filter(row => !a.count(row.id)).map(row => name(row.id)),
        on_time: a.tasks.filter(timely).length, delivered: a.tasks.filter(row => row.status === 'delivered').length,
      } };
    }
    default: throw new Error('No machine replay for ' + lab);
  }
}

function experiment({ lab: id, ...relation }, data) {
  const { keys, challenge } = scenarios[id];
  const { term, zh, principle, check, counterexample, transfer, mechanism, example, boundary, scope,
    concepts, primitives, sources, question, followups } = data;
  const scenes = keys.map((key, i) => ({
    id: key, name: data.scenes[i], question: [question, ...followups][i], ...replay(id, i),
  }));
  return { id, term, zh, relation, principle, check, counterexample, challenge, transfer, mechanism,
    example, boundary, scope, concepts, primitives, sources, scenes };
}

export function resourceVersion(content) {
  const json = JSON.stringify(content, (_, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
  });
  return 'sha256:' + createHash('sha256').update(json).digest('hex');
}

export function buildHlc({ atlas, candidates, labs }, localePath) {
  const { source, mapping_source, clusters, roles, seeds } = atlas;
  const domains = atlas.domains.map(({ id, cluster, name }) => ({ id, cluster, name }));
  const problems = atlas.paths.map(path => ({ ...path, aliases: problemAliases(path.id) }));
  // Allowlist public registration fields. Adding a draft or an internal field cannot publish it.
  const entries = candidates.map(({ id, term, domains, sources, aliases, sense, roles, seed, lab, guide }) =>
    ({ id, term, domains, sources, aliases, sense, roles, seed, lab, guide }))
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const experiments = atlas.labs.map(edge => experiment(edge, labs.get(edge.lab)));
  const content = {
    kind: 'high-leverage-concepts', schema_version: schemaVersion, model_version: version,
    source, mapping_source,
    scope: {
      candidates: 'Registration and provenance. Use explicit guide, seed and lab links.',
      guides: 'Illustrative checks. Read the boundary and references. Examples are not measured outcomes.',
      seeds: 'Application notes. Preserve mapping.kind and cite formal definitions separately.',
      problems: 'Checks to consider. Without independent observations, diagnosis is undetermined.',
      labs: 'Teaching simulations. Cite inputs and scope. Results do not verify real-world outcomes.',
      editorial_acceptance: null, evidence_verification: null, translation_review: null,
    },
    clusters, domains, roles, candidates: entries, seeds, problems, labs: experiments,
  };
  const links = {};
  function link(id, path) {
    links[id] = { en: localePath(path, 'en'), 'zh-CN': localePath(path, 'zh-CN') };
  }
  for (const row of [...clusters, ...domains, ...roles, ...entries, ...seeds, ...problems]) {
    link(row.id, '/high-leverage-concepts/#' + row.id);
  }
  for (const row of [...seeds, ...experiments]) {
    for (const kind of ['concepts', 'primitives']) {
      for (const slug of row[kind]) link(kind + '/' + slug, '/' + kind + '/' + slug + '/');
    }
    if (row.mapping?.kind === 'reuse') {
      const key = 'concepts/' + row.mapping.concept;
      link(key, '/' + key + '/');
    }
  }
  for (const lab of experiments) {
    for (const scene of lab.scenes) {
      const query = new URLSearchParams({ v: version, scene: scene.id, ...scene.params });
      link(lab.id + '/' + scene.id, '/labs/' + lab.id + '/?' + query);
    }
  }
  return { resource_version: resourceVersion(content), content, links };
}
