# Quantum Etz Chaim + IvritCode Site Improvement Plan

## Aim

Make Quantum Etz Chaim and IvritCode easier to understand and use together, while keeping their technical claims precise. QEC is the architecture and visual runtime; IvritCode is the Hebrew programming language and laboratory; IvritOS is the operating-system layer.

The work should reveal and connect the existing capabilities rather than replace them with a new, less capable demo.

## Repository and integration baseline

- Use [Richardatf/IvritCode](https://github.com/Richardatf/IvritCode) as the canonical language repository. It contains the current monorepo and the packages QEC consumes.
- The smaller [richardatf-oss/IvritCode](https://github.com/richardatf-oss/IvritCode) repository is a separate, older standalone engine. Do not make it a second source of truth for the linked site.
- QEC currently pins IvritCode/QEC package tarballs from `canonical-packages-2026.07.20.1`. The current IvritCode compiler source has changes dated October 25, 2026, while its package manifest still reports `@qec/ivrit-compiler@0.1.0`. Before QEC adopts those changes, make an intentional package-version/release decision and update QEC to a released artifact; do not depend on an unversioned branch.
- Keep the exchange contract and its engine, path-map, and manifestation versions in sync across both sites. The current exchange schema declares engine `1.0.0`, path map `qec-path-map-0.3.0`, and manifestation `qec-manifestation-0.2`.
- Audit the existing niqqud and cantillation registries before expanding them. Preserve current meanings and profile versions; do not silently give a mark a new machine meaning.

## Product principles

1. Offer an inviting first step before technical detail.
2. Keep Hebrew display right-to-left while preserving logical source order for parsing and execution.
3. Make rendering font-flexible: additional modern, historical, or scribal Hebrew fonts may be used, but font appearance must not determine an operator's meaning.
4. Distinguish executable behavior, deterministic symbolic visualization, classical hardware, and any future photonic or quantum research.
5. Keep project-defined symbolic correspondences clearly identified as conventions.
6. Preserve direct access to contracts, evidence, and engineering material for technical readers.

## Phased work

### Phase 0 — Align the shared runtime

- Reconcile current IvritCode package source with the published canonical package set.
- Decide and document the next package versions; publish them through the existing release process when ready.
- Update QEC's package pins only after the corresponding artifacts exist.
- Keep one canonical example corpus, with expected source, normalized source, trace, output, and provenance.
- Verify the IvritCode-to-QEC round trip restores source and version metadata without silently changing the program.
- Define which niqqud and cantillation marks are currently active, reserved, or rejected, and how the same source is preserved across the compiler and exchange boundary.

**Done when:** both sites identify the same engine, path-map, exchange, and manifestation versions, and each shared example produces the same recorded result.

### Phase 1 — Clarify the QEC site

Organize the landing page around four visible destinations:

- **Explore the Tree**
- **Run IvritCode**
- **See the physical machine**
- **Inspect technical evidence**

Keep the OpenQASM invitation and detailed review material, but make the general project explanation the first path. Add a short “How the pieces fit” section for IvritCode, QEC, and IvritOS. Use consistent navigation between QEC and IvritCode.

**Done when:** a first-time visitor can explain what each project does and reach a useful activity from the home page without needing to understand OpenQASM first.

### Phase 2 — Make IvritCode a welcoming language lab

- Make the editor, output, and Hebrew source easy to read on desktop and mobile.
- Provide a guided first program, with a clear view of source, normalization, interpretation, state changes, and output.
- Add examples for the supported language features and label experimental or unsupported behavior before execution.
- Add the letter-and-vowel exploration surface: choose a letter, inspect supported combinations, and explain when a proposed combination is not used by the current profile.
- Treat cantillation marks as a possible modifier layer for explicit structure or control flow. Give each supported mark a versioned, deterministic definition, and show how it changes parsing and execution. Start from marks already listed in the project specifications; expand only through a reviewed profile change.
- Preserve both the exact Unicode source and the normalized executable form. If a mark or combination is unsupported, explain that clearly instead of silently dropping it.
- Use additional Hebrew typefaces when helpful for legibility or historical display. Keep parsing independent of the selected font; any genuinely new operator needs a defined Unicode encoding, normalization rule, and grammar entry, not just a different glyph in a font.

**Done when:** a new learner can run a supported example, see what each step did, and tell which features are active, experimental, or reserved; the same source remains interpretable across supported fonts.

### Phase 3 — Guide the QEC runtime

- Turn one known-good program such as `אור` into a short guided walkthrough.
- Let visitors move through source, path, Sephirah services, register changes, Da’at observation, and Malchut output one step at a time.
- Make the advanced trace, Gate Explorer, comparator, and passport available as expandable detail.
- Explain the ten Sephirot and Da’at's observation role in plain language, without presenting project conventions as scientific or religious conclusions.

**Done when:** the core run is understandable without opening every inspector, and an expert can still inspect the complete trace and provenance.

### Phase 4 — Build the torus and racetrack exploration

Use the supplied music-torus image as visual inspiration: musical positions circulating around a toroidal form, with structural paths visible through the center.

Prototype this as a clearly labeled **exploration model**:

- Show the Tree connections separately from each Sephirah's hypothetical racetrack resonator.
- Let a user select a node or musical position and inspect its phase/frequency representation.
- Make the torus, Tree, and racetrack views switchable so each layer remains legible.
- Provide a brief explanation of which relations are mathematical, which are project-defined mappings, and which are only visual analogies.
- Keep this separate from the classical QEC-1 hardware description; the visualization is not evidence of a photonic implementation.

**Done when:** the viewer can explore the cyclic geometry and see exactly what the model asserts—and what it does not assert.

### Phase 5 — Accessibility and release quality

- Review keyboard use, focus order, contrast, responsive layouts, captions/labels, reduced motion, and screen-reader output.
- Check Hebrew right-to-left presentation alongside logical source ordering on supported mobile and desktop widths.
- Keep release checks for both repositories aligned with the shared package and exchange versions.
- Confirm all public links lead to the intended page and that evidence labels match the artifacts actually shipped.

**Done when:** the main journeys work with keyboard and screen reader, Hebrew remains legible, and release evidence describes the published build accurately.

## Recommended order

Start with **Phase 0**, because package drift would undermine every shared example. Then ship the QEC entry-point improvements and IvritCode learning flow before building the torus lab. The torus idea is the distinctive research feature; clear navigation and a reliable shared runtime will make it understandable and credible.
