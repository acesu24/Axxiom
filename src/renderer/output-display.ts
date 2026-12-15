import { engineeringText } from "./engineering-text.js";
import { clampCardPosition, DOCK_LABELS, DOCK_ORDER, deriveEditorialKicker, nextDockCorner, type DockCorner } from "./output-meta.js";
import type { OutputTextStyle } from "./themes.js";

const POS_KEY = "axiom-output-pos-v1";
export { clampCardPosition, deriveEditorialKicker, nextDockCorner, type DockCorner };

function applySubtitleReveal(container: HTMLElement): void {
  let wordIndex = 0;
  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      const value = node.textContent ?? "";
      if (!value.trim()) return;
      const frag = document.createDocumentFragment();
      for (const token of value.split(/(\s+)/)) {
        if (!token) continue;
        if (/^\s+$/.test(token)) {
          frag.append(token);
        } else {
          const span = document.createElement("span");
          span.className = "sub-word";
          span.style.setProperty("--w", String(Math.min(wordIndex++, 42)));
          span.textContent = token;
          frag.append(span);
        }
      }
      node.parentNode?.replaceChild(frag, node);
      return;
    }
    if (node instanceof HTMLElement) {
      if (node.classList.contains("eng-math") || node.classList.contains("eng-value") || node.classList.contains("eng-symbol")) {
        node.classList.add("sub-word");
        node.style.setProperty("--w", String(Math.min(wordIndex++, 42)));
        return;
      }
      for (const child of Array.from(node.childNodes)) walk(child);
    }
  };
  for (const child of Array.from(container.childNodes)) walk(child);
}

export interface OutputDisplayElements {
  root: HTMLElement;
  chrome: HTMLElement;
  kicker: HTMLElement;
  body: HTMLElement;
  dockBtn: HTMLButtonElement;
  copyBtn: HTMLButtonElement;
  collapseBtn: HTMLButtonElement;
  hideBtn: HTMLButtonElement;
  restorePill: HTMLButtonElement;
}

interface SavedPosition {
  dock: DockCorner;
  free?: { x: number; y: number };
}

export class OutputDisplay {
  private style: OutputTextStyle = "hud";
  private collapsed = false;
  private userHidden = false;
  private available = false;
  private rawText = "";
  private topicHint?: string;
  private dock: DockCorner = "bl";
  private freePos?: { x: number; y: number };
  private copyTimer?: number;
  private dragging = false;
  private dragOffset = { x: 0, y: 0 };

  constructor(private readonly el: OutputDisplayElements) {
    this.loadPosition();
    this.bindControls();
    this.syncLayout();
  }

  setStyle(style: OutputTextStyle): void {
    if (this.style === style) return;
    this.style = style;
    if (style === "subtitle") this.collapsed = false;
    this.el.root.dataset.outputStyle = style;
    this.syncLayout();
    if (this.rawText) this.renderBody(true);
  }

  getStyle(): OutputTextStyle {
    return this.style;
  }

  setContent(text: string, revision: number, topicHint?: string): void {
    const changed = text !== this.rawText;
    this.rawText = text;
    this.topicHint = topicHint;
    this.available = true;
    this.el.root.dataset.revision = String(revision);
    this.updateKicker();
    if (changed) this.renderBody(true);
    this.syncVisibility();
  }

  hideForScene(): void {
    this.available = false;
    this.el.root.hidden = true;
    this.el.restorePill.hidden = true;
  }

  toggleUserHidden(): boolean {
    if (!this.available) return false;
    this.userHidden = !this.userHidden;
    this.syncVisibility();
    return true;
  }

  private renderBody(animateReveal: boolean): void {
    // Clear cached engineeringText WeakMap identity when switching into/out of subtitle word spans
    this.el.body.replaceChildren();
    const probe = document.createElement("span");
    engineeringText(probe, this.rawText);
    this.el.body.append(...Array.from(probe.childNodes));
    if (this.style === "subtitle" && animateReveal) {
      applySubtitleReveal(this.el.body);
    }
    this.el.root.classList.remove("reply-reveal");
    void this.el.root.offsetWidth;
    this.el.root.classList.add("reply-reveal");
  }

  private updateKicker(): void {
    if (this.style === "editorial") {
      this.el.kicker.textContent = deriveEditorialKicker(this.rawText, this.topicHint);
    } else if (this.style === "draggable") {
      this.el.kicker.textContent = "INSIGHT · DRAG";
    } else {
      this.el.kicker.textContent = deriveEditorialKicker(this.rawText, this.topicHint);
    }
  }

  private syncVisibility(): void {
    if (!this.available) {
      this.el.root.hidden = true;
      this.el.restorePill.hidden = true;
      return;
    }
    this.el.root.hidden = this.userHidden;
    this.el.restorePill.hidden = !this.userHidden;
  }

