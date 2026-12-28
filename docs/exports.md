# Machine-readable projections

`/dataset.json` and `/llms.txt` are generated from the canonical content collections. Concepts and Primitives remain separate top-level arrays. `speaking_cards` contains the complete concrete Speaking Card records, a stored format for Speaking Guides in the Application Resource domain category; it is not an opaque common-resource payload.

Speaking Guide identity is its positive `number`. Its canonical page target is `/speaking-card/#card-XX`, with a minimum of two digits and no renumbering. Concept/Primitive filename slugs and existing exported fields remain stable. Their `added` dates retain the existing UTC ISO datetime output. Guide references remain Concept/Primitive slugs; the export preserves original notes and empty relationships.

## Version fields

| Field | Meaning |
| --- | --- |
| `version` | Retained legacy edition metadata, currently `0.2.0`; existing consumers may continue reading it. |
| `schema_version` | Version of the dataset export shape, currently `1.4.0`, adding ordered Concept `examples` and `distinguish_from` (default `[]`) and retaining `aliases` (default `[]`) while retaining Skill Map text language annotations, previous arrays/fields and version/count metadata. Change deliberately when the export contract changes. |
| `dataset_version` | `sha256:` digest of normalized formal content and both taxonomy configurations. It identifies content, independently of export time or deployment location. |
| `generated_at` | UTC build timestamp. A new build may change it even when content is identical. |
| `counts` | Actual array lengths keyed by `concepts`, `primitives`, `speaking_cards`, `skill_maps`. |

Concept examples preserve `{ context, example }`; distinctions preserve `{ target, distinction }` and resolve their targets only in reading projections. Existing records export empty defaults. This additive change advances the dataset shape from 1.3.0 to 1.4.0; Skill Map input editions stay unchanged. Referenced Primitive definitions remain `{ concept: slug }`, without duplicated resolved text.

The digest uses all validated record fields and category/layer metadata, sorts collection records by public identity, sorts object keys, and uses the export's JSON date/optional-field semantics. Relationship, example, distinction and note array order remains significant. Changing a definition, guide idea, relationship, category boundary, layer anchor or explicit order changes the digest. YAML formatting, file enumeration order, object key order, base/site and `generated_at` do not. No governance history or acceptance/verification records are invented.

`llms.txt` retains its Concept and Primitive sections and appends Speaking Guide title/core idea links with the deployment base and stable card anchor. The custom `/search/` reads the same collection and searches Guide titles, core ideas and referenced Concept/Primitive names (English/Chinese) and slugs.

