import { CODE_TOKEN_COLORS } from "./code-tokens.js";

const HIGHLIGHT_PREFIX = "zatto-code-";

function tokenRules(scheme: "light" | "dark"): string {
  return Object.entries(CODE_TOKEN_COLORS)
    .map(([name, color]) => {
      const background =
        "background" in color
          ? ` background-color: ${color.background[scheme]};`
          : "";
      return `::highlight(${HIGHLIGHT_PREFIX}${name}) { color: ${color[scheme]};${background} }`;
    })
    .join("\n");
}

/** Styles for code blocks: the copy button and the token colors of both color schemes. */
export function codeStyles(): string {
  return `.zatto-code { position: relative; margin-bottom: 1rem; }
.markdown-body .zatto-code pre { margin-bottom: 0; padding-right: 80px; }
.zatto-code-copy { position: absolute; top: 9px; right: 9px; min-height: 28px; padding: 2px 8px; border: 1px solid #d1d9e0; border-radius: 6px; background: #f6f8fa; color: #59636e; font: 12px/1.4 system-ui, sans-serif; cursor: pointer; }
.zatto-code-copy::after { content: "Copy"; }
.zatto-code-copy[data-state="copied"]::after { content: "Copied"; }
.zatto-code-copy[data-state="failed"]::after { content: "Failed"; }
.zatto-code-copy:hover, .zatto-code-copy:focus-visible { border-color: #818b98; background: #ffffff; color: #1f2328; }
${tokenRules("light")}
@media (prefers-color-scheme: dark) {
.zatto-code-copy { border-color: #3d444d; background: #151b23; color: #9198a1; }
.zatto-code-copy:hover, .zatto-code-copy:focus-visible { border-color: #9198a1; background: #0d1117; color: #f0f6fc; }
${tokenRules("dark")}
}`;
}

/** Styles for opening images over the page. */
export function imageStyles(): string {
  return `.markdown-body img[data-zatto-zoom] { cursor: zoom-in; }
.zatto-image-overlay { position: fixed; inset: 0; z-index: 10; overflow: hidden; background: #ffffff; cursor: zoom-out; touch-action: none; user-select: none; -webkit-user-select: none; }
.zatto-image-overlay[data-dragging] { cursor: grabbing; }
.zatto-image-overlay img { position: absolute; max-width: none; }
.zatto-image-close { position: absolute; top: 12px; right: 16px; min-width: 28px; min-height: 28px; padding: 2px 10px; border: 1px solid color-mix(in srgb, CanvasText 20%, transparent); border-radius: 6px; background: Canvas; color: CanvasText; font: 14px/1.4 system-ui, sans-serif; cursor: pointer; }
@media (prefers-color-scheme: dark) { .zatto-image-overlay { background: #0d1117; } }`;
}

/** Colors code blocks and copies them. */
export function codeScript(): string {
  return `<script>
(() => {
  // 要素を分けると検索やコメントが語句を見つけられなくなるため、色は範囲の指定だけで付ける
  if (window.Highlight && window.CSS?.highlights) {
    const highlights = new Map();
    for (const code of document.querySelectorAll("code[data-tokens]")) {
      const text = code.firstChild;
      if (!text || code.childNodes.length !== 1) continue;
      for (const token of code.dataset.tokens.split(" ")) {
        const [color, start, end] = token.split(":");
        if (Number(end) > text.length) continue;
        if (!highlights.has(color)) highlights.set(color, new Highlight());
        highlights.get(color).add(new StaticRange({ startContainer: text, startOffset: Number(start), endContainer: text, endOffset: Number(end) }));
      }
    }
    for (const [color, highlight] of highlights) {
      // コメントと検索の表示を、コードの色より優先する
      highlight.priority = -1;
      CSS.highlights.set("${HIGHLIGHT_PREFIX}" + color, highlight);
    }
  }

  // Clipboard API は、HTTP で外の端末から開いたページでは使えない
  function copyWithSelection(text) {
    const focused = document.activeElement;
    const area = document.createElement("textarea");
    area.value = text;
    area.style.cssText = "position: fixed; top: 0; opacity: 0;";
    document.body.append(area);
    area.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      area.remove();
      focused?.focus?.({ preventScroll: true });
    }
  }
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return copyWithSelection(text);
    }
  }
  const timers = new WeakMap();
  // 外側の画面は、コメントした文章の上のクリックでスレッドを開く。ボタンのクリックは渡さない
  document.addEventListener("click", async (event) => {
    const button = event.target.closest?.(".zatto-code-copy");
    if (!button) return;
    event.stopPropagation();
    const code = button.parentElement.querySelector("code").textContent;
    const isCopied = await copy(code.endsWith("\\n") ? code.slice(0, -1) : code);
    button.dataset.state = isCopied ? "copied" : "failed";
    button.setAttribute("aria-label", isCopied ? "Copied" : "Copy failed");
    clearTimeout(timers.get(button));
    timers.set(button, setTimeout(() => {
      delete button.dataset.state;
      button.setAttribute("aria-label", "Copy code");
    }, 1500));
  }, true);
})();
</script>
`;
}

