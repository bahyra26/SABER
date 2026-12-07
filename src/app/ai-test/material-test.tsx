"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { analyzeMaterial } from "@/lib/ai/browser";
import type { MaterialAnalysis } from "@/lib/ai";
import { DemoEvidence } from "./demo-evidence";

export function MaterialTest() {
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<string>();
  const [result, setResult] = useState<MaterialAnalysis>();
  const [status, setStatus] = useState<"loading" | "running">();
  const [error, setError] = useState("");

  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  async function classify() {
    if (!file || status) return;
    setResult(undefined);
    setError("");
    setStatus("loading");
    try {
      const analysis = await analyzeMaterial(file, () => setStatus("running"), new AbortController().signal);
      if (analysis.status === "error") setError(analysis.code === "invalid_image" ?
        "Could not read the image. Choose a valid JPEG, PNG or WebP." : "Local classification is unavailable. Check the model setup.");
      else setResult(analysis);
    } finally {
      setStatus(undefined);
    }
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-12 font-sans sm:px-8">
      <h1 className="text-3xl font-semibold tracking-tight">Material classification test</h1>
      <p className="mt-3 text-sm leading-6 text-zinc-700 dark:text-zinc-300">
        Experimental model. Results estimate material category only. Review uncertain predictions by
        hand and assess safety or suitability independently.
      </p>
      <div className="mt-8 space-y-4">
        <label htmlFor="material-photo" className="block text-sm font-medium">Material photo</label>
        <input
          id="material-photo"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="block max-w-full text-sm file:mr-3 file:rounded-lg file:border file:border-zinc-500 file:px-3 file:py-2"
          disabled={Boolean(status)}
          onChange={(event) => {
            const selected = event.target.files?.[0];
            setFile(selected);
            setPreview(selected && URL.createObjectURL(selected));
            setResult(undefined);
            setError("");
          }}
        />
        {preview && (
          <Image src={preview} alt="Selected material" unoptimized width={640} height={360}
            className="h-auto max-h-80 w-full rounded-xl bg-zinc-100 object-contain dark:bg-zinc-900" />
        )}
        <button
          type="button"
          disabled={!file || Boolean(status)}
          onClick={classify}
          className="rounded-full bg-foreground px-5 py-3 text-sm font-medium text-background disabled:opacity-50"
        >
          Run Classification
        </button>
        <p role="status" className="text-sm">
          {status === "loading" ? "Loading model…" : status === "running" ? "Classifying photo…" : ""}
        </p>
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
      </div>
      {result && result.status !== "error" && (
        <section aria-labelledby="prediction-title" aria-live="polite"
          className="mt-6 rounded-xl border border-zinc-300 p-5 dark:border-zinc-700">
          <h2 id="prediction-title" className="text-xl font-semibold capitalize">
            {result.predictedCategory}
          </h2>
          <p className="mt-1 text-sm">
            {(result.confidence * 100).toFixed(2)}% confidence
          </p>
          <p className="mt-1 text-sm">Raw model confidence; not a calibrated probability of correctness.</p>
          <dl aria-label="Category probabilities" className="my-4 space-y-2 text-sm">
            {result.scores.map(({ category: label, confidence }) => (
              <div key={label} className="flex items-center justify-between gap-4">
                <dt className="capitalize">{label}</dt>
                <dd><data value={confidence}>{(confidence * 100).toFixed(2)}%</data></dd>
              </div>
            ))}
          </dl>
          <p className="text-sm">{result.inferenceMs.toFixed(2)} ms · {result.provider.toUpperCase()}</p>
        </section>
      )}
      <DemoEvidence classification={result} />
    </main>
  );
}
