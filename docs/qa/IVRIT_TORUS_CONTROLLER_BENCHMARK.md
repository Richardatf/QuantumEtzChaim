# Ivrit Torus controller representation benchmark (private experiment)

Optical profile: **ivrit-torus-photonic-0.2**. This is a comparison of instruction representation and parser implementation, not a quantum or photonic hardware benchmark.

## Method

- 57 pre-defined/seeded programs, 3,185 commands; dual-loop interference, attenuation, delays, full address sweep and all 231 distinct pairs, plus seeded 8-, 32-, and 128-command workloads.
- Independent control plans describe address, phase, balanced coupling override and output tap. All four formats decode against the same address/phase/tap contract; they use the same adjustable address table and loop parameters.
- Hebrew source and compact ASCII both use one address symbol plus only non-default modifiers, without redundant whitespace. ASCII uses A–V, phase digit, asterisk for balanced, minus retain, plus release. Numeric JSON uses arrays [address,coupling,phaseDegrees,tap] including explicit fractions instead of field names. Packed binary uses an aligned two-byte instruction with 11 assigned bits. All representation sizes exclude shared profile, configuration, file headers and compression.
- Compare decoded numeric vectors and every optical trace field other than representation-specific source token. Reject malformed examples.
- Parser timing only: Node warm-up across entire corpus, nine rounds rotating and reversing format order, 24 corpus repetitions per sample; report median and range. No device, optical-process, execution or human speed claim.

## Results

**228 program runs agreed exactly** (57 × four encodings) and all 24 malformed examples were rejected. Maximum energy-conservation residual: 1.78e-15.

| Encoding            | Payload bytes | Unicode code points | Median parse µs/command | Range µs/command |
| ------------------- | ------------: | ------------------: | ----------------------: | ---------------: |
| Hebrew              |        17,442 |               8,721 |                   1.045 |      0.980–1.153 |
| Compact ASCII       |         8,721 |               8,721 |                   0.097 |      0.088–0.135 |
| Numeric JSON tuples |        78,472 |              78,472 |                   0.490 |      0.440–0.584 |
| Packed binary       |         6,370 |                 N/A |                   0.034 |      0.027–0.048 |

## Interpretation

- Hebrew used **77.8% fewer bytes** than the explicit JSON tuples. This is primarily the benefit of a compact shared control grammar, not evidence that Hebrew is uniquely efficient.
- Hebrew and compact ASCII required the same number of logical symbols for these matched programs. UTF-8 Hebrew required twice the bytes; packed binary was smaller still. The ASCII and binary parsers were faster on this implementation and host.
- Light does not travel faster based on the chosen source representation: all formats produced exactly the same numerical optical trace in the shared kernel.
- Hebrew may be a compelling readable control interface and culturally meaningful teaching tool. Whether skilled users author programs more accurately, remember them better or benefit from visual pairing is a human-factors hypothesis and requires a study.
- A physical hardware benchmark must separately evaluate actual phase-shifter voltages, calibrated couplings, timing, thermal drift, loss, measurement noise, power and controller latency; this benchmark did not exercise hardware.

## Reproduction

Run npm run benchmark:torus to print the complete JSON, measured samples and representative programs. The direct Node script with --verify-only omits timing; verification is covered by the test suite. Repeat timing on another host before comparing speed.

Runtime: Node v24.24.0, linux/x64; INTEL(R) XEON(R) PLATINUM 8573C. Corpus digest: 4c3d17abfe2801e2281033e6b4f2052b17bb967f0f70036559dc33f2fc91f662.
