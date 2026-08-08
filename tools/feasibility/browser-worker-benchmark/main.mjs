const status = document.querySelector("[data-testid=status]");
const output = document.querySelector("[data-testid=output]");
const runButton = document.querySelector("[data-testid=run]");
const cancelButton = document.querySelector("[data-testid=cancel]");
const workload = new URLSearchParams(location.search).get("workload") ?? "smoke";
const runs = Number(new URLSearchParams(location.search).get("runs") ?? "1");
let worker;

function setStatus(value) {
  status.textContent = value;
  status.dataset.state = value;
}

function run() {
  worker?.terminate();
  output.textContent = "";
  setStatus("running");
  worker = new Worker("./worker.mjs", { type: "module" });
  worker.onmessage = (event) => {
    if (event.data.type === "progress") {
      setStatus(`running ${event.data.completedDates}/${event.data.totalDates}`);
    } else if (event.data.type === "complete") {
      setStatus("complete");
      output.textContent = JSON.stringify(event.data.report, null, 2);
    } else if (event.data.type === "error") {
      setStatus("error");
      output.textContent = event.data.message;
    }
  };
  worker.onerror = (event) => {
    setStatus("error");
    output.textContent = event.message;
  };
  worker.postMessage({ type: "run", workload, runs });
  cancelButton.onclick = () => {
    const cancellationStarted = performance.now();
    worker.terminate();
    const cancellationMs = performance.now() - cancellationStarted;
    setStatus("cancelled");
    output.textContent = JSON.stringify({ cancellationMs }, null, 2);
  };
}

document.querySelector("[data-testid=workload]").textContent = workload;
runButton.addEventListener("click", run);
run();
