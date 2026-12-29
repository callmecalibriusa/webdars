const $ = (s) => document.querySelector(s);
let csrf = "", done = new Set(), lessons = [];
async function api(url, body) {
  const r = await fetch("/api" + url, body ? { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify(body) } : {});
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "Xatolik. Birozdan so'ng qayta urining.");
  return data;
}
const button = (text, onclick) => Object.assign(document.createElement("button"), { textContent: text, onclick });
function progress() {
  const p = Math.round((done.size / lessons.length) * 100);
  $("#bar").value = p; $("#pct").textContent = p + "%";
}
function run() {
  const f = $("#preview"), code = $("#code").value;
  f.onload = () => { f.onload = null; f.contentWindow.postMessage(code, "*"); };
  f.src = "/sandbox.html?" + Date.now();
}
function show(l) {
  $("#nav").value = lessons.indexOf(l);
  $("#title").textContent = l.title; $("#text").textContent = l.text; $("#code").value = l.code;
  $("#q").textContent = l.q; $("#msg").textContent = "";
  $("#options").replaceChildren(...l.options.map((o, choice) => button(o, async () => {
    try {
      const { correct } = await api(`/lessons/${l.id}/answer`, { choice });
      if (correct) { done.add(l.id); progress(); }
      $("#msg").textContent = correct ? "To'g'ri!" : "Noto'g'ri, qayta urinib ko'ring.";
    } catch (e) { $("#msg").textContent = e.message; }
  })));
  run();
}
async function load() {
  const me = await api("/me");
  csrf = me.csrf; done = new Set(me.done); lessons = await api("/lessons");
  $("#auth").hidden = true; $("#app").hidden = false;
  $("#nav").replaceChildren(...lessons.map((l, i) => new Option(`${l.id}. ${l.title}`, i)));
  $("#nav").onchange = (e) => show(lessons[e.target.value]);
  progress(); show(lessons.find((l) => !done.has(l.id)) ?? lessons[0]);
}
$("#form").onsubmit = async (e) => {
  e.preventDefault();
  try {
    const mode = e.submitter.value, body = { email: $("#email").value, password: $("#password").value };
    if (mode === "login" && $("#otp").value) body.code = $("#otp").value;
    csrf = (await api("/" + mode, body)).csrf;
    $("#password").value = ""; await load();
  } catch (err) { $("#authMsg").textContent = err.message; }
};
$("#run").onclick = run;
$("#logout").onclick = async () => { await api("/logout", {}); location.reload(); };
load().catch(() => {});
function act(id, msg, url, fields, ok) {
  $(id).onclick = async () => { try { ok(await api(url, fields())); } catch (e) { $(msg).textContent = e.message; } };
}
const say = (t) => { $("#sec").textContent = t; };
const pw = () => ({ password: $("#pw").value });
act("#rec", "#sec", "/recovery", pw, (d) => say("Bir marta ko'rsatiladi, saqlang: " + d.code));
act("#setup", "#sec", "/2fa/setup", pw, (d) => $("#sec").replaceChildren("Kalit: " + d.key + " ", Object.assign(document.createElement("a"), { href: d.uri, textContent: "Autentifikatorda ochish" })));
act("#enable", "#sec", "/2fa/enable", () => ({ code: $("#totp").value }), () => say("2FA yoqildi"));
act("#reset", "#authMsg", "/reset", () => ({ email: $("#remail").value, recovery: $("#rcode").value.trim(), password: $("#rpass").value }), () => { $("#authMsg").textContent = "Parol yangilandi, endi kiring."; });
