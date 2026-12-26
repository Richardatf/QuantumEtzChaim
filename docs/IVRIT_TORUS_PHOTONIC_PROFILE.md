# Ivrit Torus Photonic Profile 0.2

A proposed **classical** two-loop coherent-field simulation. This standalone
research branch cannot execute canonical IvritCode instructions, OpenQASM,
a real photonic IC, or quantum operations. Hebrew signs label modern controls,
not claims about ancient meanings or physical properties of Torah.

## Control grammar

Read base letters in Unicode logical order (display right to left). Address 0–21
selects a user-adjustable power-coupling coefficient, initially i/21. Final forms
normalize to the same address. Dagesh overrides coupling to one half.
A single supported niqqud mark sets long-arm phase; a single supported
cantillation mark sets the output tap: etnachta retains (0), tipcha releases (1).
No accent uses the adjustable default tap. Unsupported, detached or duplicate
marks fail closed. All 231 unordered distinct-letter pairs are identities only,
recorded beside ordered instructions. They are not physical gates.

The supported vowel phases in radians are defined in `src/ivrit-torus.ts`.
These are arbitrary versioned engineering assignments. Delays are integer
bins (1–16); loss and tap are power fractions 0–1; phase bias ±180 degrees.

## Optical model

At bin zero, inject unit complex field (1,0) in the short loop. At each bin,
let a and b be the two returning amplitudes (zero for no arrival); rotate
b by total phase phi (command plus adjustable phase bias). The real unitary
coupler sends c = sqrt(1-k)*a - sqrt(k)*exp(i phi)*b;
d = sqrt(k)_a + sqrt(1-k)*exp(i phi)*b.
Output tap p measures power p*|c|² and p*|d|². With power loss L each
retained field is scaled by sqrt((1-p)_(1-L)) and scheduled for its own
loop delay. Sum detected, dissipated and pending stored power each bin;
these must sum to one, within numerical tolerance. No gain, nonlinear
interaction, dispersion, polarization, quantum statistics, detector noise,
or calibration to fabricated devices is modeled. The display is a schematic.

## Reference experiments

- Equal one-bin delays, zero loss: two 50/50 couplers, retain then release.
  With controller phase 0, detector B = 100%; with phase pi, A = 100%.
- Delay one vs two bins: after the second command only one arm returned;
  each detector receives 25%, with 50% still in flight.
- A finite Da'at detector scan evaluates distinct phases modulo 2π. Simulated
  bias +90° can be compensated using Hiriq (Port A) or Tsere (Port B);
  selection maximizes measured power of the chosen detector. This is a
  simulated experiment, not a physical locking servo.
- Exported JSON records profile, source, parameters, ordered trace and balance,
  sufficient for independent replay. It is deliberately not a QEC Run Passport.

Research precedents:

- Programmable photonic arrays in a recirculating mesh,
  [Nature Photonics (2023)](https://www.nature.com/articles/s41566-023-01327-5).
- Time-multiplexed dual-loop reconfigurable photonic processor,
  [Nature Communications (2026)](https://www.nature.com/articles/s41467-026-74861-9).

## Next steps

Only after owner review: integrate the distinct profile into IvritCode's
optional source handoff, add an independent numerical reference, then explore
physical controller APIs and calibrated hardware constraints with a photonics
laboratory. No physical device is operated by this software.

## Optional source-only handoff

IvritCode can link its first-program text to the optical lab using the
fragment `#torus-profile=ivrit-torus-photonic-0.2&source=<encoded Hebrew>`.
Only source travels, not registers, traces, passports or execution settings.
The receiver validates the exact version, field count, size and the optical
grammar before displaying a review card. Source remains inert until the user
explicitly loads it; loading clears the old optical result but does not run
the program. Dismissing preserves the existing editor and simulation.
The fragment is removed from the visible URL when loaded or dismissed;
like any link, a copied URL or browser history can expose its source text.

## On-screen Hebrew keyboard

The keyboard has 22 letter identities and five final forms with right-to-left
entry, supported niqqud, dagesh and two supported cantillation controls.
It inserts at the editor caret, replaces selected graphemes, attaches marks
to a preceding or selected letter, and replaces a previous mark of the same
control category. Backspace removes the preceding grapheme; Remove mark
removes a single combining mark. Unsupported marks are not offered and
typed unsupported source still fails the optical parser. Edits invalidate
the previous run; there is no automatic execution.

### Orthographic extension in 0.2

Shin dot (U+05C1) and Sin dot (U+05C2) are mutually exclusive and valid only on ש. They preserve the displayed and exported source but do not change the address or optical field. Dagesh remains the explicit balanced splitter control. The preceding 0.1 source-link grammar remains accepted for its original supported marks. 0.2 reports its own profile version in run JSON.
