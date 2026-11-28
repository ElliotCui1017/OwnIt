import { DatabaseSync, backup } from "node:sqlite";
import { mkdtempSync, linkSync, existsSync, unlinkSync, rmdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

function verify(db) {
  if (db.prepare("PRAGMA integrity_check").get().integrity_check !== "ok" ||
      db.prepare("PRAGMA foreign_key_check").get()) throw Error("Workspace integrity check failed.");
  if (db.prepare("SELECT id FROM sessions WHERE NOT json_valid(data) OR json_extract(data,'$.id') IS NOT id LIMIT 1").get())
    throw Error("Invalid saved session.");
}

export async function copyWorkspace(source,target) {
  target=resolve(target);
  if (existsSync(target)) throw Error("Choose a new destination file. An existing workspace cannot be overwritten.");
  const db=new DatabaseSync(source,{readOnly:true});
  let temp, file;
  try {
    temp=mkdtempSync(join(dirname(target),".ownit-copy-"));
    file=join(temp,"snapshot");
    await backup(db,file);
    const snapshot=new DatabaseSync(file,{readOnly:true});
    try {verify(snapshot);} finally {snapshot.close();}
    linkSync(file,target);
  } finally {
    db.close();
    if (file && existsSync(file)) unlinkSync(file);
    if (temp) rmdirSync(temp);
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const [action,source,target]=process.argv.slice(2);
  if (!["backup","restore"].includes(action) || !source || !target)
    throw Error("Usage: node scripts/workspace-copy.js backup|restore SOURCE NEW_DESTINATION");
  await copyWorkspace(source,target);
  console.log("Verified workspace saved to",resolve(target));
}
