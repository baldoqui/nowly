// Story timeline. The whole chart is the target: pointing anywhere on it marks
// the nearest turning point (a guide line and a one-line preview), and a click
// or tap selects it, so nobody has to hit a dot a few pixels wide. On wide
// screens the full list stays visible and the selected item is highlighted;
// on narrow screens the chart is a minimap, dragging a finger across it moves
// through the turning points, and the list shows one at a time with Previous
// and Next. Without this script the dots are plain links to the list.
const section = document.querySelector("[data-turns]");

if (section) {
  const svg = section.querySelector(".turns-chart svg");
  const dots = [...section.querySelectorAll(".turns-dot")];
  const items = [...section.querySelectorAll(".turns-list li")];
  const nav = section.querySelector(".turns-nav");
  const count = section.querySelector(".turns-count");
  const list = section.querySelector(".turns-list");
  const preview = section.querySelector(".turns-preview");
  const narrow = matchMedia("(max-width: 600px)");
  const points = dots.map((dot) => ({ x: Number(dot.dataset.x), y: Number(dot.dataset.y) }));
  const width = svg.viewBox.baseVal.width;
  const height = svg.viewBox.baseVal.height;
  let current = null;

  const guide = document.createElementNS("http://www.w3.org/2000/svg", "line");
  guide.setAttribute("class", "turns-guide");
  guide.setAttribute("y1", "0");
  guide.setAttribute("y2", String(height));
  guide.style.display = "none";
  svg.insertBefore(guide, svg.firstChild);
  section.classList.add("turns--live");

  // Nearest turning point to a pointer position, mostly by time: dots of one
  // hour are stacked, so the height only breaks ties between them.
  function nearest(event) {
    const box = svg.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * width;
    const y = ((event.clientY - box.top) / box.height) * height;
    let best = 0;
    let bestDistance = Infinity;
    points.forEach((point, i) => {
      const distance = Math.abs(point.x - x) + 0.25 * Math.abs(point.y - y);
      if (distance < bestDistance) {
        best = i;
        bestDistance = distance;
      }
    });
    return best;
  }

  function hover(index) {
    dots.forEach((dot, i) => dot.classList.toggle("is-hover", i === index));
    if (index === null) {
      guide.style.display = "none";
      preview.textContent = "";
      return;
    }
    guide.setAttribute("x1", String(points[index].x));
    guide.setAttribute("x2", String(points[index].x));
    guide.style.display = "";
    const item = items[index];
    preview.textContent = `${item.querySelector("time").textContent} · ${item.querySelector("strong").textContent}`;
  }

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

  function select(index) {
    current = index;
    render();
    const item = items[index];
    if (!narrow.matches) list.scrollTo({ top: item.offsetTop - 8, behavior: "smooth" });
  }

  function step(delta) {
    current = Math.min(items.length - 1, Math.max(0, (current ?? -1) + delta));
    render();
    if (!narrow.matches) select(current);
  }

  // Taps and drags on phones scrub through turning points; vertical swipes
  // still scroll the page (touch-action: pan-y in the CSS).
  let dragging = false;
  svg.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    dragging = true;
    svg.setPointerCapture(event.pointerId);
    select(nearest(event));
  });
  svg.addEventListener("pointermove", (event) => {
    const index = nearest(event);
    if (event.pointerType === "mouse") hover(index);
    if (dragging && index !== current) select(index);
  });
  svg.addEventListener("pointerup", () => {
    dragging = false;
  });
  svg.addEventListener("pointercancel", () => {
    dragging = false;
  });
  svg.addEventListener("pointerleave", () => hover(null));
  // Clicks are handled on pointerdown; keep the dots' links from jumping.
  svg.addEventListener("click", (event) => event.preventDefault());

  dots.forEach((dot, i) => {
    dot.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        select(i);
      }
    });
  });

  nav.addEventListener("click", (event) => {
    const delta = Number(event.target.closest("[data-step]")?.dataset.step);
    if (delta) step(delta);
  });

  section.addEventListener("keydown", (event) => {
    if (event.target.closest("a:not(.turns-dot), button")) return;
    if (event.key === "ArrowRight") step(1);
    if (event.key === "ArrowLeft") step(-1);
  });

  narrow.addEventListener("change", () => {
    if (!narrow.matches) current = null;
    hover(null);
    render();
  });

  render();
}
