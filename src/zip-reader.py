"""Read member bytes only. Never extract, import, or use project paths on the host."""
import ast
import hashlib
import io
import json
import re
import stat
import struct
import sys
import unicodedata
import zipfile
from collections import Counter

MIB = 1024 * 1024
MAX_ZIP = 96 * MIB
EXCLUDED = set("node_modules vendor vendors dist build target coverage __pycache__ venv env bin/obj __macosx site-packages pods packages-cache out .git .svn .hg .local .next .venv".split())
TEXT = set("js jsx cjs mjs ts tsx mts cts py pyi md mdx rst txt json toml yaml yml html htm css scss go rs java kt kts cs c cpp h hpp rb php sh bash swift sql vue svelte xml dart lua scala gradle mod sum".split())
PRIVATE = re.compile(r"(^|[._-])(credentials?|secrets?|private|passwords?|tokens?|keystore|keychain)([._-]|$)|^id_(rsa|ed25519|ecdsa)|\.env($|\.)|^\.env|^\.npmrc$|^\.pypirc$|^\.netrc$|\.(pem|key|pfx|p12|sqlite3?|db)$", re.I)
SECRET = re.compile(r"-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|\b(?:sk-[\w-]{20,}|gh[pousr]_[A-Za-z0-9]{24,}|github_pat_[A-Za-z0-9_]{24,}|AKIA[A-Z0-9]{16}|AIza[\w-]{35})|(?:password|passwd|api[_-]?key|access[_-]?token|client[_-]?secret|auth[_-]?token|secret[_-]?key)\s*['\"]?\s*[:=]\s*['\"]?[\w+/=.-]{10,}|://[^/\s:@]+:[^/\s@]+@", re.I)


CODE_EXT = set("js jsx cjs mjs ts tsx mts cts py pyi java kt cs cpp c go rs rb php swift scala".split())
# Unquoted identifiers in code can refer to variables and functions. Keep scanning
# literal assignments, known token formats, private keys and URLs in all sources.
CODE_SECRET = re.compile(SECRET.pattern.replace(r"[:=]\s*['\"]?", r"[:=]\s*['\"]"), re.I)


def python_structure(source, is_test=False):
    root = ast.parse(source)
    symbols, refs, facts = [], [], []
    for n in ast.walk(root):
        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            symbols.append([n.name, n.lineno, n.end_lineno])
        elif isinstance(n, ast.ImportFrom):
            module = "." * n.level + (n.module or "")
            refs.extend([module, a.name, n.lineno] for a in n.names)
        elif isinstance(n, ast.Import):
            refs.extend([a.name, "", n.lineno] for a in n.names)
        if len(facts) < 1500:
            if is_test and isinstance(n, ast.Assert) and isinstance(n.test, ast.Compare) and len(n.test.ops) == 1 and isinstance(n.test.ops[0], ast.Eq):
                expected = n.test.comparators[0]
                if isinstance(expected, ast.Constant) and isinstance(expected.value, (str, int, float, bool, type(None))):
                    facts.append([n.lineno, "predict", ast.unparse(n.test.left)[:170], json.dumps(expected.value, ensure_ascii=False)])
            if isinstance(n, ast.If) and n.body and isinstance(n.body[0], (ast.Return, ast.Raise)):
                first = n.body[0]
                result = first.value if isinstance(first, ast.Return) else first.exc
                facts.append([n.lineno, "if", ast.unparse(n.test)[:170], "return" if isinstance(first, ast.Return) else "throw", ast.unparse(result)[:170] if result else "None"])
            elif isinstance(n, ast.Return) and n.value:
                facts.append([n.lineno, "return", ast.unparse(n.value)[:170]])
            elif isinstance(n, ast.For):
                facts.append([n.lineno, "each", ast.unparse(n.iter)[:170], ast.unparse(n.target)[:170]])
    return symbols[:1000], refs[:1000], sorted(facts)


