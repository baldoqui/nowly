// Story timeline: dots on the chart select a turning point. On wide screens
// the full list stays visible and the selected item is highlighted; on narrow
// screens the chart is a minimap and the list shows one turning point at a
// time, with Previous and Next. Without this script the dots are plain links
// to the list.
const section = document.querySelector("[data-turns]");

if (section) {
  const dots = [...section.querySelectorAll(".turns-dot")];
  const items = [...section.querySelectorAll(".turns-list li")];
  const nav = section.querySelector(".turns-nav");
  const count = section.querySelector(".turns-count");
  const list = section.querySelector(".turns-list");
  const narrow = matchMedia("(max-width: 600px)");
  let current = null;

  function render() {
    const stepper = narrow.matches;
    if (stepper && current === null) current = 0;
    section.classList.toggle("turns--stepper", stepper);
    nav.hidden = !stepper;
    dots.forEach((dot, i) => dot.classList.toggle("is-current", i === current));
    items.forEach((item, i) => item.classList.toggle("is-current", i === current));
    if (stepper) {
      count.textContent = count.dataset.of.replace("{i}", String(current + 1));
      nav.querySelector('[data-step="-1"]').disabled = current === 0;
      nav.querySelector('[data-step="1"]').disabled = current === items.length - 1;
    }
  }

  function select(index, scroll) {
    current = !narrow.matches && current === index ? null : index;
    render();
    const item = items[current];
    if (scroll && item && !narrow.matches) list.scrollTo({ top: item.offsetTop - 8, behavior: "smooth" });
  }

  dots.forEach((dot, i) => {
    dot.addEventListener("click", (event) => {
      event.preventDefault();
      select(i, true);
    });
  });

  nav.addEventListener("click", (event) => {
    const step = Number(event.target.closest("[data-step]")?.dataset.step);
    if (!step) return;
    current = Math.min(items.length - 1, Math.max(0, current + step));
    render();
  });

  section.addEventListener("keydown", (event) => {
    if (!narrow.matches || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    current = Math.min(items.length - 1, Math.max(0, current + (event.key === "ArrowRight" ? 1 : -1)));
    render();
  });

  narrow.addEventListener("change", () => {
    if (!narrow.matches) current = null;
    render();
  });

  render();
}
