import { createHash } from "node:crypto";
import { AppError } from "./agentaus.js";
import { matchesContract } from "./contracts.js";
import { isLanguage } from "../public/languages.js";
import { analyzeArchive, readUpload } from "./atlas-import.js";
import { atlasStore } from "./atlas-store.js";
import { tutorTurn } from "./atlas-tutor.js";

export function atlasApi(
  db,
  { busy, draining, payload, gate, runtime, device, headers },
) {
  const store = atlasStore(db);
  return async function handle(path, req, res, json) {
    const match = path.match(
      /^\/api\/library(?:\/([a-f0-9-]{36}))?(?:\/(upload|ask|notes|practice))?$/,
    );
    if (!match) throw new AppError(404, "Unknown project route.");
    const [, id, action] = match;
    const p = id ? store.project(id) : null;
    if (req.method === "GET" && !action) {
      if (!id)
        return json(
          200,
          req.url.includes("?settings=1")
            ? { projects: store.list(), device: device?.name || null }
            : store.list(),
        );
      const params = new URL(req.url, "http://localhost").searchParams;
      const rev = Number(params.get("version") || p.current);
      const version = store.version(id, rev);
      if (params.has("practice"))
        return json(200, {
          practice: store.practice(id, rev, Number(params.get("practice"))),
        });
      if (params.has("scope"))
        return json(
          200,
          store.scope(
            id,
            rev,
            Math.max(0, Number.parseInt(params.get("scope"), 10) || 0),
          ),
        );
      const before = Number(params.get("before") || Number.MAX_SAFE_INTEGER);
      return json(200, {
        ...p,
        rev,
        ...version,
        overview: store.overview(id, rev),
        turns: store.versionTurns(id, rev, before, 30),
        retained: store.retained(id, rev),
        notes: store.notes(id, rev),
        configured: runtime.available(),
        device: device?.name || null,
      });
    }
    if (
      req.method !== "POST" ||
      req.headers.origin !== "http://" + req.headers.host
    )
      throw new AppError(403, "Use the local project workspace.");
    if (draining()) throw new AppError(503, "A release switch is in progress.");
    const lock = action === "upload" ? "library-upload" : "library-" + id;
    if (busy.has(lock))
      throw new AppError(409, "Another project request is still running.");
    busy.add(lock);
    try {
      if (action === "upload") {
        const name =
          decodeURIComponent(req.headers["x-project-name"] || "Project")
            .replace(/[\x00-\x1f]/g, "")
            .trim()
            .slice(0, 96) || "Project";
        const base = p ? Number(req.headers["x-project-version"]) : 0;
        if (p && base !== p.current)
          throw new AppError(
            409,
            "Reopen the latest project before uploading a revision.",
          );
        const known = p
          ? Object.fromEntries(
              store.members(id, base).map((f) => [f.path, f.hash]),
            )
          : {};
        const data = await analyzeArchive(await readUpload(req), known);
        return json(201, { id: store.importVersion(id, name, data, base) });
      }
      if (!p) throw new AppError(404, "Choose a project.");
      const input = await payload(req);
      if (input.rev !== p.current)
        throw new AppError(409, "Reopen the latest project to continue.");
      if (action === "practice")
        return json(200, {
          practice: store.practice(id, p.current, input.turn, input.answer),
        });
      if (action === "notes") {
        if (
          typeof input.text !== "string" ||
          !input.text.trim() ||
          input.text.length > 3500
        )
          throw new AppError(400, "Write a short note first.");
        store.note(id, p.current, input.turn, input.text.trim());
        return json(201, { notes: store.notes(id, p.current) });
      }
      if (action !== "ask") throw new AppError(404, "Choose a tutor action.");
      if (!/^[a-f0-9-]{36}$/.test(input.request || ""))
        throw new AppError(400, "A request ID is required.");
      const previous = store.previous(id, input.request);
      if (previous) return json(200, previous);
      const language = req.headers["x-ownit-learning-language"] || "en";
      if (!isLanguage(language))
        throw new AppError(400, "Unsupported learning language.");
      const engine = input.engine === "device" ? device : runtime;
      if (!engine)
        throw new AppError(503, "The on-device tutor is unavailable.");
      const usage = [];
      const ask = async (instructions, data, schema, observe, lang) => {
        if (!engine.available())
          throw new AppError(503, "Configure Agentaus to use model tutoring.");
        const routing = Boolean(schema.properties.paths);
        const digest = createHash("sha256")
          .update(JSON.stringify([engine.name, instructions, data, lang]))
          .digest("hex");
        const cached = routing && store.route(id, p.current, digest);
        if (cached) return cached;
        if (!engine.local) {
          if (req.headers["x-ownit-preview"] !== "1")
            throw new AppError(428, "Open the exact sharing preview first.");
          await gate.authorize(res, data, schema, headers, null, lang);
        }
        if (res.destroyed || store.project(id).current !== p.current)
          throw new AppError(409, "Project or preview changed.");
        if (!store.claim(id, input.request, routing ? "route" : "answer"))
          throw new AppError(
            409,
            "This model request was already dispatched. Review the project before submitting another.",
          );
        const reply = await engine.complete(
          instructions,
          data,
          schema,
          observe,
          lang,
        );
        if (routing && matchesContract(reply, schema))
          store.saveRoute(id, p.current, digest, reply);
        return reply;
      };
      let saved = false;
      const remember = (data) => {
        store.saveTurn(id, p.current, input.request, {
          ...data,
          usage: [...usage],
        });
        saved = true;
      };
      const turn = await tutorTurn(
        store,
        id,
        p.current,
        input,
        ask,
        language,
        (row) =>
          usage.push({ model: row.model, tokens: row.tokens, ms: row.ms }),
        remember,
      );
      if (turn.steps) turn.engine = engine.name;
      if (store.project(id).current !== p.current)
        throw new AppError(
          409,
          "The version changed. Reopen the saved reading.",
        );
      if (!saved)
        return json(
          200,
          store.saveTurn(id, p.current, input.request, { ...turn, usage }),
        );
      const turnId = store.finishTurn(id, p.current, input.request, {
        ...turn,
        usage,
      });
      return json(200, { ...turn, id: turnId, rev: p.current, usage });
    } finally {
      busy.delete(lock);
    }
  };
}
