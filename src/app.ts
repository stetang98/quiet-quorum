import "./style.css";
import data from "../evidence/rehearsal.json";
import benchmark from "../evidence/latency.json";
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
import { connect, measure, replay, type Frame } from "./route";
import { installGuard } from "./guard";

const guard = installGuard();
const by = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const field = (id: string) => by<HTMLInputElement>(id);
const brief = roster(example, 2);
type Brief = typeof brief;
let intent = brief,
  query: Query = sample;
let tunnel: ReturnType<typeof connect> | undefined;
let busy = false;
const setup = by<HTMLDialogElement>("setup"),
  movie = by<HTMLDialogElement>("movie");
const elapsed = (ms: number) => (ms / 1000).toFixed(2) + " s";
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
function draw(s: Snapshot, frames: Frame[], saved: boolean) {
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
    <div class="ribbon"><span><i class="${saved ? "past" : ""}"></i>${saved ? "Recorded rehearsal · fictional signers" : s.deployed ? "Live Safe read via Nym" : "Live rehearsal via Nym"}</span><span>Block ${format(s.block)}</span></div>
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
    <dl><dt>${s.deployed ? "Safe address" : "Predicted address"}</dt><dd>${s.address}</dd><dt>Block time</dt><dd>${new Date(s.timestamp * 1000).toISOString()}</dd>
    <dt>Reported version</dt><dd>${s.version} · Nonce ${s.nonce}</dd><dt>Implementation</dt><dd>${s.implementation}</dd>
    <dt>First module</dt><dd>${s.firstModule ?? "None reported"}</dd>
    ${frames.map((f, i) => `<dt>${flows[i]}</dt><dd>${elapsed(f.ms)} · eth_call</dd>`).join("")}</dl>
    <p class="fine">One RPC provider. The block can reorganize. No independent state proof. Saved files include the read result and request data but omit your expected policy.</p></details></div>`;
  const q = query;
  by("save").onclick = () => {
    const href = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              chain: 97,
              source: saved ? "recorded example" : "live RPC via Nym",
              query: q,
              snapshot: s,
              frames,
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    const a = document.createElement("a");
    a.href = href;
    a.download = "quiet-quorum-" + s.block + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  };
  by("reset").hidden = saved;
  by("live").innerHTML =
    (saved
      ? "Rehearse via Nym"
      : s.deployed
        ? "Read again via Nym"
        : "Repeat via Nym") + " <span>↗</span>";
}
function progress(note: string) {
  by("status").textContent = note;
  by("status").hidden = !note;
}
async function reset() {
  if (busy) return;
  intent = brief;
  query = sample;
  progress("");
  const frames = data.mix as Frame[];
  draw(await replay(query, frames), frames, true);
}
async function run(next: Query, expected: Brief) {
  if (busy) return;
  busy = true;
  const ids = ["live", "edit", "reset"];
  ids.forEach((k) => (field(k).disabled = true));
  const started = Date.now();
  let stage = 0;
  const update = () =>
    progress(
      `${stage ? stage + " / 3   " + flows[stage - 1] : "Opening Nym tunnel"}   ·   ${Math.floor((Date.now() - started) / 1000)} s   ·   No direct fallback`,
    );
  update();
  const interval = setInterval(update, 1000);
  by("output").innerHTML =
    '<div class="waiting"><div class="mono">BSC TESTNET / PRIVATE ROUTE</div><h1>Checking the policy…</h1><p>Keep this tab open. The first connection may take a minute or more.</p></div>';
  by("facts").replaceChildren();
  by("reset").hidden = false;
  window.scrollTo(0, 0);
  try {
    if (!(await checked) || !(await guardOK())) throw Error("Guard failed");
    tunnel ??= connect();
    const via = await tunnel;
    const { snapshot, frames } = await measure(next, via, (n) => {
      stage = n;
      update();
    });
    intent = expected;
    query = next;
    draw(snapshot, frames, false);
    progress("");
  } catch {
    tunnel = undefined;
    query = next;
    intent = expected;
    by("output").innerHTML =
      '<div class="waiting"><span class="pill">Read incomplete</span><h1>No live verdict.</h1><p>Check the Testnet Safe or setup, then retry. If the tunnel has stopped, reload to start a fresh session.</p></div>';
    by("live").textContent = "Retry via Nym";
    progress(
      (stage ? flows[stage - 1] : "Nym connection") +
        " failed. No direct fallback was used. A timed-out tunnel request may still finish.",
    );
  } finally {
    clearInterval(interval);
    busy = false;
    ids.forEach((k) => (field(k).disabled = false));
  }
}
function mode() {
  const deployed = field("mode").value === "existing";
  for (const k of ["proposed", "deployed"]) {
    const el = by<HTMLFieldSetElement>(k);
    el.disabled = el.hidden = (k === "proposed") === deployed;
  }
}
field("mode").onchange = mode;
by("edit").onclick = () => {
  for (const [key, value] of Object.entries({
    mode: query.kind,
    brief: intent.owners.join("\n"),
    expected: intent.required,
    owners: (query.kind === "plan" ? query.owners : intent.owners).join("\n"),
    required: query.kind === "plan" ? query.required : intent.required,
    salt: query.kind === "plan" ? query.salt : "73517",
    address: query.kind === "existing" ? query.address : "",
  })) {
    field(key).value = String(value);
  }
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
  try {
    const expected = roster(lines("brief"), +field("expected").value);
    const next: Query =
      field("mode").value === "plan"
        ? plan(lines("owners"), +field("required").value, field("salt").value)
        : { kind: "existing", address: address(field("address").value.trim()) };
    setup.close();
    void run(next, expected);
  } catch (e) {
    by("invalid").textContent =
      e instanceof Error ? e.message : "Invalid setup";
    by("invalid").scrollIntoView({ block: "nearest" });
  }
};
by("live").onclick = () => void run(query, intent);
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
const report = benchmark;
by("benchmark").innerHTML =
  `<table><thead><tr><th>Flow</th><th>Direct</th><th>Via Nym</th></tr></thead><tbody>${report.flows.map((name, i) => `<tr><td>${name}</td><td>${elapsed(report.medians.direct.flowMs[i])}</td><td>${elapsed(report.medians.nym.flowMs[i])}</td></tr>`).join("")}<tr><th>Median total</th><th>${elapsed(report.medians.direct.totalMs)}</th><th>${elapsed(report.medians.nym.totalMs)}</th></tr></tbody></table><p class="fine">Medians of ${report.matchedPairs} pairs over one tunnel · ${report.capturedAt.slice(0, 10)} UTC. Setup ${elapsed(report.setupMs)} extra. ${report.ipChanged ? "The echo service saw different IPv4 addresses." : "IP change unconfirmed."} Direct comparison runs only in a separate CLI with public inputs.</p>`;
void reset().catch(() => {
  by("output").textContent =
    "Saved example did not validate. Start a live check.";
});
