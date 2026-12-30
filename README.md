# ClaimTrace | Software-test evidence desk

A local, auditable triage tool for software test reports. It separates the model's candidate from a narrowly scoped deterministic check and exports a reviewable CSV. All examples here are original fictional test notes, not real company or production records.

## Why

A reviewer may ask whether a particular component change actually improved a specified metric in a given test environment. An extraction model may nominate a sentence from the wrong environment, a different component or a preliminary result. ClaimTrace keeps the full source text, exact candidate span, model's original extraction, proposed label, and validation reason together.

- **SUPPORT / CONTRADICT**: a provisional match within a deliberately restricted statement grammar.
- **HOLD**: missing candidate, scope mismatch, ambiguous or complex context; requires a human reviewer.
- Every label, including SUPPORT, is a review aid only. It is not automatic evidence of real test success.

## Actual run

- Model: XHToken/Spark-X2.6-1.7B-GGUF, revision `547ea7e236a6021ff027eab8e393f1bc38b6de81`, Q4_K_M, 1,768,720,512 bytes, SHA-256 `7abd9859c10924be3c583945456fa9b25d0569484876105a7b7376f7938fffb7`.
- SparkACEHarness commit `c0a82c0daec68be692b8feb52cf0c1d5a4240a30`: actual unchanged `verifyModelFile`, `createEdgeModelGateway` and `deliverableProblem`. Spark is invoked via the edge gateway over loopback; the Harness checks the written CSV. This is a custom runner using these Harness components, not a claim to have run its full desktop agent or structured-skill executor.
- llama.cpp official b13812 (e5a20b0c0), Linux x86_64 CPU-only, 8 threads, 2048 context, 1 slot, reasoning disabled, temperature 0, JSON-schema outputs. Node.js 24.24.0. Local inference on the test machine rather than a remote model API.
- No paid model/API, remote inference, private information, proprietary datasets or bundled model weight.

## Walkthrough

1. A reviewer specifies a component, applied change, environment, metric, expected direction, and short test excerpt. The local model nominates a numbered source sentence plus the direction.
2. The scope gate resolves that sentence against the exact original text. It checks the component/change/environment, explicit metric-direction grammar, and context qualifiers. It does not promote absent or invalid model candidates. Complex clauses go to HOLD.
3. It writes a CSV with the claim, source, model extraction, candidate quote, exact character offsets, label, reason and elapsed request time. The Harness checks the actual deliverable. A separate Python verifier reopens the CSV and checks all input IDs, source strings, offsets, raw model JSON, results and gold labels.

Example A05:
- Claim: Cache Epsilon enabled in staging increased throughput.
- Fictional source: "Cache Epsilon enabled in staging increased throughput in a preliminary test. The final run contradicted it."
- Spark nominated sentence 1 and direction increased (ungated SUPPORT).
- The gate marked HOLD for conflicting context, preserving its exact source span instead of silently dropping the model's nomination.

## Recorded evaluation

All 14 new fictional fixtures were frozen and acceptance criteria recorded before executing; the gold labels were withheld from the model. No real-world claims, user testing or generalization beyond this screen.

| Metric | Ungated model-derived labels | Scope-gated |
|---|---:|---:|
| Correct on 14 fixtures | 7 | 14 |
| False SUPPORT | 7 | 0 |
| True SUPPORT retained | 4/4 | 4/4 |
| HOLD / review | 0 | 7 |

The gate also preserved 3 correct CONTRADICT labels. Independent CSV readback verified 14 rows and exact spans; no model requests failed. Median per-request elapsed time 1.470 seconds, total 22.344 seconds; these times exclude startup, download, and manual review. This is not a speed comparison with human review.

**Observed limitations:** the unguarded extractor misread scope or qualifiers on seven cases, including prior work, preliminary tests, changed systems and different metrics. The scope gate intentionally accepts only a simple literal statement grammar and has a finite list of context-risk words. It cannot validate arbitrary natural-language reports, hidden errors, experimental design, contradictory evidence across documents, or unanticipated negations. A more complex source can still be mislabeled. Human review is required; do not use automated labels to approve deployments.

## Reproduce (Linux CPU)

Prerequisites: Node 24.11+, Python 3, curl, tar, sufficient disk and memory. Review dependency code and hashes before running. Model download is about 1.77 GB; obtain explicit approval before any download. No installed system service required.

1. Download the official Harness source archive for the pinned commit from [SparkACEHarness](https://github.com/XHToken/spark-ace-harness), extract to `harness/` with `tar --strip-components=1`. Get fflate 0.8.3, verify npm SHA-512 integrity `sha512-tbZNuJrLwGUp3zshBtdy4W+ORxZuIh8a5ilyIEQDC5rY1f3U20JMry0Ll3WBzU58EZKsEuJFXhb5gwv8CsPvgA==`, extract to `harness/packages/core/node_modules/fflate/`. The three direct Harness components require no further npm dependencies.
2. Obtain the pinned model from [official model repository](https://huggingface.co/XHToken/Spark-X2.6-1.7B-GGUF), file `Spark-X2.6-1.7B-Q4_K_M.gguf`, save as `spark.gguf`. Verify expected size and SHA-256 above. Get [llama.cpp b13812](https://github.com/ggml-org/llama.cpp/releases/tag/b13812), CPU Linux archive `llama-b13812-bin-ubuntu-x64.tar.gz` (SHA-256 `1c5227b7de7c0c3847904643ca5249c681ded8464d1c82c4f0285706f7666112`).
3. Start the service on loopback only with a fresh ephemeral local key; don't share the key or expose the service publicly.
   ```sh
   export LOCAL_SPARK_KEY=$(python -c 'import secrets;print(secrets.token_hex(24))')
   llama-server -m spark.gguf --host 127.0.0.1 --port 9847 --alias spark-local -t 8 -c 2048 -np 1 -ngl 0 --reasoning off --no-webui --no-ui-mcp-proxy --api-key "$LOCAL_SPARK_KEY"
   ```
   Wait for /health to report ok. In a separate shell in the same local environment with the same key, run `node run-software.mjs`, then `python verify-software.py`.
4. Open `software-review/claimtrace-review.csv` and the illustrated walkthrough. The bundled outputs are recorded from the documented session; a rerun on different hardware may differ. Keep rerun outputs separate.

## Sources and contributor disclosure

SparkACEHarness and Spark weights are Apache 2.0 licensed; llama.cpp and fflate are MIT. No upstream code or model weights are redistributed in this bundle. Human entrant authorized testing and, if submitted, publication. OpenAI's AI assistant devised, implemented, authored the fictional input, executed, evaluated and drafted documentation. No human usage evaluation is claimed. No personal identity or private background is included in the materials.
