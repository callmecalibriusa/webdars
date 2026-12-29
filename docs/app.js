import { lessons } from "./lessons.js";
const $ = (s) => document.querySelector(s);
let done = new Set();
try { done = new Set(JSON.parse(localStorage.getItem("webdars-done") || "[]")); } catch {}
function progress() {
  const p = Math.round((done.size / lessons.length) * 100);
  $("#bar").value = p; $("#pct").textContent = p + "%";
}
const run = () => { $("#preview").srcdoc = $("#code").value; };
function show(l) {
  $("#nav").value = lessons.indexOf(l);
  $("#title").textContent = l.title; $("#text").textContent = l.text; $("#code").value = l.code;
  $("#q").textContent = l.q; $("#msg").textContent = "";
  $("#options").replaceChildren(...l.options.map((o, i) => Object.assign(document.createElement("button"), {
    textContent: o,
    onclick() {
      const ok = i === l.answer;
      if (ok) {
        done.add(l.id); progress();
        try { localStorage.setItem("webdars-done", JSON.stringify([...done])); } catch {}
      }
      $("#msg").textContent = ok ? "To'g'ri!" : "Noto'g'ri, qayta urinib ko'ring.";
    },
  })));
  run();
}
$("#nav").replaceChildren(...lessons.map((l, i) => new Option(`${l.id}. ${l.title}`, i)));
$("#nav").onchange = (e) => show(lessons[e.target.value]);
$("#run").onclick = run;
progress(); show(lessons.find((l) => !done.has(l.id)) ?? lessons[0]);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
