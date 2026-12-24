#!/usr/bin/env node
import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);

// scripts/import-to-postman.mjs
import { realpathSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

// scripts/lib/postman-api.mjs
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

// node_modules/fflate/esm/index.mjs
import { createRequire } from "module";
var require2 = createRequire("/");
var _a;
var Worker;
var isMarkedAsUntransferable;
try {
  _a = require2("worker_threads"), Worker = _a.Worker, isMarkedAsUntransferable = _a.isMarkedAsUntransferable;
} catch (e) {
}
var u8 = Uint8Array;
var u16 = Uint16Array;
var i32 = Int32Array;
var fleb = new u8([
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  1,
  1,
  1,
  1,
  2,
  2,
  2,
  2,
  3,
  3,
  3,
  3,
  4,
  4,
  4,
  4,
  5,
  5,
  5,
  5,
  0,
  /* unused */
  0,
  0,
  /* impossible */
  0
]);
var fdeb = new u8([
  0,
  0,
  0,
  0,
  1,
  1,
  2,
  2,
  3,
  3,
  4,
  4,
  5,
  5,
  6,
  6,
  7,
  7,
  8,
  8,
  9,
  9,
  10,
  10,
  11,
  11,
  12,
  12,
  13,
  13,
  /* unused */
  0,
  0
]);
var clim = new u8([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);
var freb = function(eb, start) {
  var b = new u16(31);
  for (var i = 0; i < 31; ++i) {
    b[i] = start += 1 << eb[i - 1];
  }
  var r = new i32(b[30]);
  for (var i = 1; i < 30; ++i) {
    for (var j = b[i]; j < b[i + 1]; ++j) {
      r[j] = j - b[i] << 5 | i;
    }
  }
  return { b, r };
};
var _a = freb(fleb, 2);
var fl = _a.b;
var revfl = _a.r;
fl[28] = 258, revfl[258] = 28;
var _b = freb(fdeb, 0);
var fd = _b.b;
var revfd = _b.r;
var rev = new u16(32768);
for (i = 0; i < 32768; ++i) {
  x = (i & 43690) >> 1 | (i & 21845) << 1;
  x = (x & 52428) >> 2 | (x & 13107) << 2;
  x = (x & 61680) >> 4 | (x & 3855) << 4;
  rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
}
var x;
var i;
var hMap = (function(cd, mb, r) {
  var s = cd.length;
  var i = 0;
  var l = new u16(mb);
  for (; i < s; ++i) {
    if (cd[i])
      ++l[cd[i] - 1];
  }
  var le = new u16(mb);
  for (i = 1; i < mb; ++i) {
    le[i] = le[i - 1] + l[i - 1] << 1;
  }
  var co;
  if (r) {
    co = new u16(1 << mb);
    var rvb = 15 - mb;
    for (i = 0; i < s; ++i) {
      if (cd[i]) {
        var sv = i << 4 | cd[i];
        var r_1 = mb - cd[i];
        var v = le[cd[i] - 1]++ << r_1;
        for (var m = v | (1 << r_1) - 1; v <= m; ++v) {
          co[rev[v] >> rvb] = sv;
        }
      }
    }
  } else {
    co = new u16(s);
    for (i = 0; i < s; ++i) {
      if (cd[i]) {
        co[i] = rev[le[cd[i] - 1]++] >> 15 - cd[i];
      }
    }
  }
  return co;
});
var flt = new u8(288);
for (i = 0; i < 144; ++i)
  flt[i] = 8;
var i;
for (i = 144; i < 256; ++i)
  flt[i] = 9;
var i;
for (i = 256; i < 280; ++i)
  flt[i] = 7;
var i;
for (i = 280; i < 288; ++i)
  flt[i] = 8;
var i;
var fdt = new u8(32);
for (i = 0; i < 32; ++i)
  fdt[i] = 5;
var i;
var flrm = /* @__PURE__ */ hMap(flt, 9, 1);
var fdrm = /* @__PURE__ */ hMap(fdt, 5, 1);
var max = function(a) {
  var m = a[0];
  for (var i = 1; i < a.length; ++i) {
    if (a[i] > m)
      m = a[i];
  }
  return m;
};
var bits = function(d, p, m) {
  var o = p / 8 | 0;
  return (d[o] | d[o + 1] << 8) >> (p & 7) & m;
};
var bits16 = function(d, p) {
  var o = p / 8 | 0;
  return (d[o] | d[o + 1] << 8 | d[o + 2] << 16) >> (p & 7);
};
var shft = function(p) {
  return (p + 7) / 8 | 0;
};
var slc = function(v, s, e) {
  if (s == null || s < 0)
    s = 0;
  if (e == null || e > v.length)
    e = v.length;
  return new u8(v.subarray(s, e));
};
var ec = [
  "unexpected EOF",
  "invalid block type",
  "invalid length/literal",
  "invalid distance",
  "stream finished",
  "no stream handler",
  ,
  // determined by compression function
  "no callback",
  "invalid UTF-8 data",
  "extra field too long",
  "date not in range 1980-2099",
  "filename too long",
  "stream finishing",
  "invalid zip data"
  // determined by unknown compression method
];
var err = function(ind, msg, nt) {
  var e = new Error(msg || ec[ind]);
  e.code = ind;
  if (Error.captureStackTrace)
    Error.captureStackTrace(e, err);
  if (!nt)
    throw e;
  return e;
};
var inflt = function(dat, st, buf, dict) {
  var sl = dat.length, dl = dict ? dict.length : 0;
  if (!sl || st.f && !st.l)
    return buf || new u8(0);
  var noBuf = !buf;
  var resize = noBuf || st.i != 2;
  var noSt = st.i;
  if (noBuf)
    buf = new u8(sl * 3);
  var cbuf = function(l2) {
    var bl = buf.length;
    if (l2 > bl) {
      var nbuf = new u8(Math.max(bl * 2, l2));
      nbuf.set(buf);
      buf = nbuf;
    }
  };
  var final = st.f || 0, pos = st.p || 0, bt = st.b || 0, lm = st.l, dm = st.d, lbt = st.m, dbt = st.n;
  var tbts = sl * 8;
  do {
    if (!lm) {
      final = bits(dat, pos, 1);
      var type = bits(dat, pos + 1, 3);
      pos += 3;
      if (!type) {
        var s = shft(pos) + 4, l = dat[s - 4] | dat[s - 3] << 8, t = s + l;
        if (t > sl) {
          if (noSt)
            err(0);
          break;
        }
        if (resize)
          cbuf(bt + l);
        buf.set(dat.subarray(s, t), bt);
        st.b = bt += l, st.p = pos = t * 8, st.f = final;
        continue;
      } else if (type == 1)
        lm = flrm, dm = fdrm, lbt = 9, dbt = 5;
      else if (type == 2) {
        var hLit = bits(dat, pos, 31) + 257, hcLen = bits(dat, pos + 10, 15) + 4;
        var tl = hLit + bits(dat, pos + 5, 31) + 1;
        pos += 14;
        var ldt = new u8(tl);
        var clt = new u8(19);
        for (var i = 0; i < hcLen; ++i) {
          clt[clim[i]] = bits(dat, pos + i * 3, 7);
        }
        pos += hcLen * 3;
        var clb = max(clt), clbmsk = (1 << clb) - 1;
        var clm = hMap(clt, clb, 1);
        for (var i = 0; i < tl; ) {
          var r = clm[bits(dat, pos, clbmsk)];
          pos += r & 15;
          var s = r >> 4;
          if (s < 16) {
            ldt[i++] = s;
          } else {
            var c = 0, n = 0;
            if (s == 16)
              n = 3 + bits(dat, pos, 3), pos += 2, c = ldt[i - 1];
            else if (s == 17)
              n = 3 + bits(dat, pos, 7), pos += 3;
            else if (s == 18)
              n = 11 + bits(dat, pos, 127), pos += 7;
            while (n--)
              ldt[i++] = c;
          }
        }
        var lt = ldt.subarray(0, hLit), dt = ldt.subarray(hLit);
        lbt = max(lt);
        dbt = max(dt);
        lm = hMap(lt, lbt, 1);
        dm = hMap(dt, dbt, 1);
      } else
        err(1);
      if (pos > tbts) {
        if (noSt)
          err(0);
        break;
      }
    }
    if (resize)
      cbuf(bt + 131072);
    var lms = (1 << lbt) - 1, dms = (1 << dbt) - 1;
    var lpos = pos;
    for (; ; lpos = pos) {
      var c = lm[bits16(dat, pos) & lms], sym = c >> 4;
      pos += c & 15;
      if (pos > tbts) {
        if (noSt)
          err(0);
        break;
      }
      if (!c)
        err(2);
      if (sym < 256)
        buf[bt++] = sym;
      else if (sym == 256) {
        lpos = pos, lm = null;
        break;
      } else {
        var add = sym - 254;
        if (sym > 264) {
          var i = sym - 257, b = fleb[i];
          add = bits(dat, pos, (1 << b) - 1) + fl[i];
          pos += b;
        }
        var d = dm[bits16(dat, pos) & dms], dsym = d >> 4;
        if (!d)
          err(3);
        pos += d & 15;
        var dt = fd[dsym];
        if (dsym > 3) {
          var b = fdeb[dsym];
          dt += bits16(dat, pos) & (1 << b) - 1, pos += b;
        }
        if (pos > tbts) {
          if (noSt)
            err(0);
          break;
        }
        if (resize)
          cbuf(bt + 131072);
        var end = bt + add;
        if (bt < dt) {
          var shift = dl - dt, dend = Math.min(dt, end);
          if (shift + bt < 0)
            err(3);
          for (; bt < dend; ++bt)
            buf[bt] = dict[shift + bt];
        }
        for (; bt < end; ++bt)
          buf[bt] = buf[bt - dt];
      }
    }
    st.l = lm, st.p = lpos, st.b = bt, st.f = final;
    if (lm)
      final = 1, st.m = lbt, st.d = dm, st.n = dbt;
  } while (!final);
  return bt != buf.length && noBuf ? slc(buf, 0, bt) : buf.subarray(0, bt);
};
var et = /* @__PURE__ */ new u8(0);
var b2 = function(d, b) {
  return d[b] | d[b + 1] << 8;
};
var b4 = function(d, b) {
  return (d[b] | d[b + 1] << 8 | d[b + 2] << 16 | d[b + 3] << 24) >>> 0;
};
var b8 = function(d, b) {
  return b4(d, b) + b4(d, b + 4) * 4294967296;
};
function inflateSync(data, opts) {
  return inflt(data, { i: 2 }, opts && opts.out, opts && opts.dictionary);
}
var td = typeof TextDecoder != "undefined" && /* @__PURE__ */ new TextDecoder();
var tds = 0;
try {
  td.decode(et, { stream: true });
  tds = 1;
} catch (e) {
}
var dutf8 = function(d) {
  for (var r = "", i = 0; ; ) {
    var c = d[i++];
    var eb = (c > 127) + (c > 223) + (c > 239);
    if (i + eb > d.length)
      return { s: r, r: slc(d, i - 1) };
    if (!eb)
      r += String.fromCharCode(c);
    else if (eb == 3) {
      c = ((c & 15) << 18 | (d[i++] & 63) << 12 | (d[i++] & 63) << 6 | d[i++] & 63) - 65536, r += String.fromCharCode(55296 | c >> 10, 56320 | c & 1023);
    } else if (eb & 1)
      r += String.fromCharCode((c & 31) << 6 | d[i++] & 63);
    else
      r += String.fromCharCode((c & 15) << 12 | (d[i++] & 63) << 6 | d[i++] & 63);
  }
};
function strFromU8(dat, latin1) {
  if (latin1) {
    var r = "";
    for (var i = 0; i < dat.length; i += 16384)
      r += String.fromCharCode.apply(null, dat.subarray(i, i + 16384));
    return r;
  } else if (td) {
    return td.decode(dat);
  } else {
    var _a2 = dutf8(dat), s = _a2.s, r = _a2.r;
    if (r.length)
      err(8);
    return s;
  }
}
var slzh = function(d, b) {
  return b + 30 + b2(d, b + 26) + b2(d, b + 28);
};
var zh = function(d, b, z) {
  var fnl = b2(d, b + 28), efl = b2(d, b + 30), fn = strFromU8(d.subarray(b + 46, b + 46 + fnl), !(b2(d, b + 8) & 2048)), es = b + 46 + fnl;
  var _a2 = z64hs(d, es, efl, z, b4(d, b + 20), b4(d, b + 24), b4(d, b + 42)), sc = _a2[0], su = _a2[1], off = _a2[2];
  return [b2(d, b + 10), sc, su, fn, es + efl + b2(d, b + 32), off];
};
var z64hs = function(d, b, l, z, sc, su, off) {
  var nsc = sc == 4294967295, nsu = su == 4294967295, noff = off == 4294967295, e = b + l;
  var nf = nsc + nsu + noff;
  if (z && nf) {
    for (; b + 4 < e; b += 4 + b2(d, b + 2)) {
      if (b2(d, b) == 1) {
        return [
          nsc ? b8(d, b + 4 + 8 * nsu) : sc,
          nsu ? b8(d, b + 4) : su,
          noff ? b8(d, b + 4 + 8 * (nsu + nsc)) : off,
          1
        ];
      }
    }
    if (z < 2)
      err(13);
  }
  return [sc, su, off, 0];
};
function unzipSync(data, opts) {
  var files = {};
  var e = data.length - 22;
  for (; b4(data, e) != 101010256; --e) {
    if (!e || data.length - e > 65558)
      err(13);
  }
  ;
  var c = b2(data, e + 8);
  if (!c)
    return {};
  var o = b4(data, e + 16);
  var z = b4(data, e - 20) == 117853008;
  if (z) {
    var ze = b4(data, e - 12);
    z = b4(data, ze) == 101075792;
    if (z) {
      c = b4(data, ze + 32);
      o = b4(data, ze + 48);
    }
  }
  var fltr = opts && opts.filter;
  for (var i = 0; i < c; ++i) {
    var _a2 = zh(data, o, z), c_2 = _a2[0], sc = _a2[1], su = _a2[2], fn = _a2[3], no = _a2[4], off = _a2[5], b = slzh(data, off);
    o = no;
    if (!fltr || fltr({
      name: fn,
      size: sc,
      originalSize: su,
      compression: c_2
    })) {
      if (!c_2)
        files[fn] = slc(data, b, b + sc);
      else if (c_2 == 8)
        files[fn] = inflateSync(data.subarray(b, b + sc), { out: new u8(su) });
      else
        err(14, "unknown compression type " + c_2);
    }
  }
  return files;
}

// scripts/lib/postman-api.mjs
var API = (process.env.POSTMAN_API_URL || "https://api.getpostman.com").replace(/\/$/, "");
var KEYS_PAGE = "https://postman.co/settings/me/api-keys";
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
process.on("uncaughtException", (e) => {
  console.error(`
\u2716 ${e?.message ?? e}`);
  process.exit(1);
});
function promptHidden(question) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    process.stderr.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const cleanup = () => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
    };
    function onData(chunk) {
      for (const ch of chunk.replace(/\x1b\[[0-9;]*[~A-Za-z]/g, "")) {
        if (ch === "\r" || ch === "\n") {
          cleanup();
          process.stderr.write("\n");
          resolve(value.trim());
          return;
        }
        if (ch === "") {
          cleanup();
          process.stderr.write("\n");
          process.exit(130);
        }
        if (ch === "\x7F" || ch === "\b") value = value.slice(0, -1);
        else if (ch >= " ") value += ch;
      }
    }
    stdin.on("data", onData);
  });
}
async function readApiKey() {
  let key = (process.env.POSTMAN_API_KEY || "").trim();
  if (!key) {
    if (!process.stdin.isTTY) {
      console.error(`No API key. Run this in a terminal (it asks for the key), or set POSTMAN_API_KEY. Create a key at ${KEYS_PAGE}`);
      process.exit(2);
    }
    key = await promptHidden(`Paste your Postman API key (input hidden; create one at ${KEYS_PAGE}): `);
  }
  if (!/^PMAK-[\w-]+$/.test(key)) {
    console.error('That doesn\u2019t look like a Postman API key (they start with "PMAK-").');
    process.exit(2);
  }
  return key;
}
function createApi(key) {
  let calls = 0;
  async function request(method, path, body) {
    for (let attempt = 0; ; attempt++) {
      calls++;
      let res;
      try {
        res = await fetch(API + path, {
          method,
          headers: { "X-Api-Key": key, Accept: "application/json", ...body ? { "Content-Type": "application/json" } : {} },
          body: body ? JSON.stringify(body) : void 0
        });
      } catch (e) {
        throw new Error(`Can't reach the Postman API at ${API} (${e.cause?.code ?? e.cause?.message ?? e.message}). Check your internet connection or proxy.`);
      }
      if (res.status === 429 || res.status >= 500) {
        if (attempt >= 5) throw new Error(`${method} ${path}: HTTP ${res.status} after ${attempt} retries`);
        const wait = Number(res.headers.get("retry-after") ?? 0) * 1e3 || 2e3 * 2 ** attempt;
        console.error(`  ${res.status} on ${path}, waiting ${wait / 1e3}s`);
        await sleep(wait);
        continue;
      }
      const text = await res.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
      }
      if (!res.ok) {
        const msg = json?.error?.message || json?.error?.name || text.slice(0, 200);
        if (res.status === 401) throw new Error(`The API key was rejected (401). Check it, or create a new one at ${KEYS_PAGE}`);
        throw new Error(`${method} ${path}: HTTP ${res.status} ${msg}`);
      }
      return json;
    }
  }
  return {
    get: (path) => request("GET", path),
    post: (path, body) => request("POST", path, body),
    put: (path, body) => request("PUT", path, body),
    get calls() {
      return calls;
    }
  };
}
function readInput(input) {
  const st = statSync(input);
  if (st.isDirectory()) {
    const out = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else out.push({ path: relative(input, full).split(sep).join("/"), text: readFileSync(full, "utf8") });
      }
    };
    walk(input);
    return out;
  }
  const bytes = readFileSync(input);
  if (bytes[0] === 80 && bytes[1] === 75) {
    return Object.entries(unzipSync(new Uint8Array(bytes))).filter(([name]) => !name.endsWith("/")).map(([path, data]) => ({ path, text: strFromU8(data) }));
  }
  return [{ path: input.split(sep).pop(), text: bytes.toString("utf8") }];
}
function classify(json) {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null;
  if (json.info && Array.isArray(json.item) && /collection/i.test(String(json.info.schema ?? "collection"))) return "collection";
  if (json._postman_variable_scope === "globals") return "globals";
  if (json._postman_variable_scope === "environment") return "environment";
  if (typeof json.name === "string" && Array.isArray(json.values) && !json.info) return "environment";
  return null;
}

