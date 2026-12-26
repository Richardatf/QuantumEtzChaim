# Ivrit Torus packed controller packet

Experimental classical optical profile 0.2. No device driver, laser, physical
controller, hardware calibration, quantum execution, or network control.

One 16-bit little-endian word per instruction. The low five bits select one
of the 22 addresses. Bits 5–7 select a phase from [0, pi/4, pi/2, 3pi/4,
pi, 3pi/2, -pi/2] (code 7 reserved); bit 8 overrides coupling to 0.5;
bits 9–10 select default tap, retain (0), release (1) respectively
(code 3 reserved). Bits 11–15 reserved, required zero. Each addressed
coefficient is included in the configuration snapshot. Shin and Sin are
orthographic only (source preserves them). The payload is two bytes per
command; 1–128 commands. Qubuts and Tsere encode separate phase codes
to preserve the original numeric phase exactly.

The explicit compile action parses, packs, independently decodes and compares
the numeric controls exactly without running the optical model. JSON packet
includes schema, source profile, codec, exact source text, explicit simulator
configuration, instruction count, hex payload and SHA-256 hash of canonical
ordered JSON fields. Import checks known exact field sets and bounds, then
recompiles source and matches the payload, instruction count and digest.
Replay separately compares source and binary paths using the same classical
kernel and exact numeric trace excluding only representation-specific token.
This fingerprint is integrity evidence, not authorization or a digital signature.

Raw binary lacks configuration and is not sufficient by itself to reproduce
behavior; keep the JSON packet with it. All controls are software quantities,
not hardware drive signals or electrical settings.

The companion binary comparison is read-only. It requires a compiled or
verified imported JSON packet, bounds the selected raw file to 1–128 aligned
words, re-verifies the packet, and reports exact bytes matched or the first
mismatching byte and instruction index. A length mismatch is reported
separately. It never interprets a raw file as configuration, changes the
editor, runs the simulator, authenticates origin, or operates hardware.
Changing source/options or importing another packet discards stale comparison
results; a new file selection cannot be overwritten by an older async result.

The verified configuration disclosure shows six scalar loop settings and all
22 address couplings as their stored JSON numeric representations (fractions,
bins and degrees, with zero-based binary address labels). It neither applies
the snapshot to the editor nor runs the model. It is cleared on packet reset
or failed import. All 22 calibration array positions are explicitly validated,
even unused addresses; sparse arrays cannot masquerade as complete calibration.

The finite phase scan previews each candidate's simulated detector power
without replacing the editor, current run, or verified packet. Only an explicit
Load best setting as draft action copies the selected source plus scan settings
and clears stale run/packet evidence. Simulation then requires a distinct Run
action. Editing or invalidating scan parameters discards stale preview results.
The displayed best setting means best among six tested phase choices, not a
globally calibrated solution or physical measurement.
