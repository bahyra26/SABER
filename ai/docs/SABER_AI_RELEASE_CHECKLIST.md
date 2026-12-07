# SABER AI release checklist

Phase18 assessment: local technical workflow only. PASS never implies independent field validation, absence of hazards or legal permission to distribute data/weights. Criteria and future approval are separate from this completed engineering handoff.

| Stage | Status | Scope / blocker |
| --- | --- | --- |
| Local research | PASS | Existing local technical workflow only; no legal clearance, new training or model distribution implied. |
| Authorized internal MVP demonstration | PASS | Same-workstation local advisory demo verified; synthetic evidence, no marketplace persistence or wider distribution approval. |
| Frontend/backend integration | BLOCKED | 14 failing mock acceptance cases across the two handler-boundary issues; real adapter/backend unavailable. |
| Public MVP release | BLOCKED | Authorization, server recommendation policy, licensing, human and independent validation gates unresolved. |
| Commercial deployment | BLOCKED | All public blockers plus unresolved dataset, pretrained-weight and software compliance obligations. |

| Gate | Local evidence | Integration/public/commercial assessment |
| --- | --- | --- |
| AI functionality | PASS within existing five-class advisory scope | BLOCKED for unsupported scope detection and independently validated production quality |
| Model integrity | PASS: pinned V2 hash/shape/class order;29 model hashes preserved | PASS for artifact identity only; no model promotion |
| Browser compatibility | PASS: local Edge WebGPU and WASM | NOT_TESTED: Safari/Firefox/physical mobile/total memory; no universal compatibility claim |
| Dataset licensing | NOT_TESTED for blanket retention/use permission; existing registry retained | BLOCKED: mixed/unverified and noncommercial material sources |
| Pretrained weight licensing | NOT_TESTED for project-specific clearance | BLOCKED: derivative weights/export obligations unresolved |
| Software licensing | PASS for installed runtime MIT metadata evidence only | BLOCKED until applicable framework/project obligations and notices are reviewed |
| Authentication | PASS for invalid-session mock rejection only | BLOCKED: suitable listener and frontend adapter missing; real authentication NOT_TESTED |
| Listing ownership and binding | FAIL: mock cross-owner/replay/stale/duplicate cases | BLOCKED pending ticket A and authenticated RPC evidence |
| Server-side safety enforcement | PASS in shared pure rule tests; FAIL in newer recommendation action | BLOCKED pending ticket B; client output cannot clear safety |
| Moderation | Existing pure/mocked rules tested; real persistence NOT_TESTED | BLOCKED pending current policy/admin/buyer end-to-end validation |
| Recommendation authorization | FAIL for unsafe/nonpublic/stale-cache mock cases | BLOCKED; B6 favorable case is not blanket approval |
| Independent field validation | NOT_TESTED; no eligible fresh field cohort | BLOCKED for promotion/public quality claims |
| Human review | BLOCKED:3435 unique photos still pending | BLOCKED; no actual human/expert completion fabricated |

Production model/demo endpoints remain404. No experimental model may become active by public URL, client override, missing environment value or error fallback. Keep Phase12 OOD, Phase13 battery, earlier hazard/condition, unvalidated calibration and experimental decision policy inactive. No retraining, dataset download, export, deployment or activation was performed in Phase18.

To close release gates: backend resolves A/B with red regressions and actual authenticated tests; frontend wires approved adapter and preserves evidence; domain reviewers complete real annotations/recipe review; data owners establish rights and independent source/physical-group validation; release owner records a new explicit approval. Do not bypass gates with a demo badge, high confidence, favorable mock flag or old internal accuracy.

The existing legacy `materials` and newer SABER `listings` contracts are distinct. A successful old pure publication test does not secure the newer AI actions. The complete seller-login-to-authorized-buyer chain remains BLOCKED, not PASS.
