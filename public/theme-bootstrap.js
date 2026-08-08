try {
  if (localStorage.getItem("delta-v-calculator.theme.v1") === "light") {
    document.documentElement.dataset.theme = "light";
  }
} catch {}