def read_archive(raw, known):
    # Bound the directory before ZipFile allocates one object per member.
    tail = raw.rfind(b"PK\x05\x06", max(0, len(raw) - 65557))
    if tail < 0 or tail + 22 > len(raw):
        raise ValueError("Incomplete ZIP directory.")
    disk, directory_disk, on_disk, members, size, offset, comment = struct.unpack_from("<4H2IH", raw, tail + 4)
    if disk or directory_disk or members != on_disk or size > 5*MIB or members > 30000 or tail + 22 + comment != len(raw) or offset + size != tail:
        raise ValueError("Split, ZIP64, or oversized ZIP directory.")
    pos = offset
    for _ in range(members):
        if raw[pos:pos+4] != b"PK\x01\x02" or pos + 46 > tail:
            raise ValueError("Invalid ZIP directory.")
        pos += 46 + sum(struct.unpack_from("<3H", raw, pos+28))
    if pos != tail:
        raise ValueError("Invalid ZIP member count.")
    counts, files, seen, omitted = Counter(), [], set(), []
    def skip(path, reason):
        counts[reason] += 1
        omitted.append(["(sensitive name)" if SECRET.search(path) else path, reason])
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        entries = archive.infolist()
        paths = []
        for item in entries:
            name = item.orig_filename.replace("\\", "/").rstrip("/")
            parts = name.split("/")
            if len(parts) > 48 or len(name) > 640 or any(not p or p in (".", "..") or ":" in p or any(ord(c) < 32 or ord(c) == 127 for c in p) for p in parts):
                raise ValueError("ZIP contains an unsafe member path.")
            key = unicodedata.normalize("NFC", name).casefold()
            if key in seen:
                raise ValueError("ZIP contains ambiguous duplicate names.")
            seen.add(key)
            if not item.is_dir():
                paths.append((item, parts))
        wrapped = paths and all(len(parts) > 1 and parts[0] == paths[0][1][0] for _, parts in paths)
        total = 0
        for item, parts in paths:
            original = [p.lower() for p in parts]
            path = "/".join(parts[1:] if wrapped else parts)
            leaf = original[-1]
            ext = leaf.rsplit(".", 1)[-1]
            mode = stat.S_IFMT(item.external_attr >> 16)
            if mode not in (0, stat.S_IFREG) or item.flag_bits & 1 or item.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
                skip(path, "special")
            elif any(p.startswith(".") or p in EXCLUDED or p in ("obj",) or PRIVATE.search(p) for p in original) or leaf.startswith(("appsettings.", "config.local", "config.production", "settings.local")):
                skip(path, "private_or_generated")
            elif leaf.endswith((".min.js", ".min.css", ".lock", "-lock.json", ".map")) or (ext not in TEXT and leaf not in ("readme", "makefile", "dockerfile", "license")):
                skip(path, "non_source")
            elif item.file_size > 640*1024 or item.file_size > max(256*1024, 160*item.compress_size):
                skip(path, "size")
            else:
                total += item.file_size
                if total > 32*MIB or len(files) >= 6000:
                    raise ValueError("Project exceeds the 32 MiB or 6,000 eligible file analysis budget.")
                with archive.open(item) as member:
                    data = member.read(640*1024+1)
                if len(data) != item.file_size:
                    raise ValueError("Invalid expanded member length.")
                try:
                    source = data.decode("utf-8-sig")
                except UnicodeError:
                    skip(path, "encoding")
                    continue
                if "\0" in source or (CODE_SECRET if ext in CODE_EXT else SECRET).search(source) or SECRET.search(path):
                    skip(path, "sensitive_or_binary")
                    continue
                digest = hashlib.sha256(data).hexdigest()
                file = dict(path=path, hash=digest)
                if known.get(path) != digest:
                    file["text"] = source.replace("\r\n", "\n").replace("\r", "\n")
                    if ext in ("py", "pyi"):
                        try:
                            file["symbols"], file["refs"], file["facts"] = python_structure(file["text"], any("test" in p or "spec" in p for p in parts))
                            file["syntax"] = "python"
                        except (ValueError, SyntaxError, RecursionError):
                            file["syntax"] = "text-fallback"
                files.append(file)
    if not files:
        raise ValueError("No eligible project text in this ZIP.")
    return dict(files=files, omitted=omitted, excluded=counts, members=len(paths), archive=hashlib.sha256(raw).hexdigest())


if __name__ == "__main__":
    try:
        known = json.loads(sys.stdin.buffer.readline(8*MIB))
        raw = sys.stdin.buffer.read(MAX_ZIP+1)
        if len(raw) > MAX_ZIP:
            raise ValueError("ZIP exceeds 96 MiB.")
        result = read_archive(raw, known)
        print(json.dumps(result, ensure_ascii=False, separators=(",", ":")))
    except Exception as error:
        # Third-party exceptions can contain untrusted filenames or bytes.
        print(json.dumps({"error": str(error) if type(error) is ValueError and error.__traceback__.tb_next and error.__traceback__.tb_next.tb_frame.f_code.co_name == "read_archive" else "Could not safely read this ZIP."}))
