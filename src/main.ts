import { invoke, isTauri } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";

const desktop = isTauri();
const form = document.querySelector("form")!;
const input = form.querySelector("input")!;
const button = form.querySelector("button")!;
const reply = form.querySelector("output")!;

document.querySelector("#runtime")!.textContent = desktop ? "Desktop" : "Browser preview";
if (!desktop) {
  document.querySelector("#description")!.textContent =
    "This preview greets you locally. Run npm run tauri:dev to test the Rust command.";
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (button.disabled) return;

  const name = input.value.trim();
  button.disabled = true;
  input.readOnly = true;
  reply.value = "Sending…";
  try {
    reply.value = desktop
      ? await invoke<string>("greet", { name })
      : `Hello, ${name}!`;
  } catch (error) {
    console.error("Greeting failed", error);
    reply.value = "The Rust command failed. Please try again.";
  } finally {
    button.disabled = false;
    input.readOnly = false;
  }
});

if (desktop) {
  const alert = document.querySelector('[role="alert"]')!;
  for (const link of document.querySelectorAll<HTMLAnchorElement>("nav a")) {
    link.addEventListener("click", async (event) => {
      event.preventDefault();
      const url = link.href;
      alert.textContent = "";
      try {
        await openUrl(url);
      } catch {
        alert.textContent = `Could not open your browser. Copy this address instead: ${url}`;
      }
    });
  }
}
