import "./style.css";
import data from "../evidence/rehearsal.json";
import benchmark from "../evidence/sessions.json";
import archive from "../evidence/pair.json";
import { probe, session } from "./session";
import {
  review,
  reconstruct,
  names,
  routeSummary,
  type Review,
} from "./review";
import type { Chain } from "./anchor";
import {
  address,
  compare,
  demoAddress,
  example,
  flows,
  plan,
  roster,
  sample,
  singleton,
  type Query,
  type Snapshot,
} from "./safe";
import { replay, type Frame } from "./route";
import { installGuard } from "./guard";

const guard = installGuard();
const by = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const field = (id: string) => by<HTMLInputElement>(id);
const brief = roster(example, 2);
type Brief = typeof brief;
let intent = brief,
  query: Query = sample;
let other: Query | undefined,
  chain: Chain = 97;
let comparison: Awaited<ReturnType<typeof probe>> | undefined;
let busy = false;
const setup = by<HTMLDialogElement>("setup"),
  movie = by<HTMLDialogElement>("movie");
const elapsed = (ms: number) => (Math.round(ms / 10) / 100).toFixed(2) + " s";
const format = (value: string) => Number(value).toLocaleString("en-US");
const guardOK = async () => {
  const pass = await guard();
  by("guard").textContent = pass
    ? "Direct fetch and XHR blocked by the app."
    : "Guard failed. Live review disabled.";
  return pass;
};
by("testguard").onclick = () => void guardOK();
const checked = guardOK();
function policy(name: string, value: Brief, side: string) {
  const count = value.owners.length;
  const marks = Array.from(
    { length: count },
    (_, i) =>
      `<span class="${i < value.required ? "in" : ""}">${i < value.required ? "✓" : i + 1}</span>`,
  ).join("");
  return `<div class="policy ${side}"><h3>${name}</h3><div class="n"><b>${value.required}</b> of ${count}</div><div class="votes ${count > 6 ? "many" : ""}" aria-hidden="true">${marks}</div></div>`;
}
function draw(s: Snapshot, frames: Frame[], saved: boolean, record?: Review) {
  const diff = compare(intent, s);
  const changed = diff.added.length + diff.missing.length;
  const title =
    diff.delta < 0
      ? s.required === 1
        ? "One signature is enough."
        : "Fewer signatures than agreed."
      : diff.delta > 0
        ? "More signatures required."
        : changed
          ? "Same threshold, different owners."
          : s.firstModule
            ? "Owner match. Check modules."
            : "The owner policy matches.";
  const extra = changed
    ? `${diff.added.length} unexpected and ${diff.missing.length} missing. Check every signer below.`
    : "The owner addresses match.";
  const sentence = diff.delta
    ? `The brief requires ${intent.required} of ${intent.owners.length}. This ${s.deployed ? "Safe" : "setup"} requires ${s.required} of ${s.owners.length}. ${extra}`
    : changed
      ? extra
      : "All owners and the signature threshold match your brief. Review other permissions separately.";
  const status = diff.match ? "Policy match" : "Review needed";
  by("output").innerHTML = `<div class="hero">
    <div class="copy"><div class="pill ${diff.match ? "ok" : ""}">${diff.match ? "✓" : "!"} &nbsp; ${status}</div>
    <h1>${title}</h1><p>${sentence}</p></div>
    <div class="diagram" aria-label="Signature comparison">
      ${policy("Local brief", intent, "expected")}<div class="arrow" aria-hidden="true">→</div>${policy(s.deployed ? "Deployed Safe" : "Rehearsal", s, "read")}
    </div></div>
    <div class="ribbon"><span><i class="${saved ? "past" : ""}"></i>${saved ? "Recorded rehearsal · fictional signers" : s.deployed ? "Live Safe read via Nym" : "Live rehearsal via Nym"}</span><span>${record ? names[record.chain] + " · Hash checked · " : ""}Block ${format(s.block)}</span></div>
    ${s.firstModule ? `<div class="notice">Module enabled. Owner signatures alone do not describe every way this Safe can execute. Review its permissions separately.</div>` : ""}
    ${s.implementation !== singleton ? '<div class="notice">Different implementation. Treat this output only as self-reported values.</div>' : ""}`;
  const rows = [...s.owners, ...diff.missing]
    .map((v, i) => {
      const tag = diff.missing.includes(v)
        ? "Missing"
        : diff.added.includes(v)
          ? "Unexpected"
          : "Matched";
      return `<li><span class="seat">${String(i + 1).padStart(2, "0")}</span><code>${v}</code><span class="tag ${tag === "Matched" ? "" : "warn"}">${tag}</span></li>`;
    })
    .join("");
  by("facts").innerHTML =
    `<div class="sheet slim"><div class="eyeline"><span class="mono">01 / SIGNER ROSTER</span><button class="text" id="save">Save result ↓</button></div><ul>${rows}</ul>
   <details><summary>Inspect Safe and RPC details</summary>
    <dl>${record ? pinDetails(record) : ""}<dt>${s.deployed ? "Safe address" : "Predicted address"}</dt><dd>${s.address}</dd><dt>Block time</dt><dd>${new Date(s.timestamp * 1000).toISOString()}</dd>
    <dt>Reported version</dt><dd>${s.version} · Nonce ${s.nonce}</dd><dt>Implementation</dt><dd>${s.implementation}</dd>
    <dt>First module</dt><dd>${s.firstModule ?? "None reported"}</dd>
    ${frames.map((f, i) => `<dt>${flows[i]}</dt><dd>${elapsed(f.ms)} · eth_call</dd>`).join("")}</dl>
    </details>${record ? exportNote : `<p class="fine">One RPC provider. The block can reorganize. No independent state proof. Saved files include the read result and request data but omit your expected policy.</p>`}</div>`;
  if (record) saveRecords([record], false);
  else
    by("save").onclick = () =>
      download(s.block, {
        chain: 97,
        source: "recorded example",
        query: sample,
        snapshot: s,
        frames,
      });
  controls(saved, false);
}
function download(name: string, value: unknown) {
  const href = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = href;
  a.download = "quiet-quorum-" + name + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
function controls(saved: boolean, two: boolean) {
  by("reset").hidden = saved && !two;
  by("pair").hidden = two;
  by("live").innerHTML =
    (two
      ? "Compare via Nym"
      : saved
        ? "Rehearse via Nym"
        : query.kind === "existing"
          ? "Read again via Nym"
          : "Repeat via Nym") + " <span>↗</span>";
}
function pinDetails(r: Review) {
  const { pin, headers } = r;
  return `<dt>Network</dt><dd>${names[pin.chain]} Testnet · ${pin.chain}</dd>
 <dt>Header selection</dt><dd>${pin.method} · ${elapsed(headers[0].ms)}</dd>
 <dt>Hash rechecked</dt><dd>${pin.hash} · ${elapsed(headers[1].ms)}</dd>`;
}
function saveRecords(records: Review[], saved: boolean) {
  const source = saved ? "recorded example" : "live RPC via Nym";
  const stamp = records.map((r) => r.pin.block).join("-");
  by("save").onclick = () => download(stamp, { source, records });
  by("routeFile").onclick = () =>
    download("route-" + stamp, {
      source,
      sdk: "@nymproject/mix-fetch 3.1.2",
      chains: records.map(routeSummary),
      echo: saved ? null : (comparison ?? null),
    });
}
const exportNote = `<p class="fine">One provider per network. Header checks rely on its answers. The result file includes proposals and RPC data. The route file omits owners, wallet addresses, call data and IPs. Both omit the local brief.</p><button class="text" id="routeFile">Save route report ↓</button>`;
function paired(a: Review, b: Review, saved: boolean) {
  const left = a.snapshot,
    right = b.snapshot;
  const diff = compare(left, right);
  const ok = compare(intent, left).match && compare(intent, right).match;
  const sameCount =
    left.required === right.required &&
    left.owners.length === right.owners.length;
  const title = diff.match
    ? ok
      ? "Both policies match."
      : "Both differ from the brief."
    : sameCount
      ? "Same threshold, different owners."
      : "The two policies differ.";
  const info = diff.match
    ? "Both networks report the same owner policy. Compare other permissions separately."
    : sameCount
      ? `Both require ${left.required} of ${left.owners.length}. ${diff.missing.length} ${diff.missing.length === 1 ? "signer appears" : "signers appear"} only on BSC and ${diff.added.length} only on opBNB. Check the addresses below.`
      : "Check the signature counts and each owner against your local brief.";
  const box = (r: Review) => {
    const s = r.snapshot,
      d = compare(intent, s);
    const extra = d.added[0] ?? d.missing[0];
    return `<div class="policy side ${d.match ? "aligned" : "drift"}"><h3>${names[r.chain]}</h3><div class="n"><b>${s.required}</b> of ${s.owners.length}</div><strong>${d.match ? "✓ Brief matches" : "Check policy"}</strong><small>${extra ? (d.added.length ? "Extra " : "Missing ") + extra.slice(0, 6) + "…" + extra.slice(-4) : d.match ? "Owners and rule" : "Threshold differs"}</small></div>`;
  };
  const owners = [
    ...new Set([...intent.owners, ...left.owners, ...right.owners]),
  ].sort(
    (x, y) =>
      Number(left.owners.includes(x) === right.owners.includes(x)) -
      Number(left.owners.includes(y) === right.owners.includes(y)),
  );
  const rows = owners
    .map(
      (x) =>
        `<tr><td><code>${x}</code></td>${[intent, left, right].map((s) => `<td class="${s.owners.includes(x) === intent.owners.includes(x) ? "" : "mismatch"}">${s.owners.includes(x) ? "Yes" : "No"}</td>`).join("")}</tr>`,
    )
    .join("");
  by("output").innerHTML = `<div class="hero">
 <div class="copy"><div class="pill ${ok ? "ok" : ""}">${ok ? "✓ Policy match" : "!   Review needed"}</div>
 <h1>${title}</h1><p>${info}</p></div>
 <div class="diagram sides">${box(a)}${box(b)}</div></div>
 <div class="ribbon"><span><i class="${saved ? "past" : ""}"></i>${saved ? "Recorded pair · fictional signers" : left.deployed ? "Two Safe reads via Nym" : "Two rehearsals via Nym"}</span><span>BSC ${format(left.block)} · opBNB ${format(right.block)}</span></div>
 ${[a, b].map((r) => (r.snapshot.firstModule || r.snapshot.implementation !== singleton ? `<div class="notice">${names[r.chain]} · ${r.snapshot.firstModule ? "Module enabled. " : ""}${r.snapshot.implementation !== singleton ? "Different implementation. " : ""}Review additional permissions separately.</div>` : "")).join("")}`;
  by("facts").innerHTML =
    `<div class="sheet slim"><div class="eyeline"><span class="mono">01 / OWNER CHECK</span><button class="text" id="save">Save result ↓</button></div>
 <table class="matrix"><thead><tr><th>Signer</th><th>Brief</th><th>BSC</th><th>opBNB</th></tr></thead><tbody>${rows}
 <tr><th>Required</th><td>${intent.required}</td><td>${left.required}</td><td>${right.required}</td></tr></tbody></table>
 <p class="fine">Hash checked twice per network. These separate testnet snapshots are ${Math.abs(left.timestamp - right.timestamp)} s apart. A recent rotation may still be pending.</p>
 ${[a, b].map((r) => `<details><summary>${names[r.chain]} · Block ${format(r.pin.block)} and RPC details</summary><dl>${pinDetails(r)}<dt>Block time</dt><dd>${new Date(r.pin.timestamp * 1000).toISOString()}</dd><dt>${r.snapshot.deployed ? "Safe" : "Predicted"} address</dt><dd>${r.snapshot.address}</dd><dt>Implementation</dt><dd>${r.snapshot.implementation} · v${r.snapshot.version}</dd><dt>First module</dt><dd>${r.snapshot.firstModule ?? "None reported"}</dd>${r.frames.map((f, i) => `<dt>${flows[i]}</dt><dd>${elapsed(f.ms)} · eth_call</dd>`).join("")}</dl></details>`).join("")}
 ${exportNote}</div>`;
  saveRecords([a, b], saved);
  controls(saved, true);
}
function progress(note: string) {
  by("status").textContent = note;
  by("status").hidden = !note;
}
function lock(active: boolean) {
  busy = active;
  for (const id of ["live", "edit", "reset", "echo", "pair"])
    field(id).disabled = active;
}
async function reset() {
  if (busy) return;
  intent = brief;
  query = sample;
  other = undefined;
  chain = 97;
  progress("");
  const frames = data.mix as Frame[];
  draw(await replay(query, frames), frames, true);
}
by("pair").onclick = async () => {
  if (busy) return;
  lock(true);
  try {
    const [a, b] = await Promise.all(
      (archive.records as Review[]).map(reconstruct),
    );
    if (
      a.chain !== 97 ||
      b.chain !== 5611 ||
      a.query.kind !== "plan" ||
      b.query.kind !== "plan"
    )
      throw Error();
    query = a.query;
    other = b.query;
    chain = 97;
    intent = brief;
    progress("");
    paired(a, b, true);
    window.scrollTo(0, 0);
  } catch {
    progress("The saved pair could not be verified.");
  } finally {
    lock(false);
  }
};
by("echo").onclick = async () => {
  if (busy) return;
  lock(true);
  comparison = undefined;
  const display = by("echoResult");
  display.textContent =
    "Opening or reusing Nym, then comparing two IPv4 echoes…";
  try {
    if (!(await guardOK())) throw Error();
    comparison = await probe();
    const { changed, directMs, mixMs, directoryMatch } = comparison;
    display.textContent =
      (changed
        ? "Different IPs observed. " +
          (directoryMatch === true
            ? "The routed IP matches a listed Nym exit. "
            : directoryMatch === false
              ? "No listed exit matched. "
              : "Directory match unavailable. ")
        : "No IP change observed. ") +
      `Direct ${elapsed(directMs)} · Nym ${elapsed(mixMs)}. This checks the echo path only.`;
  } catch {
    display.textContent =
      "Echo unavailable. No IP comparison recorded. Try again or reload to start a new session.";
  } finally {
    lock(false);
  }
};
async function run(next: Query, expected: Brief, first: Chain, second?: Query) {
  if (busy) return;
  lock(true);
  query = next;
  intent = expected;
  chain = first;
  other = second;
  const started = Date.now(),
    phases = ["Finality header", ...flows, "Recheck block hash"];
  let stage = "Opening Nym tunnel";
  const update = () =>
    progress(
      `${stage}   ·   ${Math.floor((Date.now() - started) / 1000)} s   ·   No direct fallback`,
    );
  update();
  const interval = setInterval(update, 1000);
  by("output").innerHTML =
    `<div class="waiting"><div class="mono">${second ? "BSC + opBNB" : names[chain]} TESTNET / PRIVATE ROUTE</div><h1>Checking the policy…</h1><p>Keep this tab open. The first connection may take a minute or more.</p><button id="stopReview">Stop review</button></div>`;
  by("facts").replaceChildren();
  by("reset").hidden = false;
  by("pair").hidden = !!second;
  const controller = new AbortController();
  const { signal } = controller;
  const stopped = new Promise<never>((_, reject) =>
    signal.addEventListener("abort", () => reject(signal.reason), {
      once: true,
    }),
  );
  by("stopReview").onclick = () => controller.abort();
  window.scrollTo(0, 0);
  try {
    if (!(await checked) || !(await guardOK())) throw Error();
    const via = await Promise.race([session(), stopped]);
    const read = (id: Chain, q: Query) =>
      Promise.race([
        stopped,
        review(
          id,
          q,
          via,
          (n, attempt) => {
            stage = `${names[id]}   ${n} / 5   ${phases[n - 1]}${attempt === 2 ? " · Retrying via Nym" : ""}`;
            update();
          },
          signal,
        ),
      ]);
    const a = await read(first, next);
    if (second) paired(a, await read(5611, second), false);
    else draw(a.snapshot, a.frames, false, a);
    progress("");
  } catch {
    by("output").innerHTML =
      '<div class="waiting"><span class="pill">Read incomplete</span><h1>No live verdict.</h1><p>Check the Testnet Safe or setup, then retry. If the tunnel has stopped, reload to start a fresh session.</p></div>';
    by("live").textContent = "Retry via Nym";
    progress(
      signal.aborted
        ? "Review stopped. Any request already in flight may still finish."
        : stage +
            " failed. No direct fallback was used. A timed-out tunnel request may still finish.",
    );
  } finally {
    clearInterval(interval);
    lock(false);
  }
}
function mode() {
  const deployed = field("mode").value === "existing",
    showBsc = field("chain").value !== "5611",
    showOp = field("chain").value !== "97";
  for (const [k, active] of Object.entries({
    proposed: showBsc && !deployed,
    deployed: showBsc && deployed,
    altPlan: showOp && !deployed,
    altExisting: showOp && deployed,
  })) {
    const el = by<HTMLFieldSetElement>(k);
    el.disabled = el.hidden = !active;
  }
  by("invalid").textContent = "";
}
field("mode").onchange = field("chain").onchange = mode;
by("edit").onclick = () => {
  field("chain").value = other ? "both" : String(chain);
  field("mode").value = query.kind;
  field("brief").value = intent.owners.join("\n");
  field("expected").value = String(intent.required);
  function populate(q: Query | undefined, suffix: string) {
    field("owners" + suffix).value =
      q?.kind === "plan" ? q.owners.join("\n") : "";
    field("required" + suffix).value =
      q?.kind === "plan" ? String(q.required) : "2";
    field("salt" + suffix).value = q?.kind === "plan" ? q.salt : "73517";
    field("address" + suffix).value = q?.kind === "existing" ? q.address : "";
  }
  populate(chain === 97 ? query : undefined, "");
  populate(chain === 5611 ? query : other, "2");
  mode();
  by("invalid").textContent = "";
  setup.showModal();
  setup.scrollTop = 0;
};
by("loadDemo").onclick = () => {
  field("address").value = demoAddress;
  field("brief").value = "0x3660362BeB3A95CE16D981e7D30E1e025E741393";
  field("expected").value = "1";
};
by("settings").onsubmit = (e) => {
  e.preventDefault();
  const lines = (key: string) =>
    field(key)
      .value.trim()
      .split(/\r?\n/)
      .map((x) => x.trim());
  const input = (suffix: string): Query =>
    field("mode").value === "plan"
      ? plan(
          lines("owners" + suffix),
          +field("required" + suffix).value,
          field("salt" + suffix).value,
        )
      : {
          kind: "existing",
          address: address(field("address" + suffix).value.trim()),
        };
  try {
    const expected = roster(lines("brief"), +field("expected").value);
    const target = field("chain").value;
    const next = input(target === "5611" ? "2" : ""),
      second = target === "both" ? input("2") : undefined;
    setup.close();
    void run(next, expected, target === "5611" ? 5611 : 97, second);
  } catch (e) {
    by("invalid").textContent =
      e instanceof Error ? e.message : "Invalid setup";
    by("invalid").scrollIntoView({ block: "nearest" });
  }
};
by("live").onclick = () => void run(query, intent, chain, other);
by("reset").onclick = () => void reset();
document
  .querySelectorAll<HTMLButtonElement>("[data-close]")
  .forEach((btn) => (btn.onclick = () => btn.closest("dialog")!.close()));
const moviePlayer = movie.querySelector("video")!;
by("watch").onclick = () => {
  movie.showModal();
  void moviePlayer.play().catch(() => {});
};
movie.onclose = () => moviePlayer.pause();
const report = {
  ...benchmark.summary,
  medians: benchmark.summary.pooledMedians,
  flows: benchmark.flows,
};
by("benchmark").innerHTML =
  `<table><thead><tr><th>Flow</th><th>Direct</th><th>Via Nym</th></tr></thead><tbody>${report.flows.map((name, i) => `<tr><td>${name}</td><td>${elapsed(report.medians.direct.flowMs[i])}</td><td>${elapsed(report.medians.nym.flowMs[i])}</td></tr>`).join("")}<tr><th>Median total</th><th>${elapsed(report.medians.direct.totalMs)}</th><th>${elapsed(report.medians.nym.totalMs)}</th></tr></tbody></table><p class="fine">BSC sample · ${report.matchedPairs} matched pairs over ${report.completedSessions} tunnels. Median setup ${elapsed(report.medianSetupMs)} extra. All three IP comparisons differed. This CLI benchmark covers the three contract reads. Live reviews add two block checks per chain.</p>`;
void reset().catch(() => {
  by("output").textContent =
    "Saved example did not validate. Start a live check.";
});
