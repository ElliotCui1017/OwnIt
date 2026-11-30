import { parentPort, workerData } from "node:worker_threads";
import { structure, passages } from "./atlas-structure.js";
const files = workerData;
let n = 0;
for (const file of files) {
  if (file.text === undefined) continue;
  structure(file);
  file.passages = passages(file);
  n += file.passages.length;
  if (n > 75000) throw Error("Too many passages for one archive.");
}
parentPort.postMessage(files);
