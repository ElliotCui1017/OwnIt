import { randomUUID } from "node:crypto";
import { AppError } from "./agentaus.js";
import { resolveRef } from "./atlas-structure.js";

export function atlasStore(db) {
  db.exec("PRAGMA foreign_keys=ON");
  db.exec(
    [
      "CREATE TABLE IF NOT EXISTS atlas_project(id TEXT PRIMARY KEY,name TEXT NOT NULL,current INTEGER NOT NULL)",
      "CREATE TABLE IF NOT EXISTS atlas_version(project TEXT REFERENCES atlas_project(id), rev INTEGER, archive TEXT, coverage TEXT, PRIMARY KEY(project,rev))",
      "CREATE TABLE IF NOT EXISTS atlas_omitted(project TEXT, rev INTEGER,path TEXT,reason TEXT,PRIMARY KEY(project,rev,path,reason))",
      "CREATE TABLE IF NOT EXISTS atlas_source(id INTEGER PRIMARY KEY, path TEXT, hash TEXT, body TEXT, role TEXT, syntax TEXT, symbols TEXT, refs TEXT, facts TEXT, UNIQUE(path,hash))",
      "CREATE TABLE IF NOT EXISTS atlas_member(project TEXT, rev INTEGER, path TEXT, source INTEGER REFERENCES atlas_source(id), PRIMARY KEY(project,rev,path), FOREIGN KEY(project,rev) REFERENCES atlas_version(project,rev))",
      "CREATE INDEX IF NOT EXISTS atlas_by_source ON atlas_member(source,project,rev)",
      "CREATE TABLE IF NOT EXISTS atlas_edge(project TEXT,rev INTEGER,src TEXT,dst TEXT,line INTEGER,symbol TEXT)",
      "CREATE INDEX IF NOT EXISTS atlas_out ON atlas_edge(project,rev,src)",
      "CREATE INDEX IF NOT EXISTS atlas_in ON atlas_edge(project,rev,dst)",
      'CREATE VIRTUAL TABLE IF NOT EXISTS atlas_fts USING fts5(path,title,body,source UNINDEXED,start UNINDEXED,end UNINDEXED,tokenize="porter unicode61")',
      "CREATE TABLE IF NOT EXISTS atlas_turn(id INTEGER PRIMARY KEY,project TEXT REFERENCES atlas_project(id),rev INTEGER,request TEXT, data TEXT,UNIQUE(project,request))",
      "CREATE INDEX IF NOT EXISTS atlas_thread ON atlas_turn(project,id DESC)",
      "CREATE TABLE IF NOT EXISTS atlas_dispatch(project TEXT REFERENCES atlas_project(id),request TEXT,phase TEXT,at TEXT,PRIMARY KEY(project,request,phase))",
      "CREATE TABLE IF NOT EXISTS atlas_route_cache(project TEXT REFERENCES atlas_project(id),rev INTEGER,digest TEXT,reply TEXT,PRIMARY KEY(project,rev,digest))",
      "CREATE TABLE IF NOT EXISTS atlas_prediction(project TEXT,turn INTEGER PRIMARY KEY REFERENCES atlas_turn(id),rev INTEGER,answer TEXT,record TEXT)",
      "CREATE TABLE IF NOT EXISTS atlas_note(id INTEGER PRIMARY KEY,project TEXT REFERENCES atlas_project(id),rev INTEGER,turn INTEGER REFERENCES atlas_turn(id),text TEXT,at TEXT)",
    ].join(";\n"),
  );
  const rows = (sql, ...params) => db.prepare(sql).all(...params);
  const one = (sql, ...params) => db.prepare(sql).get(...params);
  const run = (sql, ...params) => db.prepare(sql).run(...params);
  function project(id) {
    const p = one("SELECT * FROM atlas_project WHERE id=?", id);
    if (!p) throw new AppError(404, "Project unavailable.");
    return p;
  }
  function members(id, rev) {
    return rows(
      "SELECT m.path,s.hash,s.role,s.syntax,s.id FROM atlas_member m JOIN atlas_source s ON s.id=m.source WHERE project=? AND rev=? ORDER BY m.path",
      id,
      rev,
    );
  }
  function importVersion(id, name, data, base) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const existing = id && project(id);
      const current = existing?.current || 0;
      if (existing && base !== current)
        throw new AppError(
          409,
          "The project changed. Reopen its latest version.",
        );
      id ||= randomUUID();
      if (!existing)
        run("INSERT INTO atlas_project VALUES(?,?,?)", id, name, 0);
      const rev = current + 1;
      const last = one(
        "SELECT archive FROM atlas_version WHERE project=? AND rev=?",
        id,
        current,
      );
      if (last?.archive === data.archive) {
        db.exec("COMMIT");
        return id;
      }
      const prior = new Map(members(id, current).map((f) => [f.path, f.hash]));
      const paths = new Set(data.files.map((f) => f.path));
      const stats = {
        members: data.members,
        included: paths.size,
        excluded: data.excluded,
        parsed: 0,
        fallback: 0,
        text: 0,
        edges: 0,
        unresolved: 0,
        missing: [],
        reused: 0,
        changed: 0,
        added: 0,
        removed: [...prior.keys()].filter((p) => !paths.has(p)).length,
      };
      run(
        "INSERT INTO atlas_version VALUES(?,?,?,?)",
        id,
        rev,
        data.archive,
        "{}",
      );
      const addOmitted = db.prepare(
        "INSERT OR IGNORE INTO atlas_omitted VALUES(?,?,?,?)",
      );
      for (const [path, reason] of data.omitted || [])
        addOmitted.run(id, rev, path, reason);
      const insertPassage = db.prepare(
        "INSERT INTO atlas_fts(path,title,body,source,start,end) VALUES(?,?,?,?,?,?)",
      );
      const addMember = db.prepare("INSERT INTO atlas_member VALUES(?,?,?,?)");
      const addEdge = db.prepare("INSERT INTO atlas_edge VALUES(?,?,?,?,?,?)");
      for (const f of data.files) {
        let row = one(
          "SELECT id,syntax,refs FROM atlas_source WHERE path=? AND hash=?",
          f.path,
          f.hash,
        );
        if (!row) {
          if (typeof f.text !== "string") throw Error("Missing cached source");
          const source = Number(
            run(
              "INSERT INTO atlas_source(path,hash,body,role,syntax,symbols,refs,facts) VALUES(?,?,?,?,?,?,?,?)",
              f.path,
              f.hash,
              f.text,
              f.role,
              f.syntax,
              JSON.stringify(f.symbols),
              JSON.stringify(f.refs),
              JSON.stringify(f.facts || []),
            ).lastInsertRowid,
          );
          for (const part of f.passages)
            insertPassage.run(
              f.path,
              part.title,
              part.body,
              source,
              part.start,
              part.end,
            );
          row = { id: source, syntax: f.syntax, refs: JSON.stringify(f.refs) };
        }
        addMember.run(id, rev, f.path, row.id);
        if (prior.get(f.path) === f.hash) stats.reused++;
        else if (prior.has(f.path)) stats.changed++;
        else stats.added++;
        if (["babel", "python"].includes(row.syntax)) stats.parsed++;
        else if (row.syntax === "text-fallback") stats.fallback++;
        else stats.text++;
        const seen = new Set();
        for (const ref of JSON.parse(row.refs)) {
          const target = resolveRef(f.path, ref, paths);
          if (target && target !== f.path) {
            const key = JSON.stringify([target, ref[2], ref[1]]);
            if (seen.has(key)) continue;
            seen.add(key);
            addEdge.run(id, rev, f.path, target, ref[2], ref[1]);
            stats.edges++;
          } else if (!target) {
            stats.unresolved++;
            if (stats.missing.length < 12)
              stats.missing.push({
                path: f.path,
                line: ref[2],
                name: ref[0].slice(0, 140),
              });
          }
        }
      }
      run(
        "UPDATE atlas_version SET coverage=? WHERE project=? AND rev=?",
        JSON.stringify(stats),
        id,
        rev,
      );
      run("UPDATE atlas_project SET current=? WHERE id=?", rev, id);
      db.exec("COMMIT");
      return id;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  function passage(id, rev, path, line = 1, n = 18) {
    const s = one(
      "SELECT s.path,s.hash,s.role,s.body,s.facts FROM atlas_member m JOIN atlas_source s ON m.source=s.id WHERE project=? AND rev=? AND m.path=?",
      id,
      rev,
      path,
    );
    if (!s) return null;
    const lines = s.body.split("\n"),
      start = Math.max(1, Math.min(lines.length, line)),
      end = Math.min(lines.length, start + n - 1);
    // Never present a truncated line as an exact full-line citation.
    let text = lines.slice(start - 1, end).join("\n");
    let last = end;
    while (text.length > 3500 && last > start) {
      last--;
      text = lines.slice(start - 1, last).join("\n");
    }
    return {
      path,
      hash: s.hash,
      role: s.role,
      start,
      end: last,
      text: text.slice(0, 3500),
      partial: text.length > 3500,
      facts: JSON.parse(s.facts)
        .filter((f) => f[1] !== "predict" && f[0] >= start && f[0] <= last)
        .slice(0, 8),
    };
  }
  function links(id, rev, path) {
    return [
      ...rows(
        "SELECT src,dst,line,symbol FROM atlas_edge WHERE project=? AND rev=? AND src=? ORDER BY line LIMIT 30",
        id,
        rev,
        path,
      ),
      ...rows(
        "SELECT src,dst,line,symbol FROM atlas_edge WHERE project=? AND rev=? AND dst=? ORDER BY line LIMIT 30",
        id,
        rev,
        path,
      ),
    ];
  }
  function overview(id, rev) {
    const files = members(id, rev);
    const top = rows(
      "SELECT dst path,COUNT(DISTINCT src) users FROM atlas_edge WHERE project=? AND rev=? GROUP BY dst ORDER BY users DESC,path LIMIT 5",
      id,
      rev,
    );
    const main =
      files.find((f) => /^readme(\.|$)/i.test(f.path)) ||
      files.find((f) => f.role === "document");
    const manifest = files.find((f) => f.role === "manifest");
    const entry =
      manifest &&
      links(id, rev, manifest.path).find((e) => e.src === manifest.path)?.dst;
    const tested = files.find(
      (f) => f.role === "test" && /\.(py|[mc]?[jt]sx?)$/i.test(f.path),
    );
    const picks = [
      main?.path,
      manifest?.path,
      entry,
      top[0]?.path,
      tested?.path,
      files[0]?.path,
    ].filter(Boolean);
    const route = [];
    let cursor = entry || top[0]?.path;
    if (entry)
      route.push(links(id, rev, manifest.path).find((e) => e.dst === entry));
    const visited = new Set([manifest?.path, cursor]);
    for (let depth = 0; cursor && depth < 2; depth++) {
      const edge = links(id, rev, cursor).find(
        (e) => e.src === cursor && !visited.has(e.dst),
      );
      if (!edge) break;
      route.push(edge);
      visited.add(edge.dst);
      cursor = edge.dst;
    }
    return {
      top,
      route,
      cards: [...new Set(picks)].slice(0, 5).map((p) => passage(id, rev, p)),
      files: files.length,
    };
  }
  function find(id, rev, terms, path = null) {
    if (!terms.length) return [];
    const query = terms
      .map((t) => '"' + t.replaceAll('"', '""') + '"')
      .join(" OR ");
    const scope = path ? " AND m.path=?" : "";
    return rows(
      "SELECT f.path,f.title,f.start,f.end,f.body,s.role,bm25(atlas_fts,6,10,1) score FROM atlas_fts f JOIN atlas_member m ON m.source=f.source JOIN atlas_source s ON s.id=m.source WHERE atlas_fts MATCH ? AND m.project=? AND m.rev=?" +
        scope +
        " ORDER BY score LIMIT 70",
      query,
      id,
      rev,
      ...(path ? [path] : []),
    );
  }
  function versionTurns(id, rev, before = Number.MAX_SAFE_INTEGER, limit = 16) {
    return rows(
      "SELECT t.id,t.rev,t.data,p.answer,p.record FROM atlas_turn t LEFT JOIN atlas_prediction p ON p.turn=t.id WHERE t.project=? AND t.rev=? AND t.id<? ORDER BY t.id DESC LIMIT ?",
      id,
      rev,
      before,
      limit,
    )
      .reverse()
      .map(({ id, rev, data, answer, record }) => ({
        id,
        rev,
        ...JSON.parse(data),
        prediction: record ? { ...JSON.parse(record), answer } : null,
      }));
  }
  function thread(id, limit = 16) {
    return rows(
      "SELECT id,rev,data FROM atlas_turn WHERE project=? ORDER BY id DESC LIMIT ?",
      id,
      limit,
    )
      .reverse()
      .map(({ id, rev, data }) => ({ id, rev, ...JSON.parse(data) }));
  }
  function saveTurn(id, rev, request, data) {
    if (project(id).current !== rev)
      throw new AppError(409, "Version changed. Reopen this project.");
    const row = run(
      "INSERT INTO atlas_turn(project,rev,request,data) VALUES(?,?,?,?)",
      id,
      rev,
      request,
      JSON.stringify(data),
    );
    return { id: Number(row.lastInsertRowid), rev, ...data };
  }
  function notes(id, rev) {
    return rows(
      "SELECT n.id,n.rev,n.text,n.at,t.data FROM atlas_note n JOIN atlas_turn t ON t.id=n.turn WHERE n.project=? ORDER BY n.id DESC LIMIT 30",
      id,
    ).map(({ data, ...note }) => {
      const { refs } = JSON.parse(data);
      const anchors = refs.map((ref) => ({
        path: ref.path,
        start: ref.start,
        end: ref.end,
        hash: ref.hash,
        applies:
          one(
            "SELECT s.hash FROM atlas_member m JOIN atlas_source s ON s.id=m.source WHERE project=? AND rev=? AND m.path=?",
            id,
            rev,
            ref.path,
          )?.hash === ref.hash,
      }));
      return { ...note, anchors };
    });
  }
  function practice(id, rev, turn, answer) {
    const row = one(
      "SELECT data FROM atlas_turn WHERE project=? AND rev=? AND id=?",
      id,
      rev,
      turn,
    );
    if (!row) throw new AppError(404, "Reading unavailable.");
    const saved = one(
      "SELECT answer,record FROM atlas_prediction WHERE project=? AND turn=?",
      id,
      turn,
    );
    if (saved) return { ...JSON.parse(saved.record), answer: saved.answer };
    const current = JSON.parse(row.data);
    const relevant = [
      ...new Set([
        ...current.refs.filter((f) => f.role === "test").map((f) => f.path),
        ...current.edges.map((e) => e.src),
      ]),
    ];
    for (const path of relevant) {
      const s = one(
        "SELECT s.hash,s.body,s.facts FROM atlas_member m JOIN atlas_source s ON s.id=m.source WHERE m.project=? AND m.rev=? AND m.path=? AND s.role='test'",
        id,
        rev,
        path,
      );
      if (!s) continue;
      const fact = JSON.parse(s.facts).find(
        (f) => f[1] === "predict" && f[3].length <= 160,
      );
      if (!fact) continue;
      const [line, , expression, expected] = fact,
        lines = s.body.split("\n");
      const packet = {
        path,
        hash: s.hash,
        line,
        expression,
        context: lines
          .slice(Math.max(0, line - 5), line - 1)
          .join("\n")
          .slice(-900),
      };
      if (answer === undefined) return packet;
      if (typeof answer !== "string" || !answer.trim() || answer.length > 300)
        throw new AppError(400, "Enter a short predicted value.");
      const literal = JSON.parse(expected);
      const matches =
        answer.trim() === expected ||
        (typeof literal === "string" && answer.trim() === literal);
      const record = {
        ...packet,
        expected,
        matches,
        quote: lines[line - 1],
        at: new Date().toISOString(),
      };
      run(
        "INSERT INTO atlas_prediction VALUES(?,?,?,?,?)",
        id,
        turn,
        rev,
        answer,
        JSON.stringify(record),
      );
      return { ...record, answer };
    }
    return null;
  }
  function retained(id, rev) {
    if (rev <= 1) return [];
    const recent = rows(
      "SELECT id,rev,data FROM atlas_turn WHERE project=? AND rev<? ORDER BY id DESC LIMIT 30",
      id,
      rev,
    );
    const current = new Map(members(id, rev).map((f) => [f.path, f.hash]));
    return recent.map((row) => {
      const t = JSON.parse(row.data);
      const reusable = t.refs.every((r) => current.get(r.path) === r.hash);
      return {
        id: row.id,
        rev: row.rev,
        question: t.question,
        reusable,
        answer: t.steps?.[0]?.explanation || "",
        refs: t.refs.map((r) => ({
          path: r.path,
          start: r.start,
          unchanged: current.get(r.path) === r.hash,
        })),
      };
    });
  }
  return {
    project,
    members,
    importVersion,
    passage,
    links,
    overview,
    find,
    thread,
    versionTurns,
    retained,
    saveTurn,
    notes,
    practice,
    finishTurn: (id, rev, request, data) => {
      run(
        "UPDATE atlas_turn SET data=? WHERE project=? AND rev=? AND request=?",
        JSON.stringify(data),
        id,
        rev,
        request,
      );
      return one(
        "SELECT id FROM atlas_turn WHERE project=? AND request=?",
        id,
        request,
      ).id;
    },
    claim: (id, request, phase) =>
      run(
        "INSERT OR IGNORE INTO atlas_dispatch VALUES(?,?,?,?)",
        id,
        request,
        phase,
        new Date().toISOString(),
      ).changes === 1,
    route: (id, rev, digest) => {
      const row = one(
        "SELECT reply FROM atlas_route_cache WHERE project=? AND rev=? AND digest=?",
        id,
        rev,
        digest,
      );
      return row && JSON.parse(row.reply);
    },
    saveRoute: (id, rev, digest, reply) =>
      run(
        "INSERT OR REPLACE INTO atlas_route_cache VALUES(?,?,?,?)",
        id,
        rev,
        digest,
        JSON.stringify(reply),
      ),
    scope: (id, rev, offset) =>
      rows(
        "SELECT m.path,s.syntax status FROM atlas_member m JOIN atlas_source s ON s.id=m.source WHERE project=? AND rev=? UNION ALL SELECT path,reason status FROM atlas_omitted WHERE project=? AND rev=? ORDER BY path LIMIT 100 OFFSET ?",
        id,
        rev,
        id,
        rev,
        offset,
      ),
    list: () =>
      rows("SELECT id,name,current FROM atlas_project ORDER BY rowid DESC"),
    version: (id, rev) => {
      const v = one(
        "SELECT archive,coverage FROM atlas_version WHERE project=? AND rev=?",
        id,
        rev,
      );
      if (!v) throw new AppError(404, "Version unavailable.");
      return { archive: v.archive, coverage: JSON.parse(v.coverage) };
    },
    catalog: (id, rev) =>
      rows(
        "SELECT s.path,s.role,s.symbols FROM atlas_member m JOIN atlas_source s ON s.id=m.source WHERE project=? AND rev=? ORDER BY length(s.path),s.path",
        id,
        rev,
      ),
    previous: (id, request) => {
      const row = one(
        "SELECT id,rev,data FROM atlas_turn WHERE project=? AND request=?",
        id,
        request,
      );
      return row && { id: row.id, rev: row.rev, ...JSON.parse(row.data) };
    },
    note: (id, rev, turn, text) => {
      if (
        !one(
          "SELECT id FROM atlas_turn WHERE project=? AND rev=? AND id=?",
          id,
          rev,
          turn,
        )
      )
        throw new AppError(409, "Select a reading in this version.");
      run(
        "INSERT INTO atlas_note(project,rev,turn,text,at) VALUES(?,?,?,?,?)",
        id,
        rev,
        turn,
        text,
        new Date().toISOString(),
      );
    },
  };
}
