import { spawn } from "node:child_process";
import { Worker } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import { AppError } from "./agentaus.js";

export const maxArchive = 96 * 1024 * 1024;
export async function readUpload(req) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/zip")
    throw new AppError(415, "Choose a ZIP file.");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxArchive) throw new AppError(413, "ZIP exceeds 96 MiB.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
export async function analyzeArchive(bytes, known = {}) {
  const data = await new Promise((resolve, reject) => {
    const child = spawn(
      process.platform === "win32" ? "python" : "python3",
      [
        "-I",
        "-S",
        "-X",
        "utf8",
        fileURLToPath(new URL("./zip-reader.py", import.meta.url)),
      ],
      {
        stdio: ["pipe", "pipe", "ignore"],
        windowsHide: true,
        env: Object.fromEntries(
          ["PATH", "Path", "SystemRoot", "WINDIR", "LANG"]
            .filter((k) => process.env[k])
            .map((k) => [k, process.env[k]]),
        ),
      },
    );
    const chunks = [];
    let size = 0;
    const timer = setTimeout(() => child.kill(), 60000);
    child.on("error", () =>
      reject(
        new AppError(503, "Install Python 3.9 or later for local ZIP import."),
      ),
    );
    child.stdin.on("error", () => {});
    child.stdout.on("data", (part) => {
      size += part.length;
      if (size > 96 * 1024 * 1024) child.kill();
      else chunks.push(part);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0)
        return reject(
          new AppError(
            422,
            "Local archive analysis stopped at its resource limit.",
          ),
        );
      try {
        const result = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (result.error) throw Error(result.error);
        resolve(result);
      } catch (e) {
        reject(new AppError(422, e.message));
      }
    });
    child.stdin.write(JSON.stringify(known) + "\n");
    child.stdin.end(bytes);
  });
  data.files = await new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./atlas-worker.js", import.meta.url), {
      workerData: data.files,
      resourceLimits: { maxOldGenerationSizeMb: 384 },
      execArgv: [],
    });
    const timer = setTimeout(() => worker.terminate(), 60000);
    worker.once("message", resolve);
    worker.once("error", () =>
      reject(new AppError(422, "Static analysis exceeded its parser budget.")),
    );
    worker.once("exit", (code) => {
      clearTimeout(timer);
      if (code) reject(new AppError(422, "Static analysis stopped."));
    });
  });
  return data;
}