  private syncLayout(): void {
    const { root, dockBtn, copyBtn, collapseBtn } = this.el;
    root.dataset.outputStyle = this.style;
    root.dataset.dock = this.dock;
    root.classList.toggle("is-collapsed", this.collapsed);
    collapseBtn.textContent = this.collapsed ? "+" : "–";
    collapseBtn.title = this.collapsed ? "Expand explanation" : "Collapse to 1-line pill";
    collapseBtn.setAttribute("aria-expanded", String(!this.collapsed));

    const isDraggable = this.style === "draggable";
    dockBtn.hidden = !isDraggable;
    dockBtn.textContent = DOCK_LABELS[this.dock];
    copyBtn.hidden = !isDraggable;
    collapseBtn.hidden = this.style === "subtitle";

    if (isDraggable && this.freePos) {
      root.classList.add("is-free");
      root.style.left = `${this.freePos.x}px`;
      root.style.top = `${this.freePos.y}px`;
      root.style.right = "auto";
      root.style.bottom = "auto";
    } else {
      root.classList.remove("is-free");
      root.style.left = "";
      root.style.top = "";
      root.style.right = "";
      root.style.bottom = "";
    }
    this.updateKicker();
  }

  private bindControls(): void {
    this.el.collapseBtn.addEventListener("click", () => {
      this.collapsed = !this.collapsed;
      this.syncLayout();
    });

    this.el.hideBtn.addEventListener("click", () => {
      this.userHidden = true;
      this.syncVisibility();
    });

    this.el.restorePill.addEventListener("click", () => {
      this.userHidden = false;
      this.syncVisibility();
    });

    this.el.dockBtn.addEventListener("click", () => {
      this.dock = nextDockCorner(this.dock);
      this.freePos = undefined;
      this.savePosition();
      this.syncLayout();
    });

    this.el.copyBtn.addEventListener("click", () => {
      if (!this.rawText) return;
      void navigator.clipboard?.writeText(this.rawText).then(() => {
        this.el.copyBtn.textContent = "Copied";
        window.clearTimeout(this.copyTimer);
        this.copyTimer = window.setTimeout(() => {
          this.el.copyBtn.textContent = "Copy";
        }, 1400);
      }).catch(() => {});
    });

    this.el.chrome.addEventListener("pointerdown", (e) => {
      if (this.style !== "draggable") return;
      if ((e.target as HTMLElement).closest("button")) return;
      const rect = this.el.root.getBoundingClientRect();
      this.dragging = true;
      this.dragOffset = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      this.el.root.classList.add("is-dragging");
      this.el.chrome.setPointerCapture(e.pointerId);
    });

    this.el.chrome.addEventListener("pointermove", (e) => {
      if (!this.dragging) return;
      const rect = this.el.root.getBoundingClientRect();
      this.freePos = clampCardPosition(
        e.clientX - this.dragOffset.x,
        e.clientY - this.dragOffset.y,
        rect.width,
        rect.height,
        window.innerWidth,
        window.innerHeight,
      );
      this.syncLayout();
    });

    const endDrag = (e: PointerEvent) => {
      if (!this.dragging) return;
      this.dragging = false;
      this.el.root.classList.remove("is-dragging");
      if (this.el.chrome.hasPointerCapture(e.pointerId)) {
        this.el.chrome.releasePointerCapture(e.pointerId);
      }
      this.savePosition();
    };
    this.el.chrome.addEventListener("pointerup", endDrag);
    this.el.chrome.addEventListener("pointercancel", endDrag);

    window.addEventListener("resize", () => {
      if (this.style !== "draggable" || !this.freePos) return;
      const rect = this.el.root.getBoundingClientRect();
      this.freePos = clampCardPosition(
        this.freePos.x,
        this.freePos.y,
        rect.width,
        rect.height,
        window.innerWidth,
        window.innerHeight,
      );
      this.syncLayout();
    });
  }

  private loadPosition(): void {
    try {
      const raw = localStorage.getItem(POS_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<SavedPosition>;
      if (saved.dock && DOCK_ORDER.includes(saved.dock)) this.dock = saved.dock;
      if (saved.free && typeof saved.free.x === "number" && typeof saved.free.y === "number") {
        this.freePos = { x: saved.free.x, y: saved.free.y };
      }
    } catch { /* ignore */ }
  }

  private savePosition(): void {
    try {
      const payload: SavedPosition = { dock: this.dock, ...(this.freePos ? { free: this.freePos } : {}) };
      localStorage.setItem(POS_KEY, JSON.stringify(payload));
    } catch { /* ignore */ }
  }
}