/** Opens an image over the page, where it can be zoomed and moved. */
export function imageScript(): string {
  return `<script>
(() => {
  const MIN_SIZE = 64;
  const DRAG_DISTANCE = 4;
  const PAN_STEP = 60;
  let viewer = null;

  function prepare(image) {
    if (!image.naturalWidth || (image.width < MIN_SIZE && image.height < MIN_SIZE)) return;
    image.dataset.zattoZoom = "";
    image.tabIndex = 0;
    image.setAttribute("role", "button");
    image.setAttribute("aria-label", image.alt ? "Enlarge image: " + image.alt : "Enlarge image");
  }
  for (const image of document.querySelectorAll(".markdown-body img")) {
    if (image.closest("a, button, summary, label")) continue;
    if (image.complete) prepare(image);
    else image.addEventListener("load", () => prepare(image), { once: true });
  }

  function open(source) {
    const overlay = document.createElement("div");
    overlay.className = "zatto-image-overlay";
    overlay.dataset.zattoOverlay = "";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", source.alt || "Image");
    const image = document.createElement("img");
    image.src = source.currentSrc || source.src;
    image.alt = source.alt;
    image.draggable = false;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "zatto-image-close";
    button.textContent = "×";
    button.title = "Close (Esc)";
    button.setAttribute("aria-label", "Close image");
    overlay.append(image, button);
    document.body.append(overlay);

    const natural = { width: source.naturalWidth, height: source.naturalHeight };
    // scale は表示エリアに収めた大きさを 1 とする倍率、x と y は画像の中心と表示エリアの中心の差
    const view = { scale: 1, x: 0, y: 0 };
    let fit = 1;
    function limit(offset, size, area) {
      const room = Math.max(0, (size - area) / 2);
      return Math.min(room, Math.max(-room, offset));
    }
    function draw() {
      const area = { width: overlay.clientWidth, height: overlay.clientHeight };
      fit = Math.min(area.width / natural.width, area.height / natural.height);
      const width = natural.width * fit * view.scale;
      const height = natural.height * fit * view.scale;
      view.x = limit(view.x, width, area.width);
      view.y = limit(view.y, height, area.height);
      image.style.width = width + "px";
      image.style.height = height + "px";
      image.style.left = (area.width - width) / 2 + view.x + "px";
      image.style.top = (area.height - height) / 2 + view.y + "px";
    }
    function zoom(factor, clientX, clientY) {
      const next = Math.min(Math.max(8, 2 / fit), Math.max(1, view.scale * factor));
      const ratio = next / view.scale;
      const x = clientX - overlay.clientWidth / 2;
      const y = clientY - overlay.clientHeight / 2;
      view.x = x - (x - view.x) * ratio;
      view.y = y - (y - view.y) * ratio;
      view.scale = next;
      draw();
    }
    function pan(x, y) {
      view.x += x;
      view.y += y;
      draw();
    }

    overlay.addEventListener("wheel", (event) => {
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? overlay.clientHeight : 1;
      // トラックパッドのピンチは、ctrlKey の付いた小さい値で届く
      zoom(Math.exp(-event.deltaY * unit * (event.ctrlKey ? 0.01 : 0.002)), event.clientX, event.clientY);
    }, { passive: false });

    const pointers = new Map();
    let start = null;
    let moved = false;
    overlay.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || event.target === button) return;
      const point = { x: event.clientX, y: event.clientY };
      if (pointers.size === 0) {
        start = point;
        moved = false;
      }
      pointers.set(event.pointerId, point);
      overlay.setPointerCapture?.(event.pointerId);
    });
    overlay.addEventListener("pointermove", (event) => {
      const last = pointers.get(event.pointerId);
      if (!last) return;
      const next = { x: event.clientX, y: event.clientY };
      if (pointers.size === 1) {
        if (!moved && Math.hypot(next.x - start.x, next.y - start.y) <= DRAG_DISTANCE) return;
        moved = true;
        overlay.dataset.dragging = "";
        pointers.set(event.pointerId, next);
        pan(next.x - last.x, next.y - last.y);
        return;
      }
      moved = true;
      const [, other] = [...pointers].find(([id]) => id !== event.pointerId);
      const before = Math.hypot(last.x - other.x, last.y - other.y);
      const after = Math.hypot(next.x - other.x, next.y - other.y);
      pointers.set(event.pointerId, next);
      pan((next.x - last.x) / 2, (next.y - last.y) / 2);
      if (before > 0) zoom(after / before, (next.x + other.x) / 2, (next.y + other.y) / 2);
    });
    function release(event) {
      pointers.delete(event.pointerId);
      if (pointers.size === 0) delete overlay.dataset.dragging;
    }
    overlay.addEventListener("pointerup", release);
    overlay.addEventListener("pointercancel", release);

    const zoomCenter = (factor) => zoom(factor, overlay.clientWidth / 2, overlay.clientHeight / 2);
    const keys = {
      "+": () => zoomCenter(1.25),
      "=": () => zoomCenter(1.25),
      "-": () => zoomCenter(0.8),
      "0": () => { view.scale = 1; draw(); },
      ArrowLeft: () => pan(PAN_STEP, 0),
      ArrowRight: () => pan(-PAN_STEP, 0),
      ArrowUp: () => pan(0, PAN_STEP),
      ArrowDown: () => pan(0, -PAN_STEP),
      // 開いているあいだ操作できる部品は閉じるボタンだけなので、裏の本文へフォーカスを移さない
      Tab: () => button.focus(),
    };
    viewer = { overlay, source, draw, keys, wasDragged: () => moved };
    window.addEventListener("resize", draw);
    draw();
    button.focus({ preventScroll: true });
  }

  function close() {
    const { overlay, source, draw } = viewer;
    viewer = null;
    window.removeEventListener("resize", draw);
    overlay.remove();
    // 外側の画面の操作で閉じたときは、そのフォーカスを奪わない
    if (document.hasFocus()) source.focus({ preventScroll: true });
  }

  // 外側の画面も、この文書のクリックでスレッドを開き、Esc で閉じる。画像の操作は先に受けて止める
  document.addEventListener("click", (event) => {
    if (viewer) {
      event.stopPropagation();
      if (event.target.closest(".zatto-image-close") || !viewer.wasDragged()) close();
      return;
    }
    const image = event.target.closest?.("img[data-zatto-zoom]");
    if (!image) return;
    event.stopPropagation();
    open(image);
  }, true);
  document.addEventListener("keydown", (event) => {
    if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
    if (viewer) {
      const action = event.key === "Escape" ? close : viewer.keys[event.key];
      if (!action) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      action();
      return;
    }
    if (event.key !== "Enter" && event.key !== " ") return;
    if (!event.target.matches?.("img[data-zatto-zoom]")) return;
    event.preventDefault();
    open(event.target);
  }, true);
})();
</script>
`;
}
