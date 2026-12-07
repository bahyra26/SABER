import fs from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const write = fs.writeFileSync;
const prefix = "ai/experiments/phase17-integration-v1/";
const allowed = new Set(["example_analysis.json", "example_client_onnx.json"]);
fs.writeFileSync = (target, ...args) => {
  if (typeof target === "string" && target.startsWith(prefix)) {
    const name = target.slice(prefix.length);
    if (!allowed.has(name)) throw new Error("Unexpected write to protected Phase 17 evidence.");
    return write(`ai/experiments/phase18-final-validation-v1/${name}`, ...args);
  }
  return write(target, ...args);
};
await import(pathToFileURL(resolve(process.argv[2])).href);