// scripts/import-to-postman.mjs
function parseArgs(argv) {
  const opts = { inputs: [], workspace: null, perWorkspace: false, dryRun: false, skipExisting: false, yes: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--workspace" || a === "-w") opts.workspace = argv[++i] ?? "";
    else if (a.startsWith("--workspace=")) opts.workspace = a.slice("--workspace=".length);
    else if (a === "--per-workspace") opts.perWorkspace = true;
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--skip-existing") opts.skipExisting = true;
    else if (a === "--yes" || a === "-y") opts.yes = true;
    else if (a === "--help" || a === "-h") opts.help = true;
    else if (a.startsWith("-")) fail(`Unknown option ${a}. See --help.`);
    else opts.inputs.push(a);
  }
  return opts;
}
function fail(msg) {
  console.error(msg);
  process.exit(2);
}
function collectFiles(entries) {
  const parsed = [];
  for (const e of entries) {
    if (!e.path.toLowerCase().endsWith(".json") || e.path.split("/").includes("_apiclient")) continue;
    try {
      parsed.push({ path: e.path, json: JSON.parse(e.text) });
    } catch {
    }
  }
  const manifests = parsed.filter((p) => p.path.split("/").pop() === "manifest.json" && p.json?.app === "apiclient").sort((a, b) => a.path.split("/").length - b.path.split("/").length);
  const manifest = manifests[0]?.json ?? null;
  const prefix = manifests[0] ? manifests[0].path.slice(0, -"manifest.json".length) : "";
  const byFile = /* @__PURE__ */ new Map();
  if (manifest?.kind === "all-workspaces") {
    for (const w of manifest.workspaces ?? []) byFile.set(`dir:${prefix}workspaces/${w.folder}/`, w.name);
  } else if (manifest?.source === "postman-api") {
    for (const w of manifest.workspaces ?? []) {
      for (const c of w.collections ?? []) byFile.set(prefix + c.file, w.name);
      for (const e of w.environments ?? []) byFile.set(prefix + e.file, w.name);
      if (w.id) byFile.set(`globals:globals-${w.id}`, w.name);
    }
  }
  const singleName = manifest?.kind === "workspace" ? manifest.workspace?.name ?? manifest.workspaces?.[0]?.name ?? null : null;
  const workspaceOf = (path, json) => {
    if (byFile.has(path)) return byFile.get(path);
    if (json?.id && byFile.has(`globals:${json.id}`)) return byFile.get(`globals:${json.id}`);
    for (const [k, name] of byFile) if (k.startsWith("dir:") && path.startsWith(k.slice(4))) return name;
    return singleName;
  };
  const files = [];
  for (const p of parsed) {
    const kind = classify(p.json);
    if (kind) files.push({ kind, path: p.path, json: p.json, source: workspaceOf(p.path, p.json) });
  }
  return files;
}
function stripIds(node) {
  if (Array.isArray(node)) return node.map(stripIds);
  if (!node || typeof node !== "object") return node;
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    if (k === "id" || k === "uid" || k === "_postman_id" || k === "_exporter_id" || k === "_collection_link") continue;
    out[k] = stripIds(v);
  }
  return out;
}
var envValues = (values) => (values ?? []).filter((v) => v && typeof v.key === "string").map((v) => ({ key: v.key, value: v.value == null ? "" : String(v.value), type: v.type === "secret" ? "secret" : "default", enabled: v.enabled !== false }));
var lower = (s) => String(s ?? "").trim().toLowerCase();
async function confirm(question) {
  if (!process.stdin.isTTY) return false;
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  const answer = await rl.question(question);
  rl.close();
  return /^y(es)?$/i.test(answer.trim());
}
async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !opts.inputs.length) {
    console.log(
      'Usage: node import-to-postman.mjs <zip|folder|file>\u2026 (--workspace "Name" | --per-workspace) [--dry-run] [--skip-existing] [--yes]\nAsks for your Postman API key (or reads POSTMAN_API_KEY). Guide: IMPORT-TO-POSTMAN.md'
    );
    process.exit(opts.help ? 0 : 2);
  }
  if (!opts.workspace && !opts.perWorkspace) fail('Say where to put things: --workspace "Name" (one Postman workspace) or --per-workspace (one per source workspace).');
  if (opts.workspace !== null && !opts.workspace.trim()) fail("--workspace needs a name.");
  let files = [];
  for (const input of opts.inputs) {
    try {
      files = files.concat(collectFiles(readInput(input)));
    } catch (e) {
      fail(`Can't read ${input}: ${e.message}`);
    }
  }
  if (!files.length) fail("No Postman collections, environments or globals found in the input.");
  const groups = /* @__PURE__ */ new Map();
  for (const f of files) {
    const target = opts.workspace ?? f.source;
    if (!target) fail(`${f.path} has no workspace in the export. Use --workspace "Name" instead of --per-workspace.`);
    const key = lower(target);
    if (!groups.has(key)) groups.set(key, { name: target.trim(), files: [] });
    groups.get(key).files.push(f);
  }
  const api = createApi(await readApiKey());
  const me = await api.get("/me");
  const { workspaces = [] } = await api.get("/workspaces");
  console.error(`Account: ${me.user?.username ?? me.user?.email ?? me.user?.id}${me.user?.teamName ? ` (team ${me.user.teamName})` : ""}`);
  const plan = [];
  for (const g of groups.values()) {
    const matches = workspaces.filter((w) => w.id === g.name || lower(w.name) === lower(g.name));
    if (matches.length > 1) fail(`More than one Postman workspace is called "${g.name}": ${matches.map((w) => `${w.name} (${w.id})`).join(", ")}. Pass the id with --workspace.`);
    const ws = matches[0] ?? null;
    const existing = ws ? (await api.get(`/workspaces/${ws.id}`)).workspace : { collections: [], environments: [] };
    const actions = g.files.map((f) => {
      if (f.kind === "globals") return { f, op: "merge globals" };
      const name = f.kind === "collection" ? f.json.info?.name : f.json.name;
      const list = f.kind === "collection" ? existing.collections ?? [] : existing.environments ?? [];
      const hit = list.filter((x) => lower(x.name) === lower(name));
      if (hit.length && opts.skipExisting) return { f, name, op: "skip (exists)" };
      if (hit.length > 1) return { f, name, op: "skip (several with this name)" };
      return { f, name, op: hit.length ? "update" : "create", uid: hit[0]?.uid };
    });
    plan.push({ g, ws, actions });
  }
  for (const { g, ws, actions } of plan) {
    console.error(`
\u25B6 ${ws ? `${ws.name} (existing workspace)` : `${g.name} (new workspace, will be created)`}`);
    for (const a of actions) console.error(`  ${a.op.padEnd(14)} ${a.f.kind.padEnd(11)} ${a.name ?? ""}`);
  }
  const writes = plan.reduce((n, p) => n + p.actions.filter((a) => !a.op.startsWith("skip")).length + (p.ws ? 0 : 1), 0);
  if (opts.dryRun) {
    console.error(`
Dry run: ${writes} change(s) planned, nothing written.`);
    return;
  }
  if (!writes) {
    console.error("\nNothing to do.");
    return;
  }
  if (!opts.yes && !await confirm(`
Apply these ${writes} change(s) to Postman? [y/N] `)) {
    console.error("Cancelled; nothing written.");
    process.exit(1);
  }
  let done = 0;
  const failed = [];
  for (const { g, ws: found, actions } of plan) {
    let ws = found;
    if (!ws) {
      try {
        ws = (await api.post("/workspaces", { workspace: { name: g.name, type: "team", description: "Imported with import-to-postman.mjs" } })).workspace;
        console.error(`
\u2714 created workspace ${g.name}`);
      } catch (e) {
        failed.push(`workspace ${g.name}: ${e.message}`);
        console.error(`\u2716 workspace ${g.name}: ${e.message}`);
        continue;
      }
    }
    console.error(`
\u25B6 ${ws.name ?? g.name}`);
    for (const a of actions) {
      if (a.op.startsWith("skip")) continue;
      try {
        if (a.f.kind === "collection") {
          const body = { collection: stripIds(a.f.json) };
          if (a.op === "update") await api.put(`/collections/${a.uid}`, body);
          else await api.post(`/collections?workspace=${ws.id}`, body);
        } else if (a.f.kind === "environment") {
          const body = { environment: { name: a.f.json.name, values: envValues(a.f.json.values) } };
          if (a.op === "update") await api.put(`/environments/${a.uid}`, body);
          else await api.post(`/environments?workspace=${ws.id}`, body);
        } else {
          const current = (await api.get(`/workspaces/${ws.id}/global-variables`)).values ?? [];
          const merged = new Map(current.map((v) => [v.key, v]));
          for (const v of envValues(a.f.json.values)) merged.set(v.key, v);
          await api.put(`/workspaces/${ws.id}/global-variables`, { values: [...merged.values()] });
        }
        done++;
        console.error(`  \u2714 ${a.op} ${a.f.kind} ${a.name ?? ""}`);
      } catch (e) {
        failed.push(`${a.f.kind} ${a.name ?? a.f.path}: ${e.message}`);
        console.error(`  \u2716 ${a.f.kind} ${a.name ?? a.f.path}: ${e.message}`);
      }
    }
  }
  console.error(`
${failed.length ? "\u26A0" : "\u2714"} ${done} change(s) applied, ${failed.length} failed (${api.calls} API calls).`);
  if (plan.some((p) => p.actions.some((a) => a.f.kind === "environment" && a.op === "update"))) {
    console.error("\nNote: if an updated variable still looks empty or old in the Postman app (crossed-out cloud icon next to it),");
    console.error("that computer has a local value that hides the uploaded one. Click the arrow next to the icon and reset the");
    console.error("local value (use the shared value). The upload itself is correct; the API can't change local values.");
  }
  if (failed.length) {
    for (const f of failed) console.error(`  - ${f}`);
    process.exit(1);
  }
}
function isEntryScript(scriptPath) {
  if (!scriptPath) return false;
  const real = (p) => {
    try {
      return realpathSync.native(p);
    } catch {
      return p;
    }
  };
  const a = real(scriptPath);
  const b = real(fileURLToPath(import.meta.url));
  return process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
}
if (isEntryScript(process.argv[1])) await main();
export {
  collectFiles
};
