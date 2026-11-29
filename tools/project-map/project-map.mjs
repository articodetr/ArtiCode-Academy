#!/usr/bin/env node
// project-map 0.1.0 — GENERATED from ArtiCode Project Center (packages/cli). Do not edit by hand.
// Zero dependencies: Node >= 22 only.

// src/main.ts
import { mkdirSync, writeFileSync as writeFileSync2 } from "node:fs";
import { join as join4 } from "node:path";

// ../engine/src/ids.ts
var LEADING_ID = /^([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*)/;
var WORK_ID_GLOBAL = /\b([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+|O\d{1,2})\b/g;
var REFERENCE_PREFIXES = ["FS-", "API-", "TEST-", "ADR-", "ENV-", "SEC-R-", "WF-", "D-R", "KI-"];
function isReferenceId(id) {
  return REFERENCE_PREFIXES.some((p) => id.startsWith(p));
}
function workIds(text, known) {
  const out2 = [];
  const seen = /* @__PURE__ */ new Set();
  for (const m of text.matchAll(WORK_ID_GLOBAL)) {
    const id = m[1];
    if (seen.has(id)) continue;
    if (known ? !known.has(id) : isReferenceId(id) && !id.startsWith("KI-")) continue;
    seen.add(id);
    out2.push(id);
  }
  return out2;
}
function changeIds(text) {
  return [...new Set([...text.matchAll(/\bCH-\d{4}\b/g)].map((m) => m[0]))];
}
function prNumbers(text) {
  return [...new Set([...text.matchAll(/(?:^|[^\w&])#(\d{1,5})\b/g)].map((m) => Number(m[1])))];
}

// ../engine/src/markdown.ts
function lines(text) {
  return text.replace(/\r\n?/g, "\n").split("\n");
}
function headings(all) {
  const out2 = [];
  let fenced = false;
  for (let i = 0; i < all.length; i++) {
    const l = all[i];
    if (/^\s*```/.test(l)) fenced = !fenced;
    if (fenced) continue;
    const m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l);
    if (m) out2.push({ level: m[1].length, text: m[2], line: i + 1, endLine: all.length });
  }
  for (let i = 0; i < out2.length; i++) {
    const h = out2[i];
    for (let j = i + 1; j < out2.length; j++) {
      if (out2[j].level <= h.level) {
        h.endLine = out2[j].line - 1;
        break;
      }
    }
  }
  return out2;
}
function splitRow(line2) {
  const cells = [];
  let cur = "";
  let inCode = false;
  let ticks = 0;
  const s = line2.trim().replace(/^\|/, "").replace(/\|$/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "`") {
      let n = 1;
      while (s[i + n] === "`") n++;
      if (!inCode) {
        inCode = true;
        ticks = n;
      } else if (n === ticks) inCode = false;
      cur += s.slice(i, i + n);
      i += n - 1;
      continue;
    }
    if (c === "\\" && s[i + 1] === "|") {
      cur += "|";
      i++;
      continue;
    }
    if (c === "|" && !inCode) {
      cells.push(cur.trim());
      cur = "";
      continue;
    }
    cur += c;
  }
  cells.push(cur.trim());
  return cells;
}
function isSeparator(line2) {
  return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line2);
}
function tables(all, from = 1, to = all.length) {
  const out2 = [];
  for (let i = from - 1; i < Math.min(to, all.length) - 1; i++) {
    const l = all[i];
    if (!l.trimStart().startsWith("|") || !isSeparator(all[i + 1] ?? "")) continue;
    const table = { header: splitRow(l), rows: [], line: i + 1 };
    let j = i + 2;
    while (j < all.length && all[j].trimStart().startsWith("|")) {
      table.rows.push({ cells: splitRow(all[j]), line: j + 1 });
      j++;
    }
    out2.push(table);
    i = j - 1;
  }
  return out2;
}
function plain(text) {
  return text.replace(/\*\*(.+?)\*\*/g, "$1").replace(/~~(.+?)~~/g, "$1").replace(/`([^`]*)`/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\s+/g, " ").trim();
}
function codeSpans(text) {
  const out2 = [];
  const re = /`([^`]+)`/g;
  let m;
  while (m = re.exec(text)) out2.push(m[1]);
  return out2;
}
function column(header, ...names) {
  const norm = header.map((h) => plain(h));
  for (const n of names) {
    const i = norm.indexOf(n);
    if (i >= 0) return i;
  }
  return -1;
}

// ../engine/src/sources.ts
var DOC_PATHS = {
  tasks: "docs/TASKS.md",
  master: "docs/PROJECT_DOCUMENTATION.md",
  roadmap: "docs/DEVELOPMENT_ROADMAP.md",
  productMap: "docs/project-map/product-map.json"
};
var STATUS_WORDS = [
  [/^تمّ?(?:\s|$)/, "done"],
  [/^جار/, "in-progress"],
  [/^التالي/, "next"],
  [/^مخ[طّ]+ط/, "planned"],
  [/^ينتظر/, "waiting"],
  [/^يحتاج تأكيد/, "needs-confirmation"]
];
function normaliseStatus(raw) {
  const s = raw.trim();
  for (const [re, status] of STATUS_WORDS) if (re.test(s)) return status;
  return "unknown";
}
function splitStatusCell(cell) {
  const m = /^\s*`([^`]+)`\s*(.*)$/s.exec(cell);
  if (m) return { raw: m[1].trim(), note: plain(m[2].replace(/^[—–\-:،,\s]+/, "")) };
  const p = plain(cell);
  return { raw: p.split(/\s+[—–-]\s+/)[0] ?? "", note: p };
}
function resolveMembers(text, aliases) {
  const lower = text.toLowerCase();
  const out2 = [];
  for (const a of aliases) {
    if (a.aliases.some((alias) => alias && lower.includes(alias.toLowerCase()))) out2.push(a.memberId);
  }
  return out2;
}
function sideOf(owner) {
  if (/مشترك/.test(owner)) return "shared";
  const backend = /خادم|backend/i.test(owner);
  const frontend = /واجهة|frontend/i.test(owner);
  if (backend && frontend) return "shared";
  if (backend) return "backend";
  if (frontend) return "frontend";
  return "unknown";
}
function splitRefs(cell) {
  const text = cell.trim();
  if (!text || text === "\u2014" || text === "-") return [];
  return text.split(/[؛;]/).map((s) => plain(s)).filter((s) => s && s !== "\u2014");
}
function parseTasks(text, file, aliases, warnings) {
  const all = lines(text);
  const hs = headings(all);
  const tasks = [];
  const completion = /* @__PURE__ */ new Map();
  const stages = [];
  const sectionOf = (line2) => {
    let best;
    for (const h of hs) if (h.line <= line2 && h.level >= 2 && h.level <= 3) best = h;
    return best;
  };
  for (const t of tables(all)) {
    const idCol = column(t.header, "\u0627\u0644\u0645\u0639\u0631\u0651\u0641", "\u0627\u0644\u0645\u0639\u0631\u0641");
    const taskCol = column(t.header, "\u0627\u0644\u0645\u0647\u0645\u0629");
    const statusCol = column(t.header, "\u0627\u0644\u062D\u0627\u0644\u0629");
    if (idCol >= 0 && taskCol >= 0 && statusCol >= 0) {
      const ownerCol = column(t.header, "\u0627\u0644\u0645\u0627\u0644\u0643");
      const depCol = column(t.header, "\u064A\u0639\u062A\u0645\u062F \u0639\u0644\u0649");
      const refCol = column(t.header, "\u0627\u0644\u0645\u0631\u062C\u0639");
      for (const row of t.rows) {
        const idCell = row.cells[idCol] ?? "";
        const m = LEADING_ID.exec(plain(idCell));
        if (!m) {
          warnings.push(`${file}:${row.line} task row without an id`);
          continue;
        }
        const id = m[1];
        const { raw, note } = splitStatusCell(row.cells[statusCol] ?? "");
        const owner = plain(row.cells[ownerCol] ?? "");
        const depText = row.cells[depCol] ?? "";
        const refText = row.cells[refCol] ?? "";
        const allText = row.cells.join(" ");
        const section = sectionOf(row.line);
        const status = normaliseStatus(raw);
        if (status === "unknown") warnings.push(`${file}:${row.line} ${id}: unknown status \xAB${raw}\xBB`);
        tasks.push({
          id,
          provisional: /مؤق[تّ]/.test(idCell),
          titleAr: plain(row.cells[taskCol] ?? ""),
          ownerRaw: owner,
          memberIds: resolveMembers(owner, aliases),
          side: sideOf(owner),
          status,
          statusRaw: raw,
          statusNote: note,
          dependsOn: plain(depText) === "\u2014" ? [] : workIds(depText),
          refs: splitRefs(refText),
          section: { key: section ? section.text.split(/\s+/)[0] ?? "" : "", titleAr: section ? plain(section.text) : "" },
          source: { file, line: row.line },
          nextRanks: [],
          prs: prNumbers(allText),
          issues: [],
          changeIds: changeIds(allText)
        });
      }
      continue;
    }
    const unitCol = column(t.header, "\u0627\u0644\u0648\u062D\u062F\u0629");
    const evidenceCol = column(t.header, "\u0627\u0644\u062F\u0644\u064A\u0644");
    if (unitCol >= 0 && statusCol >= 0 && evidenceCol >= 0) {
      for (const row of t.rows) {
        const unit = plain(row.cells[unitCol] ?? "");
        const m = /^([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*)/.exec(unit);
        if (m) completion.set(m[1], { statusRaw: row.cells[statusCol] ?? "", evidenceRaw: row.cells[evidenceCol] ?? "", line: row.line });
      }
      continue;
    }
    const stageCol = column(t.header, "\u0627\u0644\u0645\u0631\u062D\u0644\u0629");
    const contentCol = column(t.header, "\u0627\u0644\u0645\u062D\u062A\u0648\u0649");
    if (stageCol >= 0 && contentCol >= 0 && statusCol >= 0 && stages.length === 0) {
      for (const row of t.rows) {
        const { raw } = splitStatusCell(row.cells[statusCol] ?? "");
        stages.push({
          nameAr: plain(row.cells[stageCol] ?? ""),
          contentAr: plain(row.cells[contentCol] ?? ""),
          status: normaliseStatus(raw),
          statusRaw: plain(row.cells[statusCol] ?? ""),
          evidenceAr: plain(row.cells[evidenceCol] ?? ""),
          line: row.line
        });
      }
    }
  }
  const nextNow = [];
  const known = new Set(tasks.map((t) => t.id));
  const next = hs.find((h) => h.level === 2 && /التالي الآن/.test(h.text));
  if (next) {
    let block = null;
    for (let i = next.line; i < next.endLine; i++) {
      const l = all[i];
      const head = /^\s*\*\*([^*]+?)\*\*\s*:?\s*$/.exec(l);
      if (head) {
        const ids = resolveMembers(head[1], aliases);
        block = { memberId: ids.length === 1 ? ids[0] : null, headingAr: plain(head[1]).replace(/[:：]\s*$/, ""), items: [] };
        nextNow.push(block);
        continue;
      }
      if (!block || !l.trim()) continue;
      const uniq2 = workIds(l, known);
      if (uniq2.length === 0) continue;
      block.items.push({ rank: block.items.length + 1, textAr: plain(l.replace(/^\s*\d+\.\s*/, "")), taskIds: uniq2 });
    }
    for (const b of nextNow) {
      for (const item of b.items) {
        for (const id of item.taskIds) {
          const task = tasks.find((t) => t.id === id);
          if (task) task.nextRanks.push({ memberId: b.memberId ?? "", rank: item.rank, textAr: item.textAr });
        }
      }
    }
  } else warnings.push(`${file}: section \xAB\u0627\u0644\u062A\u0627\u0644\u064A \u0627\u0644\u0622\u0646\xBB not found`);
  for (const t of tasks) {
    const row = all[t.source.line - 1] ?? "";
    t.issues = [...new Set([...row.matchAll(/(?:GitHub|Issue|issue)\s*#(\d{1,5})/g)].map((m) => Number(m[1])))];
  }
  return { tasks, nextNow, stages, completion };
}
var MATRIX_STATUS = /\b(PARTIALLY_IMPLEMENTED|IMPLEMENTED|PLANNED|DEPRECATED|REMOVED|UNVERIFIED)\b/;
function sectionRange(hs, prefix) {
  return hs.find((h) => h.level === 2 && prefix.test(h.text));
}
function readAcceptance(completionStatus, matrixStatus) {
  const s = plain(completionStatus ?? "");
  const refs = [.../* @__PURE__ */ new Set([...changeIds(s), ...changeIds(matrixStatus)])];
  const flags = { backend: false, frontend: false, all: false, refs };
  if (!s) {
    const m = plain(matrixStatus);
    if (/الخادم[^؛]{0,40}مقبول/.test(m)) flags.backend = true;
    else if (/مقبول[ةه]? من المالك|مُعتمَدة ومقفلة|—\s*مقبولة/.test(m)) flags.all = true;
    return finish(flags);
  }
  if (/جزئي|يحتاج تأكيد|^في الكود|القبول يحتاج/.test(s)) {
    if (/الخادم مقبول/.test(s)) flags.backend = true;
    return finish(flags);
  }
  if (/الخادم مقبول/.test(s)) flags.backend = true;
  if (/(^|[^؀-ۿ])مقبولة/.test(s)) flags.all = true;
  if (/^تم(?:\s|$)/.test(s) && !/الخادم|الشاشات|جار/.test(s)) flags.all = true;
  return finish(flags);
  function finish(f) {
    if (f.all) {
      f.backend = true;
      f.frontend = true;
    }
    return f;
  }
}
function parseMaster(text, file, completion, warnings) {
  const all = lines(text);
  const hs = headings(all);
  const modules = [];
  const features = [];
  const decisions = [];
  const changes = [];
  const s08 = sectionRange(hs, /^08\./);
  const t08 = s08 ? tables(all, s08.line, s08.endLine).find((x) => column(x.header, "\u0627\u0644\u0645\u0639\u0631\u0651\u0641") >= 0 && column(x.header, "\u0627\u0644\u0648\u062D\u062F\u0629") >= 0) : void 0;
  if (t08) {
    const idC = column(t08.header, "\u0627\u0644\u0645\u0639\u0631\u0651\u0641");
    const nameC = column(t08.header, "\u0627\u0644\u0648\u062D\u062F\u0629");
    const stC = column(t08.header, "\u0627\u0644\u062D\u0627\u0644\u0629");
    const fC = column(t08.header, "\u0627\u0644\u0645\u0644\u0641\u0627\u062A");
    for (const row of t08.rows) {
      const id = plain(row.cells[idC] ?? "");
      if (!/^MOD-/.test(id)) continue;
      const statusText = row.cells[stC] ?? "";
      const comp = completion.get(id);
      modules.push({
        id,
        nameEn: plain(row.cells[nameC] ?? ""),
        matrixStatus: MATRIX_STATUS.exec(statusText)?.[1] ?? "UNVERIFIED",
        matrixNote: plain(statusText).slice(0, 600),
        completion: comp ? { statusRaw: plain(comp.statusRaw), evidenceRaw: plain(comp.evidenceRaw) } : void 0,
        acceptance: readAcceptance(comp?.statusRaw, statusText),
        files: codeSpans(row.cells[fC] ?? ""),
        source: { file, line: row.line }
      });
    }
  } else warnings.push(`${file}: module summary table (8.0) not found`);
  for (const [id, comp] of completion) {
    if (modules.some((m) => m.id === id)) continue;
    modules.push({
      id,
      nameEn: id,
      matrixStatus: "UNVERIFIED",
      matrixNote: "",
      completion: { statusRaw: plain(comp.statusRaw), evidenceRaw: plain(comp.evidenceRaw) },
      acceptance: readAcceptance(comp.statusRaw, ""),
      files: [],
      source: { file: DOC_PATHS.tasks, line: comp.line }
    });
  }
  const s15 = sectionRange(hs, /^15\./);
  if (s15) {
    for (const t of tables(all, s15.line, s15.endLine)) {
      const idC = column(t.header, "\u0627\u0644\u0645\u0639\u0631\u0651\u0641");
      if (idC < 0) continue;
      const titleC = column(t.header, "\u0627\u0644\u0645\u064A\u0632\u0629");
      const modC = column(t.header, "\u0627\u0644\u0648\u062D\u062F\u0629");
      const stC = column(t.header, "\u0627\u0644\u062D\u0627\u0644\u0629");
      const fC = column(t.header, "\u0627\u0644\u0645\u0644\u0641\u0627\u062A \u0630\u0627\u062A \u0627\u0644\u0635\u0644\u0629");
      const nC = column(t.header, "\u0645\u0644\u0627\u062D\u0638\u0627\u062A");
      for (const row of t.rows) {
        const idCell = plain(row.cells[idC] ?? "");
        const m = /^(FS-\d+)/.exec(idCell);
        if (!m) continue;
        features.push({
          id: m[1],
          titleAr: plain(row.cells[titleC] ?? ""),
          module: plain(row.cells[modC] ?? ""),
          status: MATRIX_STATUS.exec(row.cells[stC] ?? "")?.[1] ?? "UNVERIFIED",
          files: codeSpans(row.cells[fC] ?? "").filter((f) => /[/.]/.test(f)),
          notes: plain(row.cells[nC] ?? "").slice(0, 800),
          provisional: /مؤق[تّ]/.test(idCell),
          source: { file, line: row.line }
        });
      }
    }
  } else warnings.push(`${file}: feature matrix (15) not found`);
  for (const h of hs) {
    if (h.level !== 3) continue;
    const adr = /^(ADR-\d+)\s+[—–-]\s+(.+)$/.exec(h.text);
    if (adr) {
      const body = all.slice(h.line, Math.min(h.endLine, h.line + 12)).join("\n");
      const st = /\b(ACCEPTED|SUPERSEDED|PROPOSED|DEPRECATED|REJECTED)\b/.exec(body)?.[1] ?? "UNKNOWN";
      decisions.push({
        id: adr[1],
        titleAr: plain(adr[2]),
        status: st === "ACCEPTED" ? "accepted" : st === "SUPERSEDED" || st === "DEPRECATED" ? "superseded" : st === "PROPOSED" ? "proposed" : st === "REJECTED" ? "rejected" : "unknown",
        statusRaw: st,
        date: /\b(20\d\d-\d\d-\d\d)\b/.exec(body)?.[1],
        source: { file, line: h.line },
        kind: "adr"
      });
      continue;
    }
    const ch = /^(CH-\d{4})\b[^—–]*[—–-]\s+(.+)$/.exec(h.text);
    if (ch) {
      const body = all.slice(h.line, Math.min(h.endLine, h.line + 8)).join("\n");
      changes.push({ id: ch[1], date: /\b(20\d\d-\d\d-\d\d)\b/.exec(body)?.[1] ?? null, titleAr: plain(ch[2]), source: { file, line: h.line } });
    }
  }
  return { modules, features, decisions, changes };
}
var DECISION_WORD = /`(ACCEPTED|PROPOSED|REJECTED|SUPERSEDED|DEFERRED)`/;
function decisionStatus(rowText, heading, header) {
  const inRow = DECISION_WORD.exec(rowText)?.[1];
  if (inRow) return inRow;
  const inHeading = heading ? DECISION_WORD.exec(heading)?.[1] : void 0;
  if (inHeading) return inHeading;
  if (heading && /بانتظار (?:تأكيد|اعتماد) المالك|UNVERIFIED|للمراجعة/.test(heading)) return "PROPOSED";
  if (header.some((h) => /^المعتمد/.test(plain(h)))) return "ACCEPTED";
  return "";
}
function parseRoadmap(text, file) {
  const all = lines(text);
  const hs = headings(all);
  const headingAt = (line2) => {
    let best;
    for (const h of hs) if (h.line <= line2 && h.level >= 3) best = h;
    return best?.text;
  };
  const out2 = [];
  const seen = /* @__PURE__ */ new Set();
  for (const t of tables(all)) {
    for (const row of t.rows) {
      const m = /^(D-R\d+)\b/.exec(plain(row.cells[0] ?? ""));
      if (!m || seen.has(m[1])) continue;
      seen.add(m[1]);
      const rowText = row.cells.join(" | ");
      const st = decisionStatus(rowText, headingAt(row.line), t.header);
      out2.push({
        id: m[1],
        titleAr: plain(row.cells[1] ?? "").slice(0, 200),
        status: st === "ACCEPTED" ? "accepted" : st === "PROPOSED" ? "proposed" : st === "REJECTED" ? "rejected" : st === "SUPERSEDED" ? "superseded" : "unknown",
        statusRaw: st || plain(row.cells[3] ?? "").slice(0, 80),
        date: /\b(20\d\d-\d\d-\d\d)\b/.exec(rowText)?.[1],
        detailAr: plain(row.cells[3] ?? "").slice(0, 600),
        source: { file, line: row.line },
        kind: "roadmap-decision"
      });
    }
  }
  return out2;
}
function parseSources(read, commit, aliases = []) {
  const warnings = [];
  const tasksText = read(DOC_PATHS.tasks);
  const masterText = read(DOC_PATHS.master);
  const roadmapText = read(DOC_PATHS.roadmap);
  if (tasksText === null) warnings.push(`${DOC_PATHS.tasks} not found at ${commit}`);
  if (masterText === null) warnings.push(`${DOC_PATHS.master} not found at ${commit}`);
  if (roadmapText === null) warnings.push(`${DOC_PATHS.roadmap} not found at ${commit}`);
  const t = tasksText !== null ? parseTasks(tasksText, DOC_PATHS.tasks, aliases, warnings) : { tasks: [], nextNow: [], stages: [], completion: /* @__PURE__ */ new Map() };
  const m = masterText !== null ? parseMaster(masterText, DOC_PATHS.master, t.completion, warnings) : { modules: [], features: [], decisions: [], changes: [] };
  const roadmapDecisions = roadmapText !== null ? parseRoadmap(roadmapText, DOC_PATHS.roadmap) : [];
  const taskWaits = t.tasks.filter((x) => (x.status === "waiting" || x.status === "needs-confirmation") && /قرار/.test(`${x.statusRaw} ${x.statusNote}`)).map((x) => ({
    id: `WAIT:${x.id}`,
    titleAr: `${x.id}: ${x.titleAr}`.slice(0, 220),
    status: "pending",
    statusRaw: x.statusRaw,
    detailAr: x.statusNote,
    source: x.source,
    kind: "task-wait"
  }));
  for (const d of duplicates(t.tasks.map((x) => x.id))) warnings.push(`${DOC_PATHS.tasks}: id ${d} appears in more than one row`);
  return {
    commit,
    tasks: t.tasks,
    modules: m.modules,
    features: m.features,
    decisions: [...m.decisions, ...roadmapDecisions, ...taskWaits],
    changes: m.changes,
    nextNow: t.nextNow,
    stages: t.stages,
    warnings
  };
}
function duplicates(ids) {
  const seen = /* @__PURE__ */ new Set();
  const d = /* @__PURE__ */ new Set();
  for (const id of ids) (seen.has(id) ? d : seen).add(id);
  return [...d];
}

// ../engine/src/refs.ts
var ID_AT_START = /^\**\s*([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+)\b/;
var SECTION_NUMBER = /^(\d+[a-z]?(?:\.\d+[a-z]?)*)\.?(?:\s|$)/;
var DOCS = [
  { key: "master", path: DOC_PATHS.master },
  { key: "roadmap", path: DOC_PATHS.roadmap },
  { key: "tasks", path: DOC_PATHS.tasks }
];
function buildDocIndex(read) {
  const entries = [];
  for (const doc of DOCS) {
    const text = read(doc.path);
    if (text === null) continue;
    const all = lines(text);
    for (const h of headings(all)) {
      const title = plain(h.text);
      const num = SECTION_NUMBER.exec(title);
      if (num) {
        const n = num[1];
        entries.push({ ref: `${doc.key}:${n}`, titleAr: title, file: doc.path, line: h.line, endLine: h.endLine });
        const unpadded = n.replace(/^0+(\d)/, "$1");
        if (unpadded !== n) entries.push({ ref: `${doc.key}:${unpadded}`, titleAr: title, file: doc.path, line: h.line, endLine: h.endLine });
        continue;
      }
      const id = ID_AT_START.exec(title);
      if (id) entries.push({ ref: id[1], titleAr: title, file: doc.path, line: h.line, endLine: h.endLine });
    }
    for (let i = 0; i < all.length; i++) {
      const l = all[i];
      if (!l.trimStart().startsWith("|")) continue;
      const first = plain(splitRow(l)[0] ?? "");
      const id = ID_AT_START.exec(first);
      if (!id) continue;
      const cells = splitRow(l);
      entries.push({ ref: id[1], titleAr: plain(cells[1] ?? first).slice(0, 200), file: doc.path, line: i + 1, endLine: i + 1 });
    }
  }
  return { entries };
}
var lookupCache = /* @__PURE__ */ new WeakMap();
function lookup(index) {
  let map = lookupCache.get(index);
  if (!map) {
    map = /* @__PURE__ */ new Map();
    for (const e of index.entries) {
      const list2 = map.get(e.ref);
      if (list2) list2.push(e);
      else map.set(e.ref, [e]);
    }
    lookupCache.set(index, map);
  }
  return map;
}
function refKeys(ref) {
  const text = plain(ref);
  const sec = /^§\s*(\d+[a-z]?(?:\.\d+[a-z]?)*)/.exec(text);
  if (sec) return [`roadmap:${sec[1]}`, `master:${sec[1]}`];
  const num = /^(\d+[a-z]?(?:\.\d+[a-z]?)+|\d{1,2})(?:\s|$|[(،،;])/.exec(text);
  if (num) return [`master:${num[1]}`, `roadmap:${num[1]}`];
  const id = /^([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+)/.exec(text);
  if (id) return [id[1]];
  return [];
}
function resolveRef(ref, index, read, blobUrlBase) {
  const issue = /GitHub\s*#(\d+)|^#(\d+)$/.exec(ref);
  if (issue && blobUrlBase) {
    const n = issue[1] ?? issue[2];
    const repoUrl = blobUrlBase.replace(/\/blob\/[^/]+$/, "");
    return { ref, titleAr: `GitHub #${n}`, excerpt: null, file: null, line: null, url: `${repoUrl}/issues/${n}` };
  }
  const map = lookup(index);
  for (const key of refKeys(ref)) {
    const hit = map.get(key)?.[0];
    if (!hit) continue;
    const text = read(hit.file);
    let excerpt = null;
    if (text !== null) {
      const all = lines(text);
      const end = Math.min(hit.endLine, hit.line + 40);
      excerpt = all.slice(hit.line - 1, end).join("\n").slice(0, 2e3);
    }
    return {
      ref,
      titleAr: hit.titleAr,
      excerpt,
      file: hit.file,
      line: hit.line,
      url: blobUrlBase ? `${blobUrlBase}/${hit.file}?plain=1#L${hit.line}` : null
    };
  }
  return { ref, titleAr: ref, excerpt: null, file: null, line: null, url: null };
}

// ../engine/src/productMap.ts
var ProductMapError = class extends Error {
  constructor(problems) {
    super(`Invalid product map (${problems.length} problem(s)): ${problems.slice(0, 5).join("; ")}`);
    this.problems = problems;
  }
  problems;
};
var AREAS = [
  "admin-dashboard",
  "teacher-dashboard",
  "student-dashboard",
  "school-system",
  "course-system",
  "public-website",
  "platform",
  "infrastructure",
  "security",
  "assessment",
  "content",
  "finance",
  "communication"
];
var DIMENSIONS = ["backend", "database", "frontend", "tests", "integration", "tasks"];
var KINDS = ["root", "area", "module", "feature"];
var APPROVALS = ["approved", "proposed", "out-of-scope"];
var PRIORITIES = ["P0", "P1", "P2", "P3"];
var isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
var isStrArr = (v) => Array.isArray(v) && v.every((x) => typeof x === "string");
function validateProductMap(input) {
  const p = [];
  if (!isObj(input)) throw new ProductMapError(["root: not an object"]);
  if (input.schemaVersion !== 1) p.push("schemaVersion: must be 1");
  for (const k of ["project", "updated"]) if (typeof input[k] !== "string") p.push(`${k}: string required`);
  const nodes = Array.isArray(input.nodes) ? input.nodes : (p.push("nodes: array required"), []);
  const ids = /* @__PURE__ */ new Set();
  let roots = 0;
  nodes.forEach((n, i) => {
    const at = `nodes[${i}]${isObj(n) && typeof n.id === "string" ? ` (${n.id})` : ""}`;
    if (!isObj(n)) {
      p.push(`${at}: object required`);
      return;
    }
    if (typeof n.id !== "string" || !n.id) p.push(`${at}.id: string required`);
    else if (ids.has(n.id)) p.push(`${at}.id: duplicate`);
    else ids.add(n.id);
    if (n.parent === null) roots++;
    else if (typeof n.parent !== "string") p.push(`${at}.parent: string or null required`);
    for (const k of ["nameAr", "nameEn"]) if (typeof n[k] !== "string" || !n[k]) p.push(`${at}.${k}: string required`);
    if (!KINDS.includes(n.kind)) p.push(`${at}.kind: one of ${KINDS.join("|")}`);
    if (!APPROVALS.includes(n.approval)) p.push(`${at}.approval: one of ${APPROVALS.join("|")}`);
    if (typeof n.order !== "number") p.push(`${at}.order: number required`);
    if (!Array.isArray(n.areas) || !n.areas.every((a) => AREAS.includes(a))) p.push(`${at}.areas: values of ${AREAS.join("|")}`);
    if (n.dimensions !== void 0 && (!Array.isArray(n.dimensions) || !n.dimensions.every((d) => DIMENSIONS.includes(d))))
      p.push(`${at}.dimensions: values of ${DIMENSIONS.join("|")}`);
    if (n.weight !== void 0 && (typeof n.weight !== "number" || n.weight <= 0)) p.push(`${at}.weight: positive number`);
    if (!isObj(n.links)) p.push(`${at}.links: object required`);
    else {
      for (const k of ["modules", "features", "tasks", "paths", "elements", "endpoints", "routes", "models", "acceptance"])
        if (n.links[k] !== void 0 && !isStrArr(n.links[k])) p.push(`${at}.links.${k}: string[]`);
      const issues = n.links.issues;
      if (issues !== void 0 && !(Array.isArray(issues) && issues.every((x) => Number.isInteger(x)))) p.push(`${at}.links.issues: integer[]`);
    }
    if (n.proposedElements !== void 0) {
      if (!Array.isArray(n.proposedElements)) p.push(`${at}.proposedElements: array`);
      else
        n.proposedElements.forEach((e, j) => {
          if (!isObj(e) || typeof e.id !== "string" || !e.id.startsWith("proposed:")) p.push(`${at}.proposedElements[${j}].id: must start with "proposed:"`);
          else if (typeof e.descriptionAr !== "string") p.push(`${at}.proposedElements[${j}].descriptionAr: string required`);
        });
    }
  });
  if (roots !== 1) p.push(`nodes: exactly one root (parent null) required, found ${roots}`);
  const parentOf = /* @__PURE__ */ new Map();
  for (const n of nodes) if (isObj(n) && typeof n.id === "string") parentOf.set(n.id, n.parent ?? null);
  for (const [id, parent] of parentOf) if (parent !== null && !ids.has(parent)) p.push(`nodes (${id}).parent: unknown "${parent}"`);
  for (const id of ids) {
    const seen = /* @__PURE__ */ new Set();
    let cur = id;
    while (cur) {
      if (seen.has(cur)) {
        p.push(`nodes (${id}): parent cycle`);
        break;
      }
      seen.add(cur);
      cur = parentOf.get(cur);
    }
  }
  if (!isObj(input.modulePaths) || !Object.values(input.modulePaths).every(isStrArr)) p.push("modulePaths: object of string[] required");
  if (!Array.isArray(input.areas)) p.push("areas: array required");
  if (!Array.isArray(input.sources)) p.push("sources: array required");
  const team = Array.isArray(input.team) ? input.team : (p.push("team: array required"), []);
  const memberIds = /* @__PURE__ */ new Set();
  team.forEach((m, i) => {
    const at = `team[${i}]`;
    if (!isObj(m) || typeof m.id !== "string") {
      p.push(`${at}.id: string required`);
      return;
    }
    if (memberIds.has(m.id)) p.push(`${at}.id: duplicate`);
    memberIds.add(m.id);
    if (!isStrArr(m.aliases)) p.push(`${at}.aliases: string[]`);
    if (!isStrArr(m.github)) p.push(`${at}.github: string[]`);
    if (!Array.isArray(m.assignments)) p.push(`${at}.assignments: array`);
  });
  const decisions = Array.isArray(input.decisions) ? input.decisions : (p.push("decisions: array required"), []);
  const decisionIds = /* @__PURE__ */ new Set();
  decisions.forEach((d, i) => {
    const at = `decisions[${i}]`;
    if (!isObj(d) || typeof d.id !== "string") {
      p.push(`${at}.id: string required`);
      return;
    }
    if (decisionIds.has(d.id)) p.push(`${at}.id: duplicate`);
    decisionIds.add(d.id);
    if (!["pending", "accepted", "rejected"].includes(d.status)) p.push(`${at} (${d.id}).status: pending|accepted|rejected`);
    if (!Array.isArray(d.options) || d.options.length < 2) p.push(`${at} (${d.id}).options: at least two`);
  });
  for (const n of nodes)
    if (isObj(n) && isStrArr(n.pendingDecisions)) {
      for (const d of n.pendingDecisions) if (!decisionIds.has(d)) p.push(`nodes (${String(n.id)}).pendingDecisions: unknown "${d}"`);
    }
  const tasks = Array.isArray(input.proposedTasks) ? input.proposedTasks : (p.push("proposedTasks: array required"), []);
  const taskIds = /* @__PURE__ */ new Set();
  tasks.forEach((t, i) => {
    const at = `proposedTasks[${i}]${isObj(t) && typeof t.id === "string" ? ` (${t.id})` : ""}`;
    if (!isObj(t) || typeof t.id !== "string") {
      p.push(`${at}.id: string required`);
      return;
    }
    if (taskIds.has(t.id)) p.push(`${at}.id: duplicate`);
    taskIds.add(t.id);
    if (!ids.has(t.nodeId)) p.push(`${at}.nodeId: unknown node "${String(t.nodeId)}"`);
    if (!APPROVALS.includes(t.approval)) p.push(`${at}.approval: one of ${APPROVALS.join("|")}`);
    if (!PRIORITIES.includes(t.priority)) p.push(`${at}.priority: one of ${PRIORITIES.join("|")}`);
    for (const k of ["requiredAr", "dependsOn", "decisions", "affectedElements", "expectedFiles", "endpoints", "databaseChangesAr", "stepsAr", "testsAr", "acceptanceCriteriaAr", "definitionOfDoneAr"])
      if (!isStrArr(t[k])) p.push(`${at}.${k}: string[]`);
    if (isStrArr(t.acceptanceCriteriaAr) && t.acceptanceCriteriaAr.length === 0) p.push(`${at}.acceptanceCriteriaAr: at least one criterion`);
    if (isStrArr(t.decisions)) {
      for (const d of t.decisions) if (!decisionIds.has(d)) p.push(`${at}.decisions: unknown "${d}"`);
    }
  });
  for (const t of tasks)
    if (isObj(t) && isStrArr(t.dependsOn)) {
      for (const d of t.dependsOn) if (d.startsWith("PM-") && !taskIds.has(d)) p.push(`proposedTasks (${String(t.id)}).dependsOn: unknown "${d}"`);
    }
  if (!isObj(input.progress)) p.push("progress: object required");
  else {
    const w = input.progress.dimensionWeights;
    const ok = (d) => d === "tasks" && w && isObj(w) && w[d] === void 0 || isObj(w) && typeof w[d] === "number" && w[d] >= 0;
    if (!isObj(w) || !DIMENSIONS.every(ok)) p.push("progress.dimensionWeights: a number \u2265 0 for every dimension (tasks optional)");
    const c = input.progress.partialCredit;
    if (typeof c !== "number" || c < 0 || c > 1) p.push("progress.partialCredit: number in 0..1");
  }
  if (p.length) throw new ProductMapError(p);
  return input;
}

// ../shared/src/status.ts
var DIMENSION_LABELS_AR = {
  backend: "\u0627\u0644\u062E\u0627\u062F\u0645",
  database: "\u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A",
  frontend: "\u0627\u0644\u0648\u0627\u062C\u0647\u0629",
  tests: "\u0627\u0644\u0627\u062E\u062A\u0628\u0627\u0631\u0627\u062A",
  integration: "\u0627\u0644\u062A\u0643\u0627\u0645\u0644 \u0648\u0627\u0644\u062A\u062D\u0642\u0642",
  tasks: "\u0627\u0644\u0645\u0647\u0627\u0645 \u0627\u0644\u0645\u0631\u062A\u0628\u0637\u0629"
};

// ../engine/src/glob.ts
var cache = /* @__PURE__ */ new Map();
function globToRegExp(glob) {
  const hit = cache.get(glob);
  if (hit) return hit;
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*") {
      if (glob[i + 1] === "*") {
        const slash = glob[i + 2] === "/";
        re += slash ? "(?:.*/)?" : ".*";
        i += slash ? 2 : 1;
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else if (c === "{") {
      const end = glob.indexOf("}", i);
      if (end < 0) {
        re += "{";
        continue;
      }
      re += "(?:" + glob.slice(i + 1, end).split(",").map(escape).join("|") + ")";
      i = end;
    } else re += escape(c);
  }
  const out2 = new RegExp("^" + re + "$");
  cache.set(glob, out2);
  return out2;
}
function escape(s) {
  return s.replace(/[.+^${}()|[\]\\]/g, "\\$&");
}
function matchGlob(path, glob) {
  return globToRegExp(glob).test(path);
}

// ../engine/src/assess.ts
var DEFAULT_PROGRESS = {
  dimensionWeights: { backend: 0.3, database: 0.1, frontend: 0.3, tests: 0.15, integration: 0.15, tasks: 0.15 },
  partialCredit: 0.5
};
var DIMS = ["backend", "database", "frontend", "tests", "integration", "tasks"];
var DIM_AR = DIMENSION_LABELS_AR;
function weightOf(cfg, d) {
  return cfg.dimensionWeights[d] ?? DEFAULT_PROGRESS.dimensionWeights[d];
}
function dimScore(a, partialCredit) {
  if (typeof a.score === "number") return a.score;
  return a.state === "done" ? 1 : a.state === "partial" ? partialCredit : 0;
}
var LAYER_AR = { backend: "\u0627\u0644\u062E\u0627\u062F\u0645", database: "\u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A", frontend: "\u0627\u0644\u0648\u0627\u062C\u0647\u0629" };
var emptyCounts = () => ({
  completed: 0,
  "in-progress": 0,
  "not-implemented": 0,
  unverified: 0,
  "pending-decision": 0
});
var round1 = (n) => Math.round(n * 10) / 10;
var uniq = (xs) => [...new Set(xs)];
function hasAnyLink(n) {
  const l = n.links;
  return !!(l.modules?.length || l.features?.length || l.tasks?.length || l.paths?.length || l.elements?.length || l.endpoints?.length || l.routes?.length || l.models?.length);
}
function modelKey(el) {
  return `${el.db?.schema ?? el.app ?? "academy"}.${el.name}`;
}
function assess(input) {
  const { snapshot, sources, map, github, claims } = input;
  const commit = snapshot.commit;
  const cfg = map?.progress ?? DEFAULT_PROGRESS;
  const warnings = [...sources.warnings];
  const blobBase = `${input.repoUrl}/blob/${commit}`;
  const moduleById = new Map(sources.modules.map((m) => [m.id, m]));
  const taskById = new Map(sources.tasks.map((t) => [t.id, t]));
  const nodes = map?.nodes ?? [];
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const childrenOf = /* @__PURE__ */ new Map();
  for (const n of nodes) if (n.parent) (childrenOf.get(n.parent) ?? childrenOf.set(n.parent, []).get(n.parent)).push(n);
  for (const list2 of childrenOf.values()) list2.sort((a, b) => a.order - b.order);
  const openPrs = (github?.pullRequests ?? []).filter((p) => p.state === "open");
  const activeClaims = claims.filter((c) => c.state === "active");
  const ci = latestCi(github, commit);
  const modulePatterns = Object.entries(map?.modulePaths ?? {});
  const modulesOf = (el) => {
    const isModel = el.kind === "prisma-model" || el.kind === "prisma-enum";
    const key = isModel ? `model:${modelKey(el)}` : el.file;
    const out2 = [];
    for (const [mod, patterns] of modulePatterns) {
      if (patterns.some((p) => isModel ? p.startsWith("model:") && matchGlob(key, p) : !p.startsWith("model:") && matchGlob(key, p))) out2.push(mod);
    }
    return out2;
  };
  const elementModules = new Map(snapshot.elements.map((el) => [el.id, modulesOf(el)]));
  const controllersOfEndpoint = (patterns) => snapshot.endpoints.filter((e) => patterns.some((p) => p.endsWith("*") ? e.id.startsWith(p.slice(0, -1)) || e.path.startsWith(p.slice(0, -1)) : e.id === p)).map((e) => e.controllerId);
  const nodeElements = /* @__PURE__ */ new Map();
  for (const n of nodes) {
    const set = /* @__PURE__ */ new Set();
    const l = n.links;
    const byPath = !!(l.paths?.length || l.models?.length || l.elements?.length || l.endpoints?.length || l.routes?.length);
    for (const el of snapshot.elements) {
      const isModel = el.kind === "prisma-model" || el.kind === "prisma-enum";
      if (isModel ? l.models?.includes(modelKey(el)) : l.paths?.some((p) => matchGlob(el.file, p))) set.add(el.id);
      else if (l.elements?.includes(el.id)) set.add(el.id);
      else if (!byPath && l.modules?.length && elementModules.get(el.id).some((m) => l.modules.includes(m))) set.add(el.id);
    }
    if (l.endpoints?.length) for (const id of controllersOfEndpoint(l.endpoints)) set.add(id);
    if (l.routes?.length) {
      for (const r of snapshot.routes) if (r.componentId && l.routes.includes(r.path)) set.add(r.componentId);
    }
    nodeElements.set(n.id, set);
  }
  const elementNodes = /* @__PURE__ */ new Map();
  for (const [nodeId, set] of nodeElements) for (const id of set) (elementNodes.get(id) ?? elementNodes.set(id, []).get(id)).push(nodeId);
  const nodesOfTask = /* @__PURE__ */ new Map();
  for (const n of nodes) for (const t of n.links.tasks ?? []) (nodesOfTask.get(t) ?? nodesOfTask.set(t, []).get(t)).push(n.id);
  const prsOfTask = (id) => (github?.pullRequests ?? []).filter((p) => p.taskIds.includes(id));
  const taskViews = sources.tasks.map((t) => {
    const deps = t.dependsOn.map((d) => {
      const dt = taskById.get(d);
      return { id: d, status: dt ? dt.status : "unknown", found: !!dt };
    });
    return {
      ...t,
      ready: deps.every((d) => d.status === "done"),
      dependencyStates: deps,
      activeClaim: activeClaims.find((c) => c.taskId === t.id) ?? null,
      pullRequests: prsOfTask(t.id).map((p) => ({ number: p.number, state: p.state, url: p.url })),
      nodeIds: nodesOfTask.get(t.id) ?? []
    };
  });
  const taskViewById = new Map(taskViews.map((t) => [t.id, t]));
  const team = map?.team ?? [];
  const ownersOfFile = (file) => team.filter((m) => m.assignments.some((a) => a.paths?.some((p) => matchGlob(file, p)))).map((m) => m.id);
  const accepted = (mods, layer) => {
    const recs = mods.map((m) => moduleById.get(m)).filter((m) => !!m);
    if (recs.length === 0) return { ok: false, refs: [], missing: mods };
    const missing = recs.filter((m) => !m.acceptance[layer]).map((m) => m.id);
    return { ok: missing.length === 0, refs: uniq(recs.flatMap((m) => m.acceptance.refs)), missing };
  };
  const moduleEvidence = (mods) => mods.map((m) => moduleById.get(m)).filter((m) => !!m).flatMap((m) => {
    const ev = [
      {
        kind: "module-matrix",
        ref: m.id,
        titleAr: `${m.id} \u0641\u064A \u0645\u0635\u0641\u0648\u0641\u0629 \u0627\u0644\u0648\u062D\u062F\u0627\u062A (8.0): ${m.matrixStatus}`,
        url: `${blobBase}/${m.source.file}?plain=1#L${m.source.line}`,
        detailAr: m.matrixNote.slice(0, 300)
      }
    ];
    if (m.completion)
      ev.push({
        kind: "module-acceptance",
        ref: m.id,
        titleAr: `${m.id} \u0641\u064A \xAB\u0645\u0627 \u0627\u0643\u062A\u0645\u0644\xBB (TASKS.md \xA74): ${m.completion.statusRaw.slice(0, 120)}`,
        detailAr: m.completion.evidenceRaw.slice(0, 300)
      });
    return ev;
  });
  const featureEvidence = (files) => sources.features.filter((f) => f.files.some((pat) => files.some((file) => fileMatches(file, pat)))).slice(0, 6).map((f) => ({
    kind: "feature-matrix",
    ref: f.id,
    titleAr: `${f.id} ${f.titleAr.slice(0, 80)} \u2014 ${f.status}`,
    url: `${blobBase}/${f.source.file}?plain=1#L${f.source.line}`
  }));
  const elementViews = snapshot.elements.map((el) => {
    const mods = elementModules.get(el.id);
    const nodeIds = elementNodes.get(el.id) ?? [];
    const layerKey = el.layer === "frontend" ? "frontend" : "backend";
    const evidence = [
      { kind: "code-on-main", ref: commit.slice(0, 7), titleAr: `\u0645\u0648\u062C\u0648\u062F \u0641\u064A ${input.branch} \u0639\u0646\u062F ${commit.slice(0, 7)}`, url: `${blobBase}/${el.file}#L${el.line}` },
      ...moduleEvidence(mods),
      ...featureEvidence([el.file])
    ];
    const prs = openPrs.filter((p) => p.files?.includes(el.file));
    const openWork = prs.map((p) => ({ kind: "pull-request", ref: `#${p.number}`, titleAr: `PR \u0645\u0641\u062A\u0648\u062D \u064A\u0639\u062F\u0651\u0644 \u0627\u0644\u0645\u0644\u0641: ${p.title}`, url: p.url }));
    const memberIds = new Set(ownersOfFile(el.file));
    for (const nid of nodeIds)
      for (const tid of nodeById.get(nid)?.links.tasks ?? []) {
        const t = taskById.get(tid);
        if (t && t.status !== "done") {
          t.memberIds.forEach((m) => memberIds.add(m));
          if (!openWork.some((w2) => w2.ref === t.id)) openWork.push({ kind: "task", ref: t.id, titleAr: t.titleAr.slice(0, 160) });
        }
      }
    let status;
    const acc = accepted(mods, layerKey);
    if (mods.length === 0 && nodeIds.length === 0) {
      status = {
        state: "unverified",
        reasonsAr: ["\u0627\u0644\u0645\u0644\u0641 \u0645\u0648\u062C\u0648\u062F \u0641\u064A main \u0644\u0643\u0646 \u0644\u0627 \u064A\u0631\u0628\u0637\u0647 \u0623\u064A \u062A\u0648\u062B\u064A\u0642 \u0628\u0648\u062D\u062F\u0629 \u0623\u0648 \u0645\u064A\u0632\u0629 \u0641\u064A \u062E\u0631\u064A\u0637\u0629 \u0627\u0644\u0645\u0646\u062A\u062C."],
        evidence,
        dimensions: {},
        progress: null,
        openWork
      };
    } else if (mods.length === 0) {
      status = {
        state: "unverified",
        reasonsAr: ["\u0645\u0631\u062A\u0628\u0637 \u0628\u0645\u064A\u0632\u0629 \u0641\u064A \u062E\u0631\u064A\u0637\u0629 \u0627\u0644\u0645\u0646\u062A\u062C\u060C \u0644\u0643\u0646 \u0644\u0627 \u062A\u0648\u062C\u062F \u0648\u062D\u062F\u0629 MOD \u0645\u0648\u062B\u0642\u0629 \u064A\u064F\u0642\u0631\u0623 \u0645\u0646\u0647\u0627 \u0642\u0628\u0648\u0644\u0647."],
        evidence,
        dimensions: {},
        progress: null,
        openWork
      };
    } else if (acc.ok) {
      status = {
        state: "completed",
        reasonsAr: [
          `\u0645\u062F\u0645\u0648\u062C \u0641\u064A ${input.branch} \u0648\u0645\u0642\u0628\u0648\u0644: ${mods.join("\u060C ")} (${LAYER_AR[el.layer]})${acc.refs.length ? ` \u2014 ${acc.refs.slice(0, 3).join("\u060C ")}` : ""}.`,
          ...prs.length ? [`\u064A\u0648\u062C\u062F ${prs.length} PR \u0645\u0641\u062A\u0648\u062D \u064A\u0639\u062F\u0651\u0644 \u0647\u0630\u0627 \u0627\u0644\u0645\u0644\u0641.`] : []
        ],
        evidence,
        dimensions: { [el.layer === "frontend" ? "frontend" : el.layer === "database" ? "database" : "backend"]: { state: "done", reasonAr: "\u0645\u062F\u0645\u0648\u062C \u0648\u0645\u0642\u0628\u0648\u0644" } },
        progress: 100,
        openWork
      };
    } else {
      status = {
        state: "in-progress",
        reasonsAr: [
          `\u0645\u062F\u0645\u0648\u062C \u0641\u064A ${input.branch}\u060C \u0648\u0644\u0645 \u064A\u064F\u0633\u062C\u064E\u0651\u0644 \u0642\u0628\u0648\u0644 \u0627\u0644\u0645\u0627\u0644\u0643 \u0644\u0637\u0628\u0642\u0629 ${LAYER_AR[el.layer]} \u0641\u064A ${acc.missing.join("\u060C ")}.`,
          ...prs.length ? [`\u064A\u0648\u062C\u062F ${prs.length} PR \u0645\u0641\u062A\u0648\u062D \u064A\u0639\u062F\u0651\u0644 \u0647\u0630\u0627 \u0627\u0644\u0645\u0644\u0641.`] : []
        ],
        evidence,
        dimensions: { [el.layer === "frontend" ? "frontend" : el.layer === "database" ? "database" : "backend"]: { state: "partial", reasonAr: "\u0645\u062F\u0645\u0648\u062C \u062F\u0648\u0646 \u0642\u0628\u0648\u0644 \u0645\u0633\u062C\u064E\u0651\u0644" } },
        progress: round1(cfg.partialCredit * 100),
        openWork
      };
    }
    return { ...el, status, moduleIds: mods, nodeIds, memberIds: [...memberIds].sort() };
  });
  const elementViewById = new Map(elementViews.map((e) => [e.id, e]));
  const relatedTests = (els, n) => {
    const areas = new Set(els.filter((e) => e.layer !== "database").map((e) => `${e.layer === "frontend" ? "frontend" : "backend"}:${e.area}`));
    return snapshot.tests.filter((t) => areas.has(`${t.layer}:${t.area}`) || (n.links.paths ?? []).some((p) => matchGlob(t.file, p)));
  };
  const apiCallTargets = new Set(snapshot.relations.filter((r) => r.via === "api-call").map((r) => r.to));
  const nodeStatus = /* @__PURE__ */ new Map();
  const nodeMembers = /* @__PURE__ */ new Map();
  const assessLeaf = (n) => {
    const els = [...nodeElements.get(n.id) ?? []].map((id) => elementViewById.get(id)).filter(Boolean);
    const be = els.filter((e) => e.layer === "backend");
    const db = els.filter((e) => e.layer === "database");
    const fe = els.filter((e) => e.layer === "frontend");
    const mods = uniq([...n.links.modules ?? [], ...els.flatMap((e) => e.moduleIds)]).sort();
    const accBe = accepted(mods, "backend");
    const accFe = accepted(mods, "frontend");
    const hint = (prefix) => (n.links.paths ?? []).some((p) => p.startsWith(prefix));
    const applicable = new Set(
      n.dimensions ?? [
        be.length || hint("backend/") || n.links.endpoints?.length ? "backend" : null,
        db.length || n.links.models?.length ? "database" : null,
        fe.length || hint("frontend/") || n.links.routes?.length ? "frontend" : null
      ].filter((x) => !!x)
    );
    if (!n.dimensions) {
      if (applicable.has("backend") || applicable.has("frontend")) applicable.add("tests");
      if (applicable.has("backend") && applicable.has("frontend")) applicable.add("integration");
    }
    const tasks = (n.links.tasks ?? []).map((id) => taskById.get(id)).filter((t) => !!t);
    const unknownTasks = (n.links.tasks ?? []).filter((id) => !taskById.has(id));
    const openTasks = tasks.filter((t) => t.status !== "done");
    const files = els.map((e) => e.file);
    const prs = openPrs.filter((p) => p.files?.some((f) => files.includes(f)) || p.taskIds.some((id) => n.links.tasks?.includes(id)));
    const nodeClaims = activeClaims.filter((c) => n.links.tasks?.includes(c.taskId));
    const tests = relatedTests(els, n);
    const dims = {};
    const set = (d, state2, reasonAr) => {
      if (applicable.has(d)) dims[d] = { state: state2, reasonAr };
    };
    set("backend", be.length ? accBe.ok ? "done" : "partial" : "missing", be.length ? accBe.ok ? `${be.length} \u0639\u0646\u0635\u0631\u0627\u064B \u0641\u064A \u0627\u0644\u062E\u0627\u062F\u0645\u060C \u0645\u0642\u0628\u0648\u0644 (${accBe.refs.slice(0, 2).join("\u060C ") || mods.join("\u060C ")})` : `${be.length} \u0639\u0646\u0635\u0631\u0627\u064B \u0641\u064A \u0627\u0644\u062E\u0627\u062F\u0645 \u062F\u0648\u0646 \u0642\u0628\u0648\u0644 \u0645\u0633\u062C\u064E\u0651\u0644 \u0644\u0640 ${accBe.missing.join("\u060C ") || "\u0648\u062D\u062F\u062A\u0647"}` : "\u0644\u0627 \u064A\u0648\u062C\u062F \u0643\u0648\u062F \u062E\u0627\u062F\u0645 \u0645\u0631\u062A\u0628\u0637 \u0628\u0639\u062F");
    set("database", db.length ? accBe.ok ? "done" : "partial" : "missing", db.length ? `${db.length} \u0646\u0645\u0648\u0630\u062C\u0627\u064B/\u062A\u0639\u062F\u0627\u062F\u0627\u064B \u0641\u064A Prisma${accBe.ok ? "\u060C \u0645\u0642\u0628\u0648\u0644" : " \u062F\u0648\u0646 \u0642\u0628\u0648\u0644 \u0645\u0633\u062C\u064E\u0651\u0644"}` : "\u0644\u0627 \u062C\u062F\u0627\u0648\u0644 \u0645\u0631\u062A\u0628\u0637\u0629 \u0628\u0639\u062F");
    set("frontend", fe.length ? accFe.ok ? "done" : "partial" : "missing", fe.length ? accFe.ok ? `${fe.length} \u0639\u0646\u0635\u0631\u0627\u064B \u0641\u064A \u0627\u0644\u0648\u0627\u062C\u0647\u0629\u060C \u0645\u0642\u0628\u0648\u0644` : `${fe.length} \u0639\u0646\u0635\u0631\u0627\u064B \u0641\u064A \u0627\u0644\u0648\u0627\u062C\u0647\u0629 \u062F\u0648\u0646 \u0642\u0628\u0648\u0644 \u0645\u0633\u062C\u064E\u0651\u0644 \u0644\u0644\u0634\u0627\u0634\u0627\u062A` : "\u0644\u0627 \u0634\u0627\u0634\u0627\u062A \u0645\u0631\u062A\u0628\u0637\u0629 \u0628\u0639\u062F");
    const ciOk = ci?.conclusion === "success";
    set(
      "tests",
      tests.length ? ciOk ? "done" : "partial" : "missing",
      tests.length ? `${tests.length} \u0645\u0644\u0641 \u0627\u062E\u062A\u0628\u0627\u0631 (${tests.reduce((a, t) => a + t.testCount, 0)} \u062D\u0627\u0644\u0629)\u061B CI \u0639\u0644\u0649 ${commit.slice(0, 7)}: ${ci?.conclusion ?? "\u063A\u064A\u0631 \u0645\u0639\u0631\u0648\u0641"}` : "\u0644\u0627 \u0645\u0644\u0641\u0627\u062A \u0627\u062E\u062A\u0628\u0627\u0631 \u0645\u0631\u062A\u0628\u0637\u0629"
    );
    const calls = be.some((e) => apiCallTargets.has(e.id));
    const verified = (n.links.acceptance?.length ?? 0) > 0 || accBe.ok && accFe.ok;
    const codeDims = ["backend", "database", "frontend"].some((d) => applicable.has(d));
    if (codeDims) {
      const integState = calls || !applicable.has("frontend") || !applicable.has("backend") ? verified ? "done" : "partial" : "missing";
      set(
        "integration",
        be.length || fe.length ? integState : "missing",
        calls ? verified ? `\u0627\u0644\u0648\u0627\u062C\u0647\u0629 \u062A\u0633\u062A\u062F\u0639\u064A \u0627\u0644\u062E\u0627\u062F\u0645 \u0648\u0645\u0633\u0627\u0631 \u0627\u0644\u0642\u0628\u0648\u0644 \u0645\u0648\u062B\u064E\u0651\u0642${n.links.acceptance?.length ? ` (${n.links.acceptance.join("\u060C ")})` : ""}` : "\u0627\u0644\u0648\u0627\u062C\u0647\u0629 \u062A\u0633\u062A\u062F\u0639\u064A \u0627\u0644\u062E\u0627\u062F\u0645\u060C \u0648\u0644\u0627 \u0642\u0628\u0648\u0644 \u0645\u0648\u062B\u064E\u0651\u0642 \u0644\u0644\u0631\u062D\u0644\u0629" : be.length && fe.length ? "\u0644\u0627 \u0627\u0633\u062A\u062F\u0639\u0627\u0621 \u0645\u0648\u062B\u064E\u0651\u0642 \u0645\u0646 \u0627\u0644\u0648\u0627\u062C\u0647\u0629 \u0625\u0644\u0649 \u0646\u0642\u0627\u0637 \u0647\u0630\u0647 \u0627\u0644\u0645\u064A\u0632\u0629" : verified ? "\u0637\u0628\u0642\u0629 \u0648\u0627\u062D\u062F\u0629\u060C \u0648\u0642\u0628\u0648\u0644\u0647\u0627 \u0645\u0648\u062B\u064E\u0651\u0642" : "\u0644\u0627 \u0642\u0628\u0648\u0644 \u0645\u0648\u062B\u064E\u0651\u0642"
      );
    } else if (n.links.features?.length || n.links.modules?.length && !n.links.paths?.length) {
      const feats = (n.links.features ?? []).map((id) => sources.features.find((f) => f.id === id)).filter((f) => !!f);
      const featOk = feats.length > 0 && feats.every((f) => f.status === "IMPLEMENTED");
      const featSome = feats.some((f) => f.status === "IMPLEMENTED" || f.status === "PARTIALLY_IMPLEMENTED");
      const modsOk = (n.links.modules ?? []).length > 0 && accepted(n.links.modules ?? [], "backend").ok;
      applicable.add("integration");
      set(
        "integration",
        featOk || modsOk ? "done" : featSome ? "partial" : "missing",
        [feats.length ? `\u0645\u0635\u0641\u0648\u0641\u0629 \u0627\u0644\u0645\u064A\u0632\u0627\u062A: ${feats.map((f) => `${f.id} ${f.status}`).join("\u060C ")}` : "", modsOk ? `\u0627\u0644\u0648\u062D\u062F\u0627\u062A \u0645\u0642\u0628\u0648\u0644\u0629: ${(n.links.modules ?? []).join("\u060C ")}` : ""].filter(Boolean).join("\u061B ") || "\u0644\u0627 \u062F\u0644\u064A\u0644 \u0645\u0648\u062B\u064E\u0651\u0642"
      );
    }
    if (tasks.length) {
      applicable.add("tasks");
      const done = tasks.filter((t) => t.status === "done").length;
      const started = tasks.some((t) => t.status === "in-progress");
      dims.tasks = {
        state: done === tasks.length ? "done" : done > 0 || started ? "partial" : "missing",
        score: done / tasks.length,
        reasonAr: `${done} \u0645\u0646 ${tasks.length} \u0645\u0647\u0645\u0629 \u0645\u0631\u062A\u0628\u0637\u0629 \u0645\u0646\u062C\u0632\u0629${openTasks.length ? ` \u2014 \u0645\u0641\u062A\u0648\u062D\u0629: ${openTasks.map((t) => `${t.id} (${t.statusRaw})`).join("\u060C ")}` : ""}`
      };
    }
    let wsum = 0;
    let acc = 0;
    for (const d of DIMS) {
      const a = dims[d];
      if (!a) continue;
      const w2 = weightOf(cfg, d);
      wsum += w2;
      acc += w2 * dimScore(a, cfg.partialCredit);
    }
    const progress2 = wsum > 0 ? round1(acc / wsum * 100) : 0;
    const openWork = [
      ...openTasks.map((t) => ({ kind: "task", ref: t.id, titleAr: `${t.statusRaw}: ${t.titleAr.slice(0, 140)}` })),
      ...prs.map((p) => ({ kind: "pull-request", ref: `#${p.number}`, titleAr: p.title, url: p.url })),
      ...nodeClaims.map((c) => ({ kind: "claim", ref: c.taskId, titleAr: `${c.userName} \u0628\u062F\u0623 \u0627\u0644\u0639\u0645\u0644 (${c.startedAt.slice(0, 10)})` }))
    ];
    const evidence = [
      ...moduleEvidence(mods),
      ...(n.links.features ?? []).map((id) => {
        const f = sources.features.find((x) => x.id === id);
        return { kind: "feature-matrix", ref: id, titleAr: f ? `${id} ${f.titleAr.slice(0, 80)} \u2014 ${f.status}` : `${id} (\u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F \u0641\u064A \u0627\u0644\u0645\u0635\u0641\u0648\u0641\u0629)`, url: f ? `${blobBase}/${f.source.file}?plain=1#L${f.source.line}` : void 0 };
      }),
      ...tasks.map((t) => ({ kind: "task", ref: t.id, titleAr: `${t.id}: ${t.statusRaw}`, url: `${blobBase}/${t.source.file}?plain=1#L${t.source.line}` })),
      ...(n.links.acceptance ?? []).map((a) => ({ kind: "document", ref: a, titleAr: `\u0642\u0628\u0648\u0644/\u062A\u062D\u0642\u0642 \u0645\u0648\u062B\u064E\u0651\u0642: ${a}` })),
      ...(n.links.issues ?? []).map((i) => ({ kind: "issue", ref: `#${i}`, titleAr: `GitHub #${i}`, url: `${input.repoUrl}/issues/${i}` }))
    ];
    nodeMembers.set(n.id, uniq([...tasks.flatMap((t) => t.memberIds), ...els.flatMap((e) => e.memberIds)]).sort());
    const reasons = [];
    let state;
    if (n.approval === "proposed") {
      state = "pending-decision";
      reasons.push(`\u0645\u0642\u062A\u0631\u062D \u063A\u064A\u0631 \u0645\u0639\u062A\u0645\u062F \u0628\u0639\u062F${n.pendingDecisions?.length ? ` \u2014 \u064A\u0646\u062A\u0638\u0631: ${n.pendingDecisions.join("\u060C ")}` : ""}\u061B \u0644\u0627 \u064A\u064F\u062D\u062A\u0633\u0628 \u0641\u064A \u0646\u0633\u0628\u0629 \u0627\u0644\u0646\u0637\u0627\u0642 \u0627\u0644\u0645\u0639\u062A\u0645\u062F.`);
    } else if (!hasAnyLink(n) && !n.dimensions?.length) {
      state = "unverified";
      reasons.push("\u0644\u0627 \u064A\u0648\u062C\u062F \u0631\u0628\u0637 \u0645\u0648\u062B\u0651\u0642 \u0628\u0647\u0630\u0647 \u0627\u0644\u0645\u064A\u0632\u0629 (\u0645\u0644\u0641\u0627\u062A \u0623\u0648 \u0648\u062D\u062F\u0627\u062A \u0623\u0648 \u0645\u0647\u0627\u0645) \u2014 \u0627\u0644\u062D\u0627\u0644\u0629 \u063A\u064A\u0631 \u0645\u062A\u062D\u0642\u064E\u0651\u0642\u0629.");
    } else if (!hasAnyLink(n)) {
      state = "not-implemented";
      reasons.push("\u0645\u062A\u0637\u0644\u0628 \u0645\u0639\u062A\u0645\u062F \u0644\u0627 \u064A\u0631\u062A\u0628\u0637 \u0628\u0647 \u0643\u0648\u062F \u0648\u0644\u0627 \u0645\u0647\u0645\u0629 \u0641\u064A TASKS.md \u0628\u0639\u062F (\u062D\u0633\u0628 \u062E\u0631\u064A\u0637\u0629 \u0627\u0644\u0645\u0646\u062A\u062C).");
    } else {
      const states = DIMS.map((d) => dims[d]?.state).filter((s) => !!s);
      const allDone = states.length > 0 && states.every((s) => s === "done");
      const allMissing = states.every((s) => s === "missing");
      const active = openTasks.some((t) => t.status === "in-progress") || prs.length > 0 || nodeClaims.length > 0;
      if (allDone && openTasks.length === 0) {
        state = "completed";
        reasons.push("\u0643\u0644 \u0627\u0644\u0623\u0628\u0639\u0627\u062F \u0627\u0644\u0645\u0646\u0637\u0628\u0642\u0629 \u0645\u062F\u0645\u0648\u062C\u0629 \u0641\u064A main \u0648\u0645\u0642\u0628\u0648\u0644\u0629\u060C \u0648\u0644\u0627 \u0645\u0647\u0627\u0645 \u0645\u0641\u062A\u0648\u062D\u0629 \u0645\u0631\u062A\u0628\u0637\u0629.");
      } else if (allMissing && !active) {
        state = "not-implemented";
        reasons.push("\u0645\u062A\u0637\u0644\u0628 \u0645\u0639\u062A\u0645\u062F \u0644\u0627 \u064A\u0648\u062C\u062F \u0644\u0647 \u0643\u0648\u062F \u0641\u064A main \u0628\u0639\u062F.");
      } else {
        state = "in-progress";
        for (const d of DIMS) {
          const a = dims[d];
          if (a && a.state !== "done") reasons.push(`${DIM_AR[d]}: ${a.reasonAr}`);
        }
        if (openTasks.length) reasons.push(`\u0645\u0647\u0627\u0645 \u0645\u0641\u062A\u0648\u062D\u0629: ${openTasks.map((t) => `${t.id} (${t.statusRaw})`).join("\u060C ")}`);
      }
    }
    if (unknownTasks.length) reasons.push(`\u0645\u0647\u0627\u0645 \u0645\u0630\u0643\u0648\u0631\u0629 \u0641\u064A \u0627\u0644\u062E\u0631\u064A\u0637\u0629 \u0648\u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F\u0629 \u0641\u064A TASKS.md: ${unknownTasks.join("\u060C ")}`);
    return { state, reasonsAr: reasons, evidence, dimensions: dims, progress: progress2, openWork };
  };
  const visit = (n) => {
    const kids = childrenOf.get(n.id) ?? [];
    if (kids.length === 0) {
      const s2 = assessLeaf(n);
      nodeStatus.set(n.id, s2);
      return s2;
    }
    const childStates = kids.map((k) => ({ k, s: visit(k) }));
    const approvedKids = childStates.filter((c) => c.k.approval === "approved");
    const counts = emptyCounts();
    for (const c of childStates) counts[c.s.state]++;
    let state;
    if (n.approval === "proposed" || approvedKids.length === 0) state = childStates.length && childStates.every((c) => c.s.state === "pending-decision") ? "pending-decision" : approvedKids.length === 0 ? "pending-decision" : "unverified";
    else if (approvedKids.every((c) => c.s.state === "completed")) state = "completed";
    else if (approvedKids.every((c) => c.s.state === "not-implemented")) state = "not-implemented";
    else if (approvedKids.every((c) => c.s.state === "unverified")) state = "unverified";
    else state = "in-progress";
    const w2 = (k) => k.weight ?? 1;
    const scored = approvedKids.filter((c) => c.s.progress !== null);
    const wsum = scored.reduce((a, c) => a + w2(c.k), 0);
    const progress2 = wsum > 0 ? round1(scored.reduce((a, c) => a + w2(c.k) * (c.s.progress ?? 0), 0) / wsum) : null;
    const s = {
      state,
      reasonsAr: [
        `\u0627\u0644\u0623\u062C\u0632\u0627\u0621: ${Object.entries(counts).filter(([, v]) => v > 0).map(([k, v]) => `${v} ${STATE_AR[k]}`).join("\u060C ")}.`
      ],
      evidence: [],
      dimensions: {},
      progress: progress2,
      openWork: childStates.flatMap((c) => c.s.openWork).slice(0, 30)
    };
    nodeStatus.set(n.id, s);
    nodeMembers.set(n.id, uniq(kids.flatMap((k) => nodeMembers.get(k.id) ?? [])).sort());
    return s;
  };
  for (const root of nodes.filter((n) => n.parent === null)) visit(root);
  const nodeViews = nodes.slice().sort((a, b) => a.order - b.order).map((n) => ({ ...n, status: nodeStatus.get(n.id), childIds: (childrenOf.get(n.id) ?? []).map((k) => k.id), memberIds: nodeMembers.get(n.id) ?? [] }));
  const proposedElements = nodes.flatMap(
    (n) => (n.proposedElements ?? []).map((pe) => ({
      ...pe,
      proposed: true,
      nodeId: n.id,
      status: {
        state: "pending-decision",
        reasonsAr: [`\u062A\u0635\u0645\u064A\u0645 \u0645\u0642\u062A\u0631\u062D \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F \u0641\u064A \u0627\u0644\u0643\u0648\u062F${pe.decision ? ` \u2014 \u064A\u0639\u062A\u0645\u062F \u0639\u0644\u0649 \u0627\u0644\u0642\u0631\u0627\u0631 ${pe.decision}` : ""}.`],
        evidence: [],
        dimensions: {},
        progress: null,
        openWork: []
      }
    }))
  );
  const leaves = nodes.filter((n) => (childrenOf.get(n.id) ?? []).length === 0 && n.parent !== null && n.approval !== "out-of-scope");
  const approvedLeaves = leaves.filter((n) => n.approval === "approved");
  const leafScore = (n) => {
    const s = nodeStatus.get(n.id);
    return s.state === "unverified" ? 0 : (s.progress ?? 0) / 100;
  };
  const metric = (key, labelAr, items, scoreOf, methodAr) => {
    let total = 0;
    let sum = 0;
    let done = 0;
    let partial = 0;
    const ids = [];
    for (const n of items) {
      const sc = scoreOf(n);
      if (sc === null) continue;
      const w2 = n.weight ?? 1;
      total += w2;
      sum += w2 * sc;
      if (sc >= 1) done += w2;
      else if (sc > 0) partial += w2;
      ids.push(n.id);
    }
    return { key, labelAr, percent: total > 0 ? round1(sum / total * 100) : null, done, partial, total, items: ids, methodAr };
  };
  const dimMetric = (d) => (n) => {
    const a = nodeStatus.get(n.id).dimensions[d];
    if (!a || a.state === "not-applicable") return null;
    return dimScore(a, cfg.partialCredit);
  };
  const w = Object.fromEntries(DIMS.map((d) => [d, weightOf(cfg, d)]));
  const featureMethod = `\u0646\u0633\u0628\u0629 \u0643\u0644 \u0645\u064A\u0632\u0629 = (${DIMS.map((d) => `${DIM_AR[d]}\xD7${w[d]}`).join(" + ")}) \xF7 \u0645\u062C\u0645\u0648\u0639 \u0623\u0648\u0632\u0627\u0646 \u0627\u0644\u0623\u0628\u0639\u0627\u062F \u0627\u0644\u0645\u0646\u0637\u0628\u0642\u0629\u061B \u0627\u0644\u0628\u064F\u0639\u062F \u0627\u0644\u0645\u0643\u062A\u0645\u0644 \u0648\u0627\u0644\u0645\u0642\u0628\u0648\u0644 = 1\u060C \u0627\u0644\u0645\u062F\u0645\u0648\u062C \u063A\u064A\u0631 \u0627\u0644\u0645\u0642\u0628\u0648\u0644 = ${cfg.partialCredit}\u060C \u063A\u064A\u0631 \u0627\u0644\u0645\u0648\u062C\u0648\u062F = 0\u060C \u0648\xAB\u0627\u0644\u0645\u0647\u0627\u0645 \u0627\u0644\u0645\u0631\u062A\u0628\u0637\u0629\xBB = \u0646\u0633\u0628\u0629 \u0627\u0644\u0645\u0646\u062C\u0632 \u0645\u0646\u0647\u0627. \u0627\u0644\u0645\u064A\u0632\u0629 \u063A\u064A\u0631 \u0627\u0644\u0645\u062A\u062D\u0642\u064E\u0651\u0642\u0629 = 0.`;
  const tagged = (tag) => approvedLeaves.filter((n) => n.areas.includes(tag));
  const AREA_LABELS = [
    ["admin-dashboard", "\u0644\u0648\u062D\u0629 \u0627\u0644\u0645\u062F\u064A\u0631"],
    ["teacher-dashboard", "\u0644\u0648\u062D\u0629 \u0627\u0644\u0645\u062F\u0631\u0633"],
    ["student-dashboard", "\u0644\u0648\u062D\u0629 \u0627\u0644\u0637\u0627\u0644\u0628"],
    ["school-system", "\u0627\u0644\u0646\u0638\u0627\u0645 \u0627\u0644\u0645\u062F\u0631\u0633\u064A"],
    ["course-system", "\u0646\u0638\u0627\u0645 \u0627\u0644\u062F\u0648\u0631\u0627\u062A"],
    ["public-website", "\u0627\u0644\u0645\u0648\u0642\u0639 \u0627\u0644\u0639\u0627\u0645"]
  ];
  const approvedMetrics = [
    metric("overall", "\u0646\u0633\u0628\u0629 \u0627\u0644\u0625\u0646\u062C\u0627\u0632 \u0627\u0644\u0643\u0644\u064A\u0629 (\u0627\u0644\u0646\u0637\u0627\u0642 \u0627\u0644\u0645\u0639\u062A\u0645\u062F)", approvedLeaves, leafScore, `\u0645\u062A\u0648\u0633\u0637 \u0645\u0648\u0632\u0648\u0646 \u0644\u0646\u0633\u0628 \u0627\u0644\u0645\u064A\u0632\u0627\u062A \u0627\u0644\u0645\u0639\u062A\u0645\u062F\u0629 \u0627\u0644\u0637\u0631\u0641\u064A\u0629 (${approvedLeaves.length} \u0645\u064A\u0632\u0629\u060C \u0643\u0644 \u0645\u064A\u0632\u0629 \u062A\u064F\u062D\u0633\u0628 \u0645\u0631\u0629 \u0648\u0627\u062D\u062F\u0629). ${featureMethod}`),
    metric("backend", "\u0625\u0646\u062C\u0627\u0632 \u0627\u0644\u062E\u0627\u062F\u0645", approvedLeaves, dimMetric("backend"), "\u0645\u062A\u0648\u0633\u0637 \u0628\u064F\u0639\u062F \xAB\u0627\u0644\u062E\u0627\u062F\u0645\xBB \u0641\u064A \u0627\u0644\u0645\u064A\u0632\u0627\u062A \u0627\u0644\u0645\u0639\u062A\u0645\u062F\u0629 \u0627\u0644\u062A\u064A \u064A\u0646\u0637\u0628\u0642 \u0639\u0644\u064A\u0647\u0627."),
    metric("frontend", "\u0625\u0646\u062C\u0627\u0632 \u0627\u0644\u0648\u0627\u062C\u0647\u0629", approvedLeaves, dimMetric("frontend"), "\u0645\u062A\u0648\u0633\u0637 \u0628\u064F\u0639\u062F \xAB\u0627\u0644\u0648\u0627\u062C\u0647\u0629\xBB \u0641\u064A \u0627\u0644\u0645\u064A\u0632\u0627\u062A \u0627\u0644\u0645\u0639\u062A\u0645\u062F\u0629 \u0627\u0644\u062A\u064A \u064A\u0646\u0637\u0628\u0642 \u0639\u0644\u064A\u0647\u0627."),
    metric("database", "\u0625\u0646\u062C\u0627\u0632 \u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A", approvedLeaves, dimMetric("database"), "\u0645\u062A\u0648\u0633\u0637 \u0628\u064F\u0639\u062F \xAB\u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A\xBB \u0641\u064A \u0627\u0644\u0645\u064A\u0632\u0627\u062A \u0627\u0644\u0645\u0639\u062A\u0645\u062F\u0629 \u0627\u0644\u062A\u064A \u064A\u0646\u0637\u0628\u0642 \u0639\u0644\u064A\u0647\u0627."),
    metric("integration", "\u0625\u0646\u062C\u0627\u0632 \u0627\u0644\u062A\u0643\u0627\u0645\u0644", approvedLeaves, dimMetric("integration"), "\u0645\u062A\u0648\u0633\u0637 \u0628\u064F\u0639\u062F \xAB\u0627\u0644\u062A\u0643\u0627\u0645\u0644 \u0648\u0627\u0644\u062A\u062D\u0642\u0642\xBB: \u0627\u0633\u062A\u062F\u0639\u0627\u0621 \u0627\u0644\u0648\u0627\u062C\u0647\u0629 \u0644\u0646\u0642\u0627\u0637 \u0627\u0644\u062E\u0627\u062F\u0645 \u0645\u0639 \u0642\u0628\u0648\u0644 \u0645\u0648\u062B\u064E\u0651\u0642 \u0644\u0644\u0631\u062D\u0644\u0629\u060C \u0623\u0648 \u0627\u0644\u062F\u0644\u064A\u0644 \u0627\u0644\u0645\u0648\u062B\u064E\u0651\u0642 \u0644\u0645\u0627 \u0644\u0627 \u0643\u0648\u062F \u0644\u0647."),
    metric("tasks", "\u0625\u0646\u062C\u0627\u0632 \u0627\u0644\u0645\u0647\u0627\u0645 \u0627\u0644\u0645\u0631\u062A\u0628\u0637\u0629", approvedLeaves, dimMetric("tasks"), "\u0645\u062A\u0648\u0633\u0637 \u0646\u0633\u0628\u0629 \u0627\u0644\u0645\u0647\u0627\u0645 \u0627\u0644\u0645\u0646\u062C\u0632\u0629 (TASKS.md) \u0641\u064A \u0627\u0644\u0645\u064A\u0632\u0627\u062A \u0627\u0644\u0645\u0639\u062A\u0645\u062F\u0629 \u0627\u0644\u0645\u0631\u062A\u0628\u0637\u0629 \u0628\u0645\u0647\u0627\u0645."),
    metric("tests", "\u0625\u0646\u062C\u0627\u0632 \u0627\u0644\u0627\u062E\u062A\u0628\u0627\u0631\u0627\u062A", approvedLeaves, dimMetric("tests"), `\u0645\u062A\u0648\u0633\u0637 \u0628\u064F\u0639\u062F \xAB\u0627\u0644\u0627\u062E\u062A\u0628\u0627\u0631\u0627\u062A\xBB: \u0645\u0644\u0641\u0627\u062A \u0627\u062E\u062A\u0628\u0627\u0631 \u0645\u0631\u062A\u0628\u0637\u0629 + \u0646\u062A\u064A\u062C\u0629 CI \u0639\u0644\u0649 \u0627\u0644\u0640 commit \u0627\u0644\u0645\u0642\u064A\u064E\u0651\u0645 (${ci?.conclusion ?? "\u063A\u064A\u0631 \u0645\u0639\u0631\u0648\u0641\u0629"}).`),
    ...AREA_LABELS.map(([k, l]) => metric(k, l, tagged(k), leafScore, `\u0645\u062A\u0648\u0633\u0637 \u0645\u0648\u0632\u0648\u0646 \u0644\u0644\u0645\u064A\u0632\u0627\u062A \u0627\u0644\u0645\u0639\u062A\u0645\u062F\u0629 \u0627\u0644\u0645\u0648\u0633\u0648\u0645\u0629 \xAB${l}\xBB. ${featureMethod}`))
  ];
  const visionLeaves = leaves.filter((n) => n.approval === "approved" || n.approval === "proposed");
  const progress = {
    commit,
    computedAt: input.now,
    approved: approvedMetrics,
    vision: metric("vision", "\u0627\u0644\u062A\u0635\u0648\u0631 \u0627\u0644\u0645\u0633\u062A\u0647\u062F\u0641 (\u064A\u0634\u0645\u0644 \u0627\u0644\u0645\u0642\u062A\u0631\u062D\u0627\u062A \u063A\u064A\u0631 \u0627\u0644\u0645\u0639\u062A\u0645\u062F\u0629)", visionLeaves, (n) => n.approval === "proposed" ? leafScoreRaw(n) : leafScore(n), "\u0643\u0627\u0644\u0646\u0633\u0628\u0629 \u0627\u0644\u0643\u0644\u064A\u0629\u060C \u0645\u0639 \u0625\u0636\u0627\u0641\u0629 \u0627\u0644\u0645\u064A\u0632\u0627\u062A \u0627\u0644\u0645\u0642\u062A\u0631\u062D\u0629 \u063A\u064A\u0631 \u0627\u0644\u0645\u0639\u062A\u0645\u062F\u0629 \u0628\u0646\u0633\u0628\u062A\u0647\u0627 \u0627\u0644\u062D\u0627\u0644\u064A\u0629 (\u063A\u0627\u0644\u0628\u0627\u064B 0)."),
    config: { dimensionWeights: w, partialCredit: cfg.partialCredit }
  };
  function leafScoreRaw(n) {
    return (nodeStatus.get(n.id)?.progress ?? 0) / 100;
  }
  const claimedByOther = (id) => activeClaims.some((c) => c.taskId === id);
  const item = (t, whyAr) => ({
    taskId: t.id,
    titleAr: t.titleAr,
    memberIds: t.memberIds,
    ownerRaw: t.ownerRaw,
    status: t.status,
    whyAr,
    dependsOn: t.dependencyStates.map((d) => ({ id: d.id, done: d.status === "done" })),
    refs: t.refs
  });
  const startNow = [];
  for (const block of sources.nextNow) {
    for (const it of block.items) {
      const candidate = it.taskIds.map((id) => taskViewById.get(id)).find((t) => t && t.status !== "done" && t.status !== "waiting" && t.ready);
      if (!candidate) continue;
      const skipped = block.items.filter((x) => x.rank < it.rank).map((x) => x.taskIds.join("/"));
      startNow.push(
        item(
          candidate,
          `\u0627\u0644\u0623\u0648\u0644 \u0627\u0644\u0642\u0627\u0628\u0644 \u0644\u0644\u0628\u062F\u0621 \u0641\u064A \u0642\u0627\u0626\u0645\u0629 \xAB\u0627\u0644\u062A\u0627\u0644\u064A \u0627\u0644\u0622\u0646\xBB \u0644\u0640 ${block.headingAr} (\u0627\u0644\u0628\u0646\u062F ${it.rank})\u061B \u0627\u0639\u062A\u0645\u0627\u062F\u064A\u0627\u062A\u0647 \u0645\u0646\u062C\u0632\u0629${candidate.activeClaim ? ` \u2014 \u0645\u0633\u062C\u064E\u0651\u0644 \u0628\u062F\u0624\u0647 \u0628\u0627\u0633\u0645 ${candidate.activeClaim.userName}` : ""}${skipped.length ? `\u061B \u0627\u0644\u0628\u0646\u0648\u062F \u0627\u0644\u0623\u0633\u0628\u0642 (${skipped.join("\u060C ")}) \u0645\u0646\u062C\u0632\u0629 \u0623\u0648 \u0645\u062A\u0648\u0642\u0641\u0629` : ""}.`
        )
      );
      break;
    }
  }
  const startIds = new Set(startNow.map((s) => s.taskId));
  const open = taskViews.filter((t) => t.status !== "done");
  const parallel = open.filter((t) => !startIds.has(t.id) && t.ready && (t.status === "next" || t.status === "planned" || t.status === "in-progress") && !claimedByOther(t.id)).map((t) => item(t, t.status === "in-progress" ? "\u062C\u0627\u0631\u064D \u0627\u0644\u0639\u0645\u0644 \u0639\u0644\u064A\u0647 \u0648\u0627\u0639\u062A\u0645\u0627\u062F\u064A\u0627\u062A\u0647 \u0645\u0646\u062C\u0632\u0629" : "\u0627\u0639\u062A\u0645\u0627\u062F\u064A\u0627\u062A\u0647 \u0645\u0646\u062C\u0632\u0629 \u0648\u0644\u0627 \u0623\u062D\u062F \u0633\u062C\u0651\u0644 \u0628\u062F\u0621\u0647"));
  const waiting = open.filter((t) => !t.ready && t.status !== "waiting" && t.status !== "needs-confirmation").map((t) => item(t, `\u064A\u0646\u062A\u0638\u0631: ${t.dependencyStates.filter((d) => d.status !== "done").map((d) => `${d.id} (${d.found ? TASK_STATUS_AR[d.status] ?? d.status : "\u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F \u0641\u064A TASKS.md"})`).join("\u060C ")}`));
  const blocked = open.filter((t) => t.status === "waiting" || t.status === "needs-confirmation").map((t) => item(t, `${t.statusRaw}${t.statusNote ? ` \u2014 ${t.statusNote.slice(0, 220)}` : ""}`));
  const pendingMapDecisions = (map?.decisions ?? []).filter((d) => d.status === "pending");
  const decisionsNeeded = [
    ...pendingMapDecisions.map((d) => ({
      id: d.id,
      titleAr: d.titleAr,
      blocks: uniq([...nodes.filter((n) => n.pendingDecisions?.includes(d.id)).map((n) => n.id), ...(map?.proposedTasks ?? []).filter((t) => t.decisions.includes(d.id)).map((t) => t.id)])
    })),
    ...sources.decisions.filter((d) => d.kind === "task-wait").map((d) => ({ id: d.id, titleAr: d.titleAr, blocks: [d.id.replace(/^WAIT:/, "")] })),
    ...sources.decisions.filter((d) => d.kind === "roadmap-decision" && d.status === "proposed").map((d) => ({ id: d.id, titleAr: `${d.id}: ${d.titleAr}`, blocks: [] }))
  ];
  const currentStage = sources.stages.find((s) => s.status !== "done");
  const nextStage = currentStage ? sources.stages[sources.stages.indexOf(currentStage) + 1] : void 0;
  const next = {
    startNow,
    parallel,
    waiting,
    blocked,
    decisionsNeeded,
    nextPhaseAr: currentStage ? `\u0627\u0644\u0645\u0631\u062D\u0644\u0629 \u0627\u0644\u062C\u0627\u0631\u064A\u0629: ${currentStage.nameAr} (${currentStage.statusRaw}). \u0628\u0639\u062F\u0647\u0627: ${nextStage ? `${nextStage.nameAr} \u2014 ${nextStage.contentAr}` : "\u0644\u0627 \u0645\u0631\u062D\u0644\u0629 \u062A\u0627\u0644\u064A\u0629 \u0645\u0648\u062B\u064E\u0651\u0642\u0629"}.` : "\u0643\u0644 \u0627\u0644\u0645\u0631\u0627\u062D\u0644 \u0627\u0644\u0645\u0648\u062B\u064E\u0651\u0642\u0629 \u0641\u064A TASKS.md \xA71 \u0645\u0646\u062C\u0632\u0629."
  };
  const decisions = [
    ...pendingMapDecisions.concat((map?.decisions ?? []).filter((d) => d.status !== "pending")).map((d) => ({
      id: d.id,
      titleAr: d.titleAr,
      status: d.status === "pending" ? "pending" : d.status,
      kind: "product-map",
      date: null,
      detailAr: d.questionAr,
      source: d.source,
      proposal: d,
      blocks: decisionsNeeded.find((x) => x.id === d.id)?.blocks ?? []
    })),
    ...sources.decisions.map((d) => ({
      id: d.id,
      titleAr: d.titleAr,
      status: d.status,
      kind: d.kind,
      date: d.date ?? null,
      detailAr: d.detailAr ?? null,
      source: `${d.source.file}:${d.source.line}`,
      proposal: null,
      blocks: d.kind === "task-wait" ? [d.id.replace(/^WAIT:/, "")] : []
    }))
  ];
  const teamViews = team.map((m) => {
    const mine = taskViews.filter((t) => t.memberIds.includes(m.id));
    const logins = new Set(m.github.map((g) => g.toLowerCase()));
    const prs = (github?.pullRequests ?? []).filter((p) => logins.has(p.author.toLowerCase()) || p.memberIds.includes(m.id));
    const openMine = prs.filter((p) => p.state === "open");
    const issues = (github?.issues ?? []).filter((i) => i.memberIds.includes(m.id) || i.assignees.some((a) => logins.has(a.toLowerCase())));
    const activity = [
      ...prs.map((p) => ({ at: p.updatedAt, titleAr: `PR #${p.number}: ${p.title}`, url: p.url })),
      ...issues.map((i) => ({ at: i.updatedAt, titleAr: `#${i.number}: ${i.title}`, url: i.url }))
    ].sort((a, b) => b.at.localeCompare(a.at));
    const areaIds = uniq(mine.flatMap((t) => t.nodeIds).flatMap((id) => nodeById.get(id)?.areas ?? []));
    return {
      member: m,
      tasks: {
        done: mine.filter((t) => t.status === "done"),
        inProgress: mine.filter((t) => t.status === "in-progress" || !!t.activeClaim),
        upcoming: mine.filter((t) => (t.status === "next" || t.status === "planned") && !t.activeClaim),
        blocked: mine.filter((t) => t.status === "waiting" || t.status === "needs-confirmation")
      },
      openPullRequests: openMine,
      awaitingReview: openMine.filter((p) => !p.draft),
      areas: areaIds,
      lastActivity: activity[0] ?? null
    };
  });
  const nodeCounts = emptyCounts();
  for (const n of leaves) nodeCounts[nodeStatus.get(n.id).state]++;
  const elementCounts = emptyCounts();
  for (const e of elementViews) elementCounts[e.status.state]++;
  for (const pe of proposedElements) elementCounts[pe.status.state]++;
  const nameOf = (n) => `${n.nameAr}`;
  const summaryAr = {
    completed: approvedLeaves.filter((n) => nodeStatus.get(n.id).state === "completed").map(nameOf),
    inProgress: approvedLeaves.filter((n) => nodeStatus.get(n.id).state === "in-progress").map((n) => `${nameOf(n)} \u2014 ${nodeStatus.get(n.id).progress ?? 0}%`),
    remaining: [
      ...approvedLeaves.filter((n) => nodeStatus.get(n.id).state === "not-implemented").map(nameOf),
      ...approvedLeaves.filter((n) => nodeStatus.get(n.id).state === "unverified").map((n) => `${nameOf(n)} (\u063A\u064A\u0631 \u0645\u062A\u062D\u0642\u064E\u0651\u0642)`)
    ]
  };
  if (!map) warnings.push("\u0644\u0627 \u062A\u0648\u062C\u062F \u062E\u0631\u064A\u0637\u0629 \u0645\u0646\u062A\u062C \u0641\u064A \u0627\u0644\u0645\u0633\u062A\u0648\u062F\u0639 (docs/project-map/product-map.json): \u0643\u0644 \u0627\u0644\u0639\u0646\u0627\u0635\u0631 \u063A\u064A\u0631 \u0645\u062A\u062D\u0642\u064E\u0651\u0642\u0629.");
  const unmapped = elementViews.filter((e) => e.status.state === "unverified").length;
  if (unmapped) warnings.push(`${unmapped} \u0639\u0646\u0635\u0631\u0627\u064B \u0641\u064A \u0627\u0644\u0643\u0648\u062F \u0628\u0644\u0627 \u0631\u0628\u0637 \u0628\u0648\u062D\u062F\u0629 \u0645\u0648\u062B\u064E\u0651\u0642\u0629.`);
  return {
    commit,
    elements: elementViews,
    proposedElements,
    nodes: nodeViews,
    tasks: taskViews,
    decisions,
    team: teamViews,
    progress,
    next,
    counts: { nodes: nodeCounts, elements: elementCounts },
    summaryAr,
    warnings
  };
}
var TASK_STATUS_AR = {
  done: "\u062A\u0645",
  "in-progress": "\u062C\u0627\u0631\u064D",
  next: "\u0627\u0644\u062A\u0627\u0644\u064A",
  planned: "\u0645\u062E\u0637\u0651\u0637",
  waiting: "\u064A\u0646\u062A\u0638\u0631",
  "needs-confirmation": "\u064A\u062D\u062A\u0627\u062C \u062A\u0623\u0643\u064A\u062F",
  unknown: "\u063A\u064A\u0631 \u0645\u0639\u0631\u0648\u0641\u0629"
};
var STATE_AR = {
  completed: "\u0645\u0643\u062A\u0645\u0644",
  "in-progress": "\u0642\u064A\u062F \u0627\u0644\u062A\u0646\u0641\u064A\u0630",
  "not-implemented": "\u063A\u064A\u0631 \u0645\u0646\u0641\u064E\u0651\u0630",
  unverified: "\u063A\u064A\u0631 \u0645\u062A\u062D\u0642\u064E\u0651\u0642",
  "pending-decision": "\u0628\u0627\u0646\u062A\u0638\u0627\u0631 \u0642\u0631\u0627\u0631"
};
function fileMatches(file, pattern) {
  const p = pattern.replace(/^\.\//, "");
  if (!p.includes("/")) return false;
  if (p.includes("*") || p.includes("{")) return matchGlob(file, p);
  if (p.endsWith("/")) return file.startsWith(p);
  return file === p;
}
function latestCi(github, commit) {
  if (!github) return null;
  const forCommit = github.ciRuns.filter((r) => r.headSha === commit);
  const pool = forCommit.length ? forCommit : [];
  if (pool.length === 0) return null;
  const failed = pool.find((r) => r.conclusion && r.conclusion !== "success" && r.conclusion !== "skipped");
  const pending = pool.find((r) => r.status !== "completed");
  return { conclusion: failed ? failed.conclusion : pending ? null : "success", url: (failed ?? pool[0]).url, headSha: commit };
}

// src/center.ts
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
var CenterError = class extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
  status;
  code;
  details;
};
function connectCenter() {
  let url = process.env.PROJECT_CENTER_URL ?? "";
  let token = process.env.PROJECT_CENTER_TOKEN ?? "";
  let projectId = process.env.PROJECT_CENTER_PROJECT ?? "articode-academy";
  const file = join(homedir(), ".articode", "project-map.json");
  if ((!url || !token) && existsSync(file)) {
    try {
      const cfg = JSON.parse(readFileSync(file, "utf8"));
      url ||= cfg.url ?? "";
      token ||= cfg.token ?? "";
      projectId = cfg.project ?? projectId;
    } catch {
    }
  }
  if (!url || !token) return null;
  const base = url.replace(/\/+$/, "");
  return {
    url: base,
    projectId,
    async request(method, path, body) {
      let res;
      try {
        res = await fetch(`${base}${path}`, {
          method,
          headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...body !== void 0 ? { "Content-Type": "application/json" } : {} },
          body: body !== void 0 ? JSON.stringify(body) : void 0
        });
      } catch {
        throw new CenterError(0, "network_error", `\u062A\u0639\u0630\u0651\u0631 \u0627\u0644\u0627\u062A\u0635\u0627\u0644 \u0628\u0645\u0631\u0643\u0632 \u0627\u0644\u0645\u0634\u0631\u0648\u0639 (${base}).`);
      }
      const text = await res.text();
      const data = text ? JSON.parse(text) : void 0;
      if (!res.ok) {
        const err = data?.error;
        throw new CenterError(res.status, err?.code ?? "http_error", err?.messageAr ?? `HTTP ${res.status}`, err?.details);
      }
      return data;
    }
  };
}

// src/github.ts
async function openPullRequestsMentioning(slug, id) {
  if (!slug) return null;
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "project-map-cli" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  try {
    const res = await fetch(`https://api.github.com/repos/${slug}/pulls?state=open&per_page=100`, { headers });
    if (!res.ok) return null;
    const prs = await res.json();
    const re = new RegExp(`(^|[^A-Za-z0-9-])${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^A-Za-z0-9-])`, "i");
    return prs.filter((p) => re.test(p.title) || re.test(p.head.ref) || re.test(p.body ?? "")).map((p) => ({ number: p.number, title: p.title, author: p.user.login, branch: p.head.ref, url: p.html_url, draft: p.draft }));
  } catch {
    return null;
  }
}

// src/repo.ts
import { execFileSync } from "node:child_process";
import { existsSync as existsSync2, readFileSync as readFileSync2 } from "node:fs";
import { join as join2, resolve } from "node:path";
function git(root, args) {
  try {
    return execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}
function openRepo(explicit) {
  const start = resolve(explicit ?? process.cwd());
  const root = git(start, ["rev-parse", "--show-toplevel"]) ?? start;
  if (!existsSync2(join2(root, DOC_PATHS.tasks))) {
    throw new Error(`\u0644\u0645 \u0623\u062C\u062F ${DOC_PATHS.tasks} \u0641\u064A ${root}. \u0634\u063A\u0651\u0644 \u0627\u0644\u0623\u062F\u0627\u0629 \u0645\u0646 \u062F\u0627\u062E\u0644 \u0645\u0633\u062A\u0648\u062F\u0639 \u0627\u0644\u0645\u0634\u0631\u0648\u0639 \u0623\u0648 \u0645\u0631\u0651\u0631 --repo <path>.`);
  }
  const originUrl = git(root, ["remote", "get-url", "origin"]);
  const m = originUrl ? /github\.com[/:]([^/]+)\/([^/.]+?)(?:\.git)?$/.exec(originUrl) : null;
  return {
    root,
    read: (p) => {
      const f = join2(root, p);
      return existsSync2(f) ? readFileSync2(f, "utf8") : null;
    },
    head: git(root, ["rev-parse", "HEAD"]) ?? "unknown",
    branch: git(root, ["rev-parse", "--abbrev-ref", "HEAD"]) ?? "unknown",
    originUrl,
    githubUrl: m ? `https://github.com/${m[1]}/${m[2]}` : null,
    slug: m ? `${m[1]}/${m[2]}` : null
  };
}
function load(repo) {
  let map = null;
  let mapError = null;
  const raw = repo.read(DOC_PATHS.productMap);
  if (raw !== null) {
    try {
      map = validateProductMap(JSON.parse(raw));
    } catch (e) {
      mapError = e instanceof Error ? e.message : String(e);
    }
  }
  const sources = parseSources(repo.read, repo.head, (map?.team ?? []).map((m) => ({ memberId: m.id, aliases: m.aliases })));
  return { sources, map, mapError };
}
function gitOut(repo, args) {
  return git(repo.root, args);
}

// src/tasksEdit.ts
import { readFileSync as readFileSync3, writeFileSync } from "node:fs";
import { join as join3 } from "node:path";
function setTaskStatus(root, line2, id, from, to, note) {
  const file = join3(root, "docs/TASKS.md");
  const text = readFileSync3(file, "utf8");
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const all = text.split(eol);
  const row = all[line2 - 1];
  if (row === void 0 || !row.includes(id)) throw new Error(`\u0627\u0644\u0633\u0637\u0631 ${line2} \u0644\u0627 \u064A\u062D\u0645\u0644 ${id} \u2014 \u0623\u0639\u062F \u0627\u0644\u0645\u0632\u0627\u0645\u0646\u0629 \u062B\u0645 \u062D\u0627\u0648\u0644.`);
  const cells = splitRow(row);
  const statusIdx = findStatusCell(cells);
  if (statusIdx < 0) throw new Error(`\u0644\u0645 \u0623\u062C\u062F \u062E\u0644\u064A\u0629 \u0627\u0644\u062D\u0627\u0644\u0629 \u0641\u064A \u0635\u0641 ${id}.`);
  const cell = cells[statusIdx];
  const m = /^`([^`]+)`(.*)$/s.exec(cell);
  const current = m ? m[1].trim() : "";
  if (!from.some((f) => current.startsWith(f))) throw new Error(`\u062D\u0627\u0644\u0629 ${id} \u0627\u0644\u062D\u0627\u0644\u064A\u0629 \xAB${current}\xBB \u2014 \u0644\u0627 \u0623\u063A\u064A\u0651\u0631\u0647\u0627 \u062A\u0644\u0642\u0627\u0626\u064A\u0627\u064B \u0625\u0644\u0649 \xAB${to}\xBB.`);
  const rest = note !== void 0 ? ` \u2014 ${note}` : m?.[2] ?? "";
  const replaced = `\`${to}\`${rest}`;
  const start = nthCellStart(row, statusIdx);
  const end = row.indexOf(cell, start) + cell.length;
  const newRow = row.slice(0, row.indexOf(cell, start)) + replaced + row.slice(end);
  all[line2 - 1] = newRow;
  writeFileSync(file, all.join(eol), "utf8");
  return { before: row, after: newRow };
}
function findStatusCell(cells) {
  return cells.findIndex((c) => /^`(تم|جار|التالي|مخ|ينتظر|يحتاج تأكيد)/.test(c));
}
function nthCellStart(row, n) {
  let count = -1;
  let inCode = false;
  for (let i = 0; i < row.length; i++) {
    const c = row[i];
    if (c === "`") inCode = !inCode;
    if (c === "|" && !inCode) {
      count++;
      if (count === n) return i + 1;
    }
  }
  return 0;
}

// src/main.ts
var VERSION = "0.1.0";
function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const [k, inline] = a.slice(2).split("=", 2);
      const next = argv[i + 1];
      const value = inline ?? (next !== void 0 && !next.startsWith("--") ? (i++, next) : true);
      const prev = flags[k];
      if (prev === void 0) flags[k] = value;
      else flags[k] = [...Array.isArray(prev) ? prev : [String(prev)], String(value)];
    } else positional.push(a);
  }
  return { cmd: positional.shift() ?? "help", positional, flags };
}
var str = (v) => Array.isArray(v) ? v[v.length - 1] : typeof v === "string" ? v : void 0;
var list = (v) => v === void 0 || v === true ? [] : (Array.isArray(v) ? v : [String(v)]).flatMap((x) => x.split(",")).map((x) => x.trim()).filter(Boolean);
function out(json, data, human) {
  if (json) process.stdout.write(JSON.stringify(data, null, 2) + "\n");
  else human();
}
var EMPTY_SNAPSHOT = (commit) => ({
  schemaVersion: 1,
  repo: "",
  ref: "",
  commit,
  committedAt: null,
  generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
  analyzer: { version: "cli", mode: "full", durationMs: 0, filesParsed: 0, filesReused: 0, warnings: [] },
  elements: [],
  relations: [],
  endpoints: [],
  routes: [],
  migrations: [],
  tests: [],
  fileIndex: []
});
function localAssessment(repo, loaded, claims = []) {
  return assess({
    projectId: "local",
    repoUrl: repo.githubUrl ?? "https://github.com/unknown/unknown",
    branch: repo.branch,
    snapshot: EMPTY_SNAPSHOT(repo.head),
    sources: loaded.sources,
    map: loaded.map,
    github: null,
    claims,
    now: (/* @__PURE__ */ new Date()).toISOString()
  });
}
var STATUS_AR = {
  done: "\u062A\u0645",
  "in-progress": "\u062C\u0627\u0631\u064D",
  next: "\u0627\u0644\u062A\u0627\u0644\u064A",
  planned: "\u0645\u062E\u0637\u0651\u0637",
  waiting: "\u064A\u0646\u062A\u0638\u0631",
  "needs-confirmation": "\u064A\u062D\u062A\u0627\u062C \u062A\u0623\u0643\u064A\u062F",
  unknown: "\u061F"
};
function line(s = "") {
  process.stdout.write(s + "\n");
}
function printNext(next, member) {
  const keep = (memberIds) => !member || memberIds.includes(member);
  line("\u25B6 \u0627\u0628\u062F\u0623 \u0627\u0644\u0622\u0646");
  for (const s of next.startNow.filter((x) => keep(x.memberIds) || !member && true)) line(`  ${s.taskId} \u2014 ${s.titleAr.slice(0, 110)}
     \u0644\u0645\u0627\u0630\u0627: ${s.whyAr}`);
  const par = next.parallel.filter((x) => keep(x.memberIds));
  if (par.length) {
    line("\n\u21C9 \u0642\u0627\u0628\u0644\u0629 \u0644\u0644\u062A\u0646\u0641\u064A\u0630 \u0628\u0627\u0644\u062A\u0648\u0627\u0632\u064A");
    for (const s of par.slice(0, 15)) line(`  ${s.taskId} [${STATUS_AR[s.status]}] ${s.titleAr.slice(0, 100)}`);
  }
  const waiting = next.waiting.filter((x) => keep(x.memberIds));
  if (waiting.length) {
    line("\n\u23F3 \u0628\u0627\u0646\u062A\u0638\u0627\u0631 \u0645\u0647\u0627\u0645 \u0623\u062E\u0631\u0649");
    for (const s of waiting.slice(0, 15)) line(`  ${s.taskId} \u2014 ${s.whyAr}`);
  }
  const blocked = next.blocked.filter((x) => keep(x.memberIds));
  if (blocked.length) {
    line("\n\u26D4 \u0645\u062A\u0648\u0642\u0641\u0629");
    for (const s of blocked.slice(0, 20)) line(`  ${s.taskId} \u2014 ${s.whyAr.slice(0, 160)}`);
  }
  if (next.decisionsNeeded.length) {
    line("\n\u2753 \u0642\u0631\u0627\u0631\u0627\u062A \u0645\u0637\u0644\u0648\u0628\u0629 \u0645\u0646 \u0627\u0644\u0625\u062F\u0627\u0631\u0629");
    for (const d of next.decisionsNeeded.slice(0, 25)) line(`  ${d.id} \u2014 ${d.titleAr.slice(0, 110)}${d.blocks.length ? ` (\u062A\u0639\u0637\u0651\u0644: ${d.blocks.slice(0, 6).join("\u060C ")})` : ""}`);
  }
  line(`
\u21AA ${next.nextPhaseAr}`);
}
async function withCenter(center, fn) {
  if (!center) return null;
  try {
    return await fn(center);
  } catch (e) {
    if (e instanceof CenterError) {
      process.stderr.write(`\u062A\u062D\u0630\u064A\u0631: \u0645\u0631\u0643\u0632 \u0627\u0644\u0645\u0634\u0631\u0648\u0639 \u0623\u062C\u0627\u0628 ${e.status} ${e.code}: ${e.message}
`);
      return null;
    }
    throw e;
  }
}
function findTask(a, loaded, id) {
  const task = a.tasks.find((t) => t.id === id) ?? null;
  const proposed = loaded.map?.proposedTasks.find((t) => t.id === id) ?? null;
  return { task, proposed };
}
function branchFor(task, id) {
  const slug = id.toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  if (!task) return `docs/${slug}`;
  if (task.side === "frontend") return `frontend/${slug}`;
  if (task.side === "backend") return `backend/${slug}`;
  return `feature/${slug}`;
}
async function cmdStatus(repo, loaded, json, center) {
  const a = localAssessment(repo, loaded);
  const counts = {};
  for (const t of a.tasks) counts[t.status] = (counts[t.status] ?? 0) + 1;
  const overview = await withCenter(center, (c) => c.request("GET", `/api/projects/${c.projectId}/overview`));
  const data = {
    repo: repo.slug,
    branch: repo.branch,
    head: repo.head,
    tasks: { total: a.tasks.length, byStatus: counts },
    stages: loaded.sources.stages.map((s) => ({ name: s.nameAr, status: s.statusRaw })),
    pendingDecisions: a.next.decisionsNeeded.length,
    productMap: loaded.map ? { nodes: loaded.map.nodes.length, proposedTasks: loaded.map.proposedTasks.length } : null,
    productMapError: loaded.mapError,
    center: overview ? {
      url: center.url,
      sync: overview.project.sync.current,
      lastAttempt: overview.project.sync.lastAttempt,
      progress: overview.progress?.approved.map((m) => ({ key: m.key, label: m.labelAr, percent: m.percent })) ?? null
    } : null,
    warnings: loaded.sources.warnings
  };
  out(json, data, () => {
    line(`\u0627\u0644\u0645\u0633\u062A\u0648\u062F\u0639: ${repo.slug ?? repo.root} \u2014 \u0627\u0644\u0641\u0631\u0639 ${repo.branch} @ ${repo.head.slice(0, 7)}`);
    line(`\u0627\u0644\u0645\u0647\u0627\u0645 (${a.tasks.length}): ${Object.entries(counts).map(([k, v]) => `${STATUS_AR[k] ?? k} ${v}`).join("\u060C ")}`);
    line(`\u0627\u0644\u0645\u0631\u0627\u062D\u0644: ${loaded.sources.stages.map((s) => `${s.nameAr} [${s.statusRaw.split(" ")[0]}]`).join(" | ")}`);
    line(`\u0642\u0631\u0627\u0631\u0627\u062A \u0645\u0639\u0644\u0651\u0642\u0629: ${a.next.decisionsNeeded.length}`);
    if (loaded.mapError) line(`\u26A0 \u062E\u0631\u064A\u0637\u0629 \u0627\u0644\u0645\u0646\u062A\u062C \u063A\u064A\u0631 \u0635\u0627\u0644\u062D\u0629: ${loaded.mapError}`);
    else if (!loaded.map) line("\u26A0 \u0644\u0627 \u062A\u0648\u062C\u062F docs/project-map/product-map.json \u2014 \u0627\u0644\u062D\u0627\u0644\u0627\u062A \u0627\u0644\u0645\u062D\u0633\u0648\u0628\u0629 \u0645\u0646 \u0627\u0644\u0643\u0648\u062F \u062A\u062D\u062A\u0627\u062C\u0647\u0627.");
    if (overview) {
      const cur = overview.project.sync.current;
      line(`
\u0645\u0631\u0643\u0632 \u0627\u0644\u0645\u0634\u0631\u0648\u0639 (${center.url}): \u0622\u062E\u0631 \u0645\u0632\u0627\u0645\u0646\u0629 \u0646\u0627\u062C\u062D\u0629 ${cur ? `${cur.syncedAt} @ ${cur.commit.slice(0, 7)}` : "\u2014"}`);
      if (overview.project.sync.lastAttempt?.status === "failed") line(`  \u26A0 \u0622\u062E\u0631 \u0645\u062D\u0627\u0648\u0644\u0629 \u0641\u0634\u0644\u062A: ${overview.project.sync.lastAttempt.errorAr}`);
      for (const m of overview.progress?.approved ?? []) line(`  ${m.labelAr}: ${m.percent ?? "\u2014"}%`);
    } else line("\n(\u0646\u0633\u0628 \u0627\u0644\u0625\u0646\u062C\u0627\u0632 \u0648\u062D\u0627\u0644\u0627\u062A \u0627\u0644\u0643\u0648\u062F \u0645\u0646 \u0645\u0631\u0643\u0632 \u0627\u0644\u0645\u0634\u0631\u0648\u0639\u061B \u063A\u064A\u0631 \u0645\u0636\u0628\u0648\u0637 \u2014 PROJECT_CENTER_URL/PROJECT_CENTER_TOKEN.)");
    if (loaded.sources.warnings.length) line(`
\u062A\u062D\u0630\u064A\u0631\u0627\u062A \u0627\u0644\u0642\u0631\u0627\u0621\u0629: ${loaded.sources.warnings.length} (--json \u0644\u0644\u062A\u0641\u0627\u0635\u064A\u0644)`);
  });
}
async function cmdNext(repo, loaded, json, center, member) {
  const remote = await withCenter(center, (c) => c.request("GET", `/api/projects/${c.projectId}/next`));
  const next = remote ?? localAssessment(repo, loaded).next;
  out(json, { source: remote ? "center" : "local", member: member ?? null, next }, () => {
    line(remote ? `(\u0645\u0646 \u0645\u0631\u0643\u0632 \u0627\u0644\u0645\u0634\u0631\u0648\u0639 ${center.url})
` : "(\u0645\u062D\u0644\u064A\u0627\u064B \u0645\u0646 TASKS.md \u2014 \u0642\u062F \u0644\u0627 \u062A\u0638\u0647\u0631 \u0645\u0637\u0627\u0644\u0628\u0627\u062A \u0628\u062F\u0621 \u0627\u0644\u0639\u0645\u0644 \u0627\u0644\u062A\u064A \u0633\u062C\u0651\u0644\u0647\u0627 \u063A\u064A\u0631\u0643)\n");
    printNext(next, member);
  });
}
async function cmdTask(repo, loaded, json, center, id, useGithub) {
  const a = localAssessment(repo, loaded);
  const { task, proposed } = findTask(a, loaded, id);
  if (!task && !proposed) throw new Error(`\u0644\u0627 \u062A\u0648\u062C\u062F \u0645\u0647\u0645\u0629 \u0628\u0627\u0644\u0645\u0639\u0631\u0651\u0641 ${id} \u0641\u064A TASKS.md \u0648\u0644\u0627 \u0641\u064A \u0627\u0644\u0645\u0647\u0627\u0645 \u0627\u0644\u0645\u0642\u062A\u0631\u062D\u0629.`);
  const index = buildDocIndex(repo.read);
  const blobBase = repo.githubUrl ? `${repo.githubUrl}/blob/${repo.head}` : null;
  const refs = (task?.refs ?? []).map((r) => resolveRef(r, index, repo.read, blobBase));
  const remote = await withCenter(center, (c) => c.request("GET", `/api/projects/${c.projectId}/tasks/${encodeURIComponent(id)}`));
  const prs = useGithub ? await openPullRequestsMentioning(repo.slug, id) : null;
  const nodes = (loaded.map?.nodes ?? []).filter((n) => n.links.tasks?.includes(id) || n.id === proposed?.nodeId);
  const data = { task, proposed, refs, nodes: nodes.map((n) => ({ id: n.id, nameAr: n.nameAr, approval: n.approval })), openPullRequests: prs, center: remote ? { claims: remote.claims, reports: remote.reports } : null };
  out(json, data, () => {
    if (task) {
      line(`${task.id}${task.provisional ? " (\u0645\u0639\u0631\u0651\u0641 \u0645\u0624\u0642\u062A)" : ""} \u2014 ${task.titleAr}`);
      line(`\u0627\u0644\u062D\u0627\u0644\u0629: ${task.statusRaw}${task.statusNote ? ` \u2014 ${task.statusNote}` : ""}`);
      line(`\u0627\u0644\u0645\u0627\u0644\u0643: ${task.ownerRaw}${task.memberIds.length ? ` \u2192 ${task.memberIds.join("\u060C ")}` : " (\u0644\u0627 \u0639\u0636\u0648 \u0645\u0631\u0628\u0648\u0637 \u0628\u062A\u0643\u0644\u064A\u0641 \u0645\u0648\u062B\u0651\u0642)"}`);
      line(`\u0627\u0644\u0642\u0633\u0645: ${task.section.titleAr} \u2014 ${task.source.file}:${task.source.line}`);
      if (task.dependencyStates.length) line(`\u064A\u0639\u062A\u0645\u062F \u0639\u0644\u0649: ${task.dependencyStates.map((d) => `${d.id} [${d.found ? STATUS_AR[d.status] : "\u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F"}]`).join("\u060C ")} \u2192 ${task.ready ? "\u062C\u0627\u0647\u0632\u0629" : "\u063A\u064A\u0631 \u062C\u0627\u0647\u0632\u0629"}`);
    }
    if (proposed) {
      line(`${proposed.id} \u2014 ${proposed.titleAr}  [\u0645\u0642\u062A\u0631\u062D\u0629 \u2014 \u063A\u064A\u0631 \u0645\u0639\u062A\u0645\u062F\u0629]`);
      line(`\u0627\u0644\u0648\u0635\u0641: ${proposed.descriptionAr}
\u0627\u0644\u0633\u0628\u0628: ${proposed.reasonAr}
\u0627\u0644\u0623\u0648\u0644\u0648\u064A\u0629: ${proposed.priority}
\u0627\u0644\u0642\u0631\u0627\u0631\u0627\u062A: ${proposed.decisions.join("\u060C ") || "\u2014"}`);
      line("\u0645\u0639\u0627\u064A\u064A\u0631 \u0627\u0644\u0642\u0628\u0648\u0644:");
      for (const c of proposed.acceptanceCriteriaAr) line(`  - ${c}`);
      line("Definition of Done:");
      for (const c of proposed.definitionOfDoneAr) line(`  - ${c}`);
    }
    if (nodes.length) line(`\u0639\u0646\u0627\u0635\u0631 \u062E\u0631\u064A\u0637\u0629 \u0627\u0644\u0645\u0646\u062A\u062C: ${nodes.map((n) => `${n.id} (${n.nameAr})`).join("\u060C ")}`);
    for (const r of refs) {
      line(`
\u2500\u2500 \u0627\u0644\u0645\u0631\u062C\u0639 ${r.ref}: ${r.titleAr}${r.url ? `
   ${r.url}` : ""}`);
      if (r.excerpt) line(r.excerpt.split("\n").slice(0, 14).map((l) => `   ${l.slice(0, 220)}`).join("\n"));
    }
    if (prs) line(`
PRs \u0645\u0641\u062A\u0648\u062D\u0629 \u062A\u0630\u0643\u0631 ${id}: ${prs.length ? prs.map((p) => `#${p.number} (${p.author}, ${p.branch})`).join("\u060C ") : "\u0644\u0627 \u0634\u064A\u0621"}`);
    if (remote?.claims.length) line(`\u0645\u0637\u0627\u0644\u0628\u0627\u062A \u0628\u062F\u0621 \u0627\u0644\u0639\u0645\u0644: ${remote.claims.map((c) => `${c.userName} ${c.state} ${c.startedAt.slice(0, 10)}`).join("\u060C ")}`);
  });
}
async function cmdStart(repo, loaded, json, center, id, flags) {
  const a = localAssessment(repo, loaded);
  const { task, proposed } = findTask(a, loaded, id);
  if (!task && !proposed) throw new Error(`\u0644\u0627 \u062A\u0648\u062C\u062F \u0645\u0647\u0645\u0629 \u0628\u0627\u0644\u0645\u0639\u0631\u0651\u0641 ${id}.`);
  if (proposed && !task) throw new Error(`${id} \u0645\u0647\u0645\u0629 \u0645\u0642\u062A\u0631\u062D\u0629 \u063A\u064A\u0631 \u0645\u0639\u062A\u0645\u062F\u0629 \u2014 \u0644\u0627 \u064A\u0628\u062F\u0623 \u062A\u0646\u0641\u064A\u0630\u0647\u0627 \u0642\u0628\u0644 \u0642\u0631\u0627\u0631 \u0627\u0644\u0645\u062F\u064A\u0631 (${proposed.decisions.join("\u060C ") || "\u0627\u0639\u062A\u0645\u0627\u062F\u0647\u0627"}).`);
  const t = task;
  const problems = [];
  if (t.status === "done") problems.push("\u0627\u0644\u0645\u0647\u0645\u0629 \u0645\u0646\u062A\u0647\u064A\u0629 \u0641\u064A TASKS.md.");
  if (!t.ready) problems.push(`\u0627\u0639\u062A\u0645\u0627\u062F\u064A\u0627\u062A\u0647\u0627 \u063A\u064A\u0631 \u0645\u0646\u062C\u0632\u0629: ${t.dependencyStates.filter((d) => d.status !== "done").map((d) => d.id).join("\u060C ")}`);
  if (t.status === "waiting" || t.status === "needs-confirmation") problems.push(`\u062D\u0627\u0644\u062A\u0647\u0627 \xAB${t.statusRaw}\xBB: ${t.statusNote.slice(0, 160)}`);
  const prs = await openPullRequestsMentioning(repo.slug, id);
  if (prs?.length) problems.push(`PRs \u0645\u0641\u062A\u0648\u062D\u0629 \u062A\u0630\u0643\u0631\u0647\u0627: ${prs.map((p) => `#${p.number} (${p.author})`).join("\u060C ")}`);
  const force = flags.force === true;
  if (problems.length && !force) {
    out(json, { started: false, problems }, () => {
      line(`\u0644\u0646 \u0623\u0633\u062C\u0651\u0644 \u0628\u062F\u0621 ${id}:`);
      for (const p of problems) line(`  - ${p}`);
      line("\u0627\u0633\u062A\u062E\u062F\u0645 --force \u0641\u0642\u0637 \u0628\u0645\u0648\u0627\u0641\u0642\u0629 \u0635\u0631\u064A\u062D\u0629 \u0645\u0646 \u0627\u0644\u0645\u062F\u064A\u0631.");
    });
    process.exitCode = 2;
    return;
  }
  const branch = str(flags.branch) ?? branchFor(t, id);
  let claim = null;
  if (center) {
    try {
      claim = await center.request("POST", `/api/projects/${center.projectId}/tasks/${encodeURIComponent(id)}/claims`, { branch, noteAr: str(flags.note), force });
    } catch (e) {
      if (e instanceof CenterError && e.code === "task_claimed") {
        out(json, { started: false, problems: [e.message], holder: e.details }, () => line(`\u0645\u0637\u0648\u0651\u0631 \u0622\u062E\u0631 \u0633\u062C\u0651\u0644 \u0628\u062F\u0621 ${id}: ${e.message}`));
        process.exitCode = 2;
        return;
      }
      throw e;
    }
  }
  let edited = null;
  if (flags.mark === true) edited = setTaskStatus(repo.root, t.source.line, id, ["\u0627\u0644\u062A\u0627\u0644\u064A", "\u0645\u062E\u0637\u0651\u0637", "\u0645\u062E\u0637\u0637"], "\u062C\u0627\u0631\u064D", str(flags.note));
  out(json, { started: true, task: id, branch, claim, tasksMdEdited: !!edited, problemsOverridden: force ? problems : [] }, () => {
    line(`\u2714 \u0633\u064F\u062C\u0651\u0644 \u0628\u062F\u0621 ${id}${claim ? ` \u0641\u064A \u0645\u0631\u0643\u0632 \u0627\u0644\u0645\u0634\u0631\u0648\u0639 (${center.url})` : " \u0645\u062D\u0644\u064A\u0627\u064B \u0641\u0642\u0637 \u2014 \u0644\u0627 \u0633\u062C\u0644 \u0645\u0634\u062A\u0631\u0643 (\u0627\u0636\u0628\u0637 PROJECT_CENTER_URL \u0644\u064A\u0638\u0647\u0631 \u0644\u0628\u0642\u064A\u0629 \u0627\u0644\u0641\u0631\u064A\u0642)"}.`);
    line(`\u0627\u0644\u0641\u0631\u0639 \u0627\u0644\u0645\u0642\u062A\u0631\u062D: ${branch}
  git fetch origin && git switch -c ${branch} origin/main`);
    if (edited) line("\u0639\u064F\u062F\u0651\u0644\u062A \u062E\u0644\u064A\u0629 \u0627\u0644\u062D\u0627\u0644\u0629 \u0641\u064A docs/TASKS.md \u0625\u0644\u0649 \xAB\u062C\u0627\u0631\u064D\xBB \u2014 \u0627\u062C\u0639\u0644\u0647\u0627 \u0641\u064A PR \u0627\u0644\u0645\u0647\u0645\u0629 \u0646\u0641\u0633\u0647\u0627 (ADR-079).");
    line("\u062A\u0630\u0643\u064A\u0631: \u0644\u0627 \u062A\u062A\u062C\u0627\u0648\u0632 \u0646\u0637\u0627\u0642 \u0627\u0644\u0645\u0647\u0645\u0629\u060C \u0648\u062D\u062F\u0651\u062B \u0627\u0644\u0627\u062E\u062A\u0628\u0627\u0631\u0627\u062A \u0648\u0627\u0644\u062A\u0648\u062B\u064A\u0642\u060C \u0648\u0627\u0644\u062D\u0627\u0644\u0629 \u0644\u0627 \u062A\u0635\u064A\u0631 \xAB\u0645\u0643\u062A\u0645\u0644\xBB \u0625\u0644\u0627 \u0628\u0627\u0644\u062F\u0645\u062C \u0648\u0623\u062F\u0644\u0629 \u0627\u0644\u0642\u0628\u0648\u0644.");
  });
}
function parseTests(v) {
  return list(v).map((s) => {
    const m = /^(.+?):(\d+)\/(\d+)(?:\/(\d+))?$/.exec(s);
    if (!m) throw new Error(`--tests \u064A\u0623\u062E\u0630 \xAB\u0627\u0644\u0623\u0645\u0631:\u0646\u0627\u062C\u062D/\u0641\u0627\u0634\u0644[/\u0645\u062A\u062E\u0637\u0649]\xBB\u060C \u0645\u062B\u0644 "npm test:120/0/2" \u2014 \u0648\u0635\u0644 \xAB${s}\xBB.`);
    return { command: m[1], passed: Number(m[2]), failed: Number(m[3]), skipped: Number(m[4] ?? 0) };
  });
}
async function cmdReport(repo, loaded, json, center, id, flags) {
  const a = localAssessment(repo, loaded);
  const { task, proposed } = findTask(a, loaded, id);
  if (!task && !proposed) throw new Error(`\u0644\u0627 \u062A\u0648\u062C\u062F \u0645\u0647\u0645\u0629 \u0628\u0627\u0644\u0645\u0639\u0631\u0651\u0641 ${id}.`);
  const summary = str(flags.summary);
  if (!summary) throw new Error("--summary \u0645\u0637\u0644\u0648\u0628: \u0645\u0627\u0630\u0627 \u0623\u064F\u0646\u062C\u0632 \u0641\u064A \u0647\u0630\u0647 \u0627\u0644\u062C\u0644\u0633\u0629\u061F");
  const changed = flags["files-from-git"] === true ? gitOut(repo, ["diff", "--name-only", "origin/main...HEAD"])?.split("\n").filter(Boolean) ?? [] : [];
  const body = {
    kind: flags.result === true ? "result" : "progress",
    summaryAr: summary,
    tests: parseTests(flags.tests),
    files: [...list(flags.files), ...changed],
    elements: list(flags.elements),
    prs: list(flags.pr).map(Number).filter((n) => Number.isInteger(n) && n > 0),
    commits: list(flags.commit),
    remainingAr: list(flags.remaining),
    issuesAr: list(flags.issue)
  };
  let stored = null;
  let where;
  if (center) {
    stored = await center.request("POST", `/api/projects/${center.projectId}/tasks/${encodeURIComponent(id)}/reports`, body);
    where = `\u0645\u0631\u0643\u0632 \u0627\u0644\u0645\u0634\u0631\u0648\u0639 (${center.url})`;
  } else {
    const dir = join4(repo.root, ".project-map", "reports");
    mkdirSync(dir, { recursive: true });
    const file = join4(dir, `${id}-${(/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-")}.json`);
    writeFileSync2(file, JSON.stringify({ task: id, head: repo.head, branch: repo.branch, ...body }, null, 2));
    where = `${file} (\u0645\u062D\u0644\u064A\u061B \u0627\u0644\u0645\u062C\u0644\u062F .project-map/ \u0645\u0633\u062A\u062B\u0646\u0649 \u0645\u0646 git)`;
    stored = { file };
  }
  const failed = body.tests?.some((t) => t.failed > 0);
  out(json, { recorded: true, where, report: stored, warning: failed ? "tests_failed" : null }, () => {
    line(`\u2714 \u0633\u064F\u062C\u0651\u0644 \u062A\u0642\u0631\u064A\u0631 ${id} \u0641\u064A ${where}.`);
    if (failed) line("\u26A0 \u0641\u064A \u0627\u0644\u0627\u062E\u062A\u0628\u0627\u0631\u0627\u062A \u0641\u0634\u0644 \u2014 \u0644\u0627 \u062A\u064F\u0639\u0631\u0636 \u0627\u0644\u0645\u0647\u0645\u0629 \u0643\u062C\u0627\u0647\u0632\u0629.");
    line("\u0627\u0644\u062D\u0627\u0644\u0629 \u0644\u0627 \u062A\u062A\u063A\u064A\u0631 \u0628\u0627\u0644\u062A\u0642\u0631\u064A\u0631: \u062A\u0635\u064A\u0631 \xAB\u0645\u0643\u062A\u0645\u0644\xBB \u0628\u0639\u062F \u0627\u0644\u062F\u0645\u062C \u0641\u064A main \u0648\u0623\u062F\u0644\u0629 \u0627\u0644\u0642\u0628\u0648\u0644 \u0641\u064A \u0627\u0644\u062A\u0648\u062B\u064A\u0642.");
  });
}
async function cmdLink(json, center, id, pr) {
  if (!center) throw new Error("\u0631\u0628\u0637 PR \u0628\u0645\u0647\u0645\u0629 \u064A\u062D\u062A\u0627\u062C \u0645\u0631\u0643\u0632 \u0627\u0644\u0645\u0634\u0631\u0648\u0639\u061B \u0645\u062D\u0644\u064A\u0627\u064B \u0627\u0630\u0643\u0631 \u0645\u0639\u0631\u0651\u0641 \u0627\u0644\u0645\u0647\u0645\u0629 \u0641\u064A \u0639\u0646\u0648\u0627\u0646 \u0627\u0644\u0640 PR \u0623\u0648 \u0627\u0633\u0645 \u0641\u0631\u0639\u0647 \u0648\u0633\u064A\u064F\u0631\u0628\u0637 \u062A\u0644\u0642\u0627\u0626\u064A\u0627\u064B.");
  const body = { kind: "progress", summaryAr: `\u0631\u0628\u0637 PR #${pr} \u0628\u0627\u0644\u0645\u0647\u0645\u0629 ${id}`, prs: [pr] };
  const res = await center.request("POST", `/api/projects/${center.projectId}/tasks/${encodeURIComponent(id)}/reports`, body);
  out(json, res, () => line(`\u2714 \u0631\u064F\u0628\u0637 PR #${pr} \u0628\u0627\u0644\u0645\u0647\u0645\u0629 ${id}.`));
}
async function cmdSync(repo, json, center, full) {
  if (center) {
    const r = await center.request("POST", `/api/projects/${center.projectId}/sync`, { mode: full ? "full" : "incremental" });
    out(json, r, () => line(`\u2714 \u0637\u064F\u0644\u0628\u062A \u0645\u0632\u0627\u0645\u0646\u0629 ${full ? "\u0634\u0627\u0645\u0644\u0629" : "\u062C\u0632\u0626\u064A\u0629"} \u0641\u064A \u0645\u0631\u0643\u0632 \u0627\u0644\u0645\u0634\u0631\u0648\u0639 (\u0627\u0644\u062A\u0634\u063A\u064A\u0644 ${r.runId}${r.queued ? "\u060C \u0641\u064A \u0627\u0644\u0637\u0627\u0628\u0648\u0631" : ""}).`));
    return;
  }
  const fetched = gitOut(repo, ["fetch", "origin", "--prune"]) !== null;
  const behind = gitOut(repo, ["rev-list", "--count", `HEAD..origin/main`]);
  out(json, { fetched, behindMain: behind ? Number(behind) : null }, () => {
    line(fetched ? "\u2714 git fetch origin" : "\u26A0 \u062A\u0639\u0630\u0651\u0631 git fetch (\u0639\u0644\u0649 \u0647\u0630\u0627 \u0627\u0644\u062C\u0647\u0627\u0632 \u0642\u062F \u064A\u0644\u0632\u0645 -c http.sslBackend=schannel \u2014 KI-035).");
    if (behind && Number(behind) > 0) line(`\u0627\u0644\u0641\u0631\u0639 \u0627\u0644\u062D\u0627\u0644\u064A \u062E\u0644\u0641 origin/main \u0628\u0640 ${behind} commit \u2014 git merge --ff-only origin/main \u0639\u0644\u0649 main.`);
  });
}
function cmdCheck(loaded, json) {
  const problems = [];
  if (loaded.mapError) problems.push(loaded.mapError);
  const taskIds = new Set(loaded.sources.tasks.map((t) => t.id));
  const modIds = new Set(loaded.sources.modules.map((m) => m.id));
  for (const n of loaded.map?.nodes ?? []) {
    for (const t of n.links.tasks ?? []) if (!taskIds.has(t)) problems.push(`${n.id}: \u0645\u0647\u0645\u0629 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F\u0629 \u0641\u064A TASKS.md: ${t}`);
    for (const m of n.links.modules ?? []) if (!modIds.has(m) && !(m in (loaded.map?.modulePaths ?? {}))) problems.push(`${n.id}: \u0648\u062D\u062F\u0629 \u063A\u064A\u0631 \u0645\u0639\u0631\u0648\u0641\u0629: ${m}`);
  }
  out(json, { ok: problems.length === 0, problems, warnings: loaded.sources.warnings }, () => {
    line(problems.length ? `\u2716 ${problems.length} \u0645\u0634\u0643\u0644\u0629:
${problems.map((p) => `  - ${p}`).join("\n")}` : "\u2714 \u062E\u0631\u064A\u0637\u0629 \u0627\u0644\u0645\u0646\u062A\u062C \u0648TASKS.md \u0645\u062A\u0633\u0642\u0627\u0646.");
    if (loaded.sources.warnings.length) line(`\u062A\u062D\u0630\u064A\u0631\u0627\u062A \u0627\u0644\u0642\u0631\u0627\u0621\u0629 (${loaded.sources.warnings.length}):
${loaded.sources.warnings.map((w) => `  - ${w}`).join("\n")}`);
  });
  if (problems.length) process.exitCode = 1;
}
var HELP = `project-map ${VERSION} \u2014 \u062E\u0637\u0629 \u0645\u0634\u0631\u0648\u0639 ArtiCode \u0644\u0643\u0644 \u0645\u0637\u0648\u0651\u0631 \u0648\u0644\u062C\u0644\u0633\u0627\u062A Claude Code

\u0627\u0644\u0627\u0633\u062A\u0639\u0645\u0627\u0644: project-map <\u0623\u0645\u0631> [\u062E\u064A\u0627\u0631\u0627\u062A]   (\u0645\u0646 \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u0633\u062A\u0648\u062F\u0639\u060C \u0623\u0648 --repo <path>)

  status                      \u062D\u0627\u0644\u0629 \u0627\u0644\u0645\u0634\u0631\u0648\u0639: \u0627\u0644\u0645\u0647\u0627\u0645 \u0648\u0627\u0644\u0645\u0631\u0627\u062D\u0644 \u0648\u0627\u0644\u0642\u0631\u0627\u0631\u0627\u062A (\u0648\u0646\u0633\u0628 \u0627\u0644\u0625\u0646\u062C\u0627\u0632 \u0645\u0646 \u0627\u0644\u0645\u0631\u0643\u0632)
  next [--member <id>]        \u0627\u0644\u0645\u0647\u0645\u0629 \u0627\u0644\u062A\u0627\u0644\u064A\u0629 \u0627\u0644\u062C\u0627\u0647\u0632\u0629\u060C \u0648\u0645\u0627 \u064A\u064F\u0646\u0641\u064E\u0651\u0630 \u0628\u0627\u0644\u062A\u0648\u0627\u0632\u064A\u060C \u0648\u0645\u0627 \u064A\u0646\u062A\u0638\u0631\u060C \u0648\u0627\u0644\u0642\u0631\u0627\u0631\u0627\u062A
  task <ID> [--no-github]     \u062A\u0641\u0627\u0635\u064A\u0644 \u0645\u0647\u0645\u0629: \u0627\u0644\u062D\u0627\u0644\u0629 \u0648\u0627\u0644\u0627\u0639\u062A\u0645\u0627\u062F\u064A\u0627\u062A \u0648\u0627\u0644\u0645\u0631\u0627\u062C\u0639 \u0628\u0645\u0642\u062A\u0637\u0641\u0627\u062A\u0647\u0627 \u0648PRs \u0627\u0644\u0645\u0641\u062A\u0648\u062D\u0629
  start <ID> [--branch b] [--note "\u2026"] [--mark] [--force]
                              \u064A\u062A\u062D\u0642\u0642 \u062B\u0645 \u064A\u0633\u062C\u0651\u0644 \u0628\u062F\u0621 \u0627\u0644\u0639\u0645\u0644 (\u0641\u064A \u0627\u0644\u0645\u0631\u0643\u0632 \u0625\u0646 \u0636\u064F\u0628\u0637)\u061B --mark \u064A\u062C\u0639\u0644 \u062E\u0644\u064A\u062A\u0647\u0627 \xAB\u062C\u0627\u0631\u064D\xBB \u0641\u064A TASKS.md
  report <ID> --summary "\u2026" [--tests "cmd:\u0646\u0627\u062C\u062D/\u0641\u0627\u0634\u0644[/\u0645\u062A\u062E\u0637\u0649]"] [--files a,b] [--files-from-git]
              [--pr 123] [--commit sha] [--remaining "\u2026"] [--issue "\u2026"] [--result]
                              \u064A\u0633\u062C\u0651\u0644 \u0646\u062A\u0627\u0626\u062C \u0627\u0644\u062A\u0646\u0641\u064A\u0630 \u0648\u0623\u062F\u0644\u062A\u0647\u0627 (\u0644\u0627 \u064A\u063A\u064A\u0651\u0631 \u0627\u0644\u062D\u0627\u0644\u0629)
  link <ID> --pr <n>          \u064A\u0631\u0628\u0637 PR \u0628\u0645\u0647\u0645\u0629 \u0641\u064A \u0627\u0644\u0645\u0631\u0643\u0632
  sync [--full]               \u064A\u0637\u0644\u0628 \u0645\u0632\u0627\u0645\u0646\u0629 \u0641\u064A \u0627\u0644\u0645\u0631\u0643\u0632\u060C \u0623\u0648 git fetch \u0645\u062D\u0644\u064A\u0627\u064B
  check                       \u064A\u062A\u062D\u0642\u0642 \u0645\u0646 \u062E\u0631\u064A\u0637\u0629 \u0627\u0644\u0645\u0646\u062A\u062C \u0648\u0631\u0648\u0627\u0628\u0637\u0647\u0627 \u0645\u0639 TASKS.md (\u0645\u0646\u0627\u0633\u0628 \u0644\u0640 CI)

  --json                      \u0645\u062E\u0631\u062C\u0627\u062A JSON \u0644\u0644\u0623\u062F\u0648\u0627\u062A
  \u0627\u0644\u0628\u064A\u0626\u0629: PROJECT_CENTER_URL \u0648 PROJECT_CENTER_TOKEN (\u0623\u0648 ~/.articode/project-map.json)\u060C GITHUB_TOKEN \u0627\u062E\u062A\u064A\u0627\u0631\u064A.
`;
async function run(argv) {
  const args = parseArgs(argv);
  const json = args.flags.json === true;
  if (args.cmd === "help" || args.flags.help === true) {
    line(HELP);
    return;
  }
  if (args.cmd === "version") {
    line(VERSION);
    return;
  }
  const repo = openRepo(str(args.flags.repo));
  const loaded = load(repo);
  const center = args.flags.local === true ? null : connectCenter();
  const id = args.positional[0];
  const needId = () => {
    if (!id) throw new Error(`\u0627\u0644\u0623\u0645\u0631 ${args.cmd} \u064A\u062D\u062A\u0627\u062C \u0645\u0639\u0631\u0651\u0641 \u0645\u0647\u0645\u0629\u060C \u0645\u062B\u0644 TSK-040.`);
    return id;
  };
  switch (args.cmd) {
    case "status":
      return cmdStatus(repo, loaded, json, center);
    case "next":
      return cmdNext(repo, loaded, json, center, str(args.flags.member));
    case "task":
      return cmdTask(repo, loaded, json, center, needId(), args.flags["no-github"] !== true);
    case "start":
      return cmdStart(repo, loaded, json, center, needId(), args.flags);
    case "report":
      return cmdReport(repo, loaded, json, center, needId(), args.flags);
    case "link": {
      const pr = Number(str(args.flags.pr));
      if (!Number.isInteger(pr) || pr <= 0) throw new Error("--pr <\u0631\u0642\u0645> \u0645\u0637\u0644\u0648\u0628.");
      return cmdLink(json, center, needId(), pr);
    }
    case "sync":
      return cmdSync(repo, json, center, args.flags.full === true);
    case "check":
      return cmdCheck(loaded, json);
    default:
      throw new Error(`\u0623\u0645\u0631 \u063A\u064A\u0631 \u0645\u0639\u0631\u0648\u0641: ${args.cmd}. \u062C\u0631\u0651\u0628 project-map help.`);
  }
}
if (process.argv[1] && /(?:main\.ts|project-map\.mjs)$/.test(process.argv[1])) {
  run(process.argv.slice(2)).catch((e) => {
    process.stderr.write(`\u2716 ${e instanceof Error ? e.message : String(e)}
`);
    process.exitCode = process.exitCode || 1;
  });
}
export {
  parseArgs,
  run
};