After Guide or export changes, follow [repository verification](../CONTRIBUTING.md#validation). No manual search/export index is maintained. Skill Map knowledge mappings remain a future contract and are not exported in 1.4.0.

## Skill Map projections

`skill_maps` contains assembled map records with id, metadata, taxonomy, nodes, journeys and a single relationship table. Public identities use map/node/journey filename slugs. Map input editions 1.0.0 (unannotated) and 1.1.0 (language-aware) are distinct from dataset export shape 1.4.0. Optional `text_languages` dictionaries remain at Map/Node/Journey positions; absent hints remain absent. Existing Concept/Primitive/Guide fields and date/identity semantics remain unchanged. Retired records remain exported; individual source references pin commits even after the current source changes.

Normalization sorts maps/nodes/journeys by ID, relations by `(from,type,to)`, sources by ID, source_refs by `(source,path)`, tags/secondary_clusters as sets. Taxonomy/current_sources/variants/steps and explanatory arrays preserve editorial order. Map content and taxonomy participate in dataset_version; generated_at, base/site and derived URLs do not. Changes to semantic step order change the digest, while file discovery or unordered relation order does not.

Search includes maps, nodes and journeys with their owner and marks retired entries. llms.txt adds map links and current source version/verification status; full records are available in dataset.json. No manual index, knowledge_refs or knowledge backlink projection is maintained.

Language dictionary keys are sorted deterministically. Annotation values participate in `dataset_version`; key enumeration order does not. When unordered node tags are normalized, `tags.N` annotations follow their original tag strings to the sorted indexes. Other prose arrays retain editorial order. Language hints do not change `llms.txt`, source snapshots or legacy `version: 0.2.0`.

## High-Leverage Concepts

Concept Labs and High-Leverage Concepts have independent, validated application records. Their data, links and interactive state are outside `dataset.json`, `llms.txt`, the export counts and `dataset_version` in schema 1.4.0. The digest identifies the exported collections and taxonomy. A lab-only update leaves it unchanged.

The [read-only application export](../src/pages/high-leverage-concepts.json.ts) at `/high-leverage-concepts.json` has its own version. Discover its base-aware path in the English or Chinese index and lab HTML through `link[rel=alternate][type="application/json"]`. Resolve returned paths against the serving origin. The [projection](../src/lib/hlc-export.mjs) reads canonical data. Chinese names and the same fixed problem aliases used by the index aid lookup. Translated overlays, drafts, search history, user notes and private trial runs stay outside the file.

| Field | Contract |
| --- | --- |
| `content.schema_version` | Shape of the application export, `1.1.0` adds optional candidate guides to `1.0.0`. Reject unsupported versions before interpreting fields. |
| `content.model_version` | Replay protocol from the [scenario registry](../src/domain/content/lab-scenarios.mjs). Compare with the link's `v`. Bump for incompatible model semantics. |
| `resource_version` | SHA-256 of UTF-8 JSON for `content` with recursively sorted object keys, compact ECMAScript serialization and significant array order. Candidates sort by ID. Deployment links and timestamps are excluded. Cite the full digest and retain a snapshot for historical reproducibility. |
| `content.scope` | Boundaries for registration, notes, discovery and simulations. Null judgments are unspecified. No formal acceptance, verification or translation decision follows from inclusion. |
| `content.candidates` | Stable IDs, terms, optional disambiguation and aliases, registered domains/roles, listing sources, optional primary seed/lab. Resolve handoff pointers against `content.source`. |
| `content.candidates[].guide` | Optional English question, definition, distinction, check and boundary, plus Chinese name `zh` and supporting URLs in `references`. Optional `series` groups checks on one example. Read limits before citing any illustrative data. |
| `content.problems`, `seeds` | Join by seed ID. Preserve the original wording, mapping, check, evidence limits and source URLs. Related formal records have their own pages. Only `mapping.kind = reuse` identifies a reused definition. |
| `content.clusters`, `domains`, `roles` | Resolve classification IDs here. Domain membership can also follow a primary seed or the lab route from origin through intermediate domains to destination. |
| `content.labs` | Lab IDs own ordered scenes. A missing `relation.seed` identifies an extension. Keep `related` references separate. Read the transfer, check, boundary, sources and scope before using a result. `challenge` selects the counterexample scene. |
| `links` | Map of ID to `en` and `zh-CN` paths. Use the ID directly for candidates, taxonomy, problems and seeds, `concepts/<slug>` or `primitives/<slug>` for references and `<lab>/<scene>` for replay. |

Each scene contains its stable ID, question, input `params` in browser query units and structured `expected` observations. Use the matching lab and scene together. Keep leading zeroes in reading order. A numeric toggle uses 0 or 1. Steps start at zero. Hysteresis loads and thresholds are hundredths, with costs per switch and reduced interval. Timing windows are milliseconds. Liveness reports attempts, seconds or writes at the given step. The audit separates scanned rows from admitted jobs and counts on-time endings separately from delivery. Reading totals are illustrative tokens.

For a citation include resource and model versions, IDs, scope, parameters, observations and the corresponding reader link. If versions differ, a replay falls back, or the required observations are absent, withhold the conclusion. See [lookup and regression checks](hlc-candidates.md#智能体检索与复算).

## Catalog field search

`/search/` projects eight explicit record kinds including Concept, Primitive, Speaking Guide, Skill Map, Map Node, Task Journey, Concept Lab and Concept Seed. Seed matches include original wording, proposed title, problem paths, domains and roles. Seed anchors are application notes, independently identifiable from formal definitions. Labs match names, the engineering question, mechanism, transfer and linked terms. Each canonical identity contributes one result, including retained retired map records. Map results keep their owning map and annotated prose languages. English titles, existing Chinese terms and Concept aliases remain searchable alongside the previously supported fields and relation names. Concept example context/body and distinction prose produce direct match excerpts with field labels. Related-name matches express relevance, not dependency.

Seed search uses the same fixed problem aliases as the candidate index. Lab search includes the resolved follow-up questions. Additional matches lead to the owning seed or lab and do not create new identities.

The native query and type controls share a URL state (`q`, `type`), preserved across result visits, history and reloads; other query parameters survive edits and Clear. Complete canonical title matches rank before title prefixes, then other field matches; each group sorts by canonical title and stable identity. Matching fields and a direct prose excerpt explain the result. Header Pagefind still searches full rendered page text and counts pages/fragments, while the field search counts canonical records.

Chinese field search uses the shared resolved display prose while retaining canonical English terms, aliases and existing Chinese names; excerpts carry actual-language annotations, including English fallback. Reader links stay in the requested locale. Native Pagefind indexes both rendered locales independently; crawler noindex does not exclude a page from reader search. These display/search projections are separate from canonical machine export data.

## Translation projections

Translation Overlay inputs and resolved Chinese prose are independent display assets, outside this canonical dataset. Both `/dataset.json` and `/llms.txt` keep their existing English root links and original canonical records, including accepted English Application Resource prose and canonical language annotations. Chinese Skill Map assets and Speaking Guide overlays remain outside canonical normalization. The one-time English map migration changes the content digest, without changing the export format. Translation-only changes leave the normalized dataset, `dataset_version`, `llms.txt` and dataset `schema_version` 1.4.0 unchanged; only `generated_at` may differ between builds. There is no localized dataset or translation endpoint. See [the overlay contract](design/translation-overlay.md).
