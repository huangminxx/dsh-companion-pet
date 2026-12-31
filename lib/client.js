window.__ModuleLoader__.load({
	id: "dsh-companion-pet",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_dom_client = require("react-dom/client");
		let react_jsx_runtime = require("react/jsx-runtime");
		// src/client/urls.ts
		/**
		* This deployment serves the DSH Web GUI behind a path prefix
		* (`https://host/app/fn-deepseek-harness`), so an absolute path like
		* `/companion-pet-assets/...` would resolve to the origin root and 404.
		* Resolve all plugin URLs against document.baseURI instead.
		*/
		function withBase(path) {
			if (typeof document === "undefined" || typeof document.baseURI !== "string") return path;
			try {
				return new URL(path.replace(/^\/+/, ""), document.baseURI).toString();
			} catch {
				return path;
			}
		}
		const apiUrl = (path) => withBase(path);
		const assetUrl = (path) => withBase(path);
		// src/client/pet-store.ts
		const POLL_MS = 2e3;
		const FEEDBACK_MS = 2600;
		function emptySnapshot() {
			return {
				status: "loading",
				state: null,
				pets: [],
				feedback: null
			};
		}
		/**
		* Polls /api/companion-pet/state every 2s with a monotonic sequence guard and
		* visibility-aware scheduling. Missing the network keeps the last snapshot.
		*/
		var PetStore = class {
			snapshot = emptySnapshot();
			listeners = /* @__PURE__ */ new Set();
			seq = 0;
			timer = null;
			started = false;
			fetchImpl;
			doc;
			constructor(opts = {}) {
				this.fetchImpl = opts.fetchImpl ?? (typeof fetch !== "undefined" ? fetch.bind(globalThis) : void 0);
				this.doc = opts.doc ?? (typeof document !== "undefined" ? document : void 0);
			}
			getSnapshot = () => this.snapshot;
			subscribe = (listener) => {
				this.listeners.add(listener);
				return () => this.listeners.delete(listener);
			};
			emit(next) {
				this.snapshot = {
					...this.snapshot,
					...next
				};
				for (const l of this.listeners) l();
			}
			start() {
				if (this.started) return;
				this.started = true;
				this.loadPets();
				this.schedule();
				this.doc?.addEventListener("visibilitychange", this.onVisibility);
			}
			stop() {
				this.started = false;
				if (this.timer !== null) clearTimeout(this.timer);
				this.timer = null;
				this.doc?.removeEventListener("visibilitychange", this.onVisibility);
			}
			onVisibility = () => {
				if (!this.started) return;
				if (this.doc?.visibilityState === "visible") {
					this.poll();
					this.schedule();
				} else if (this.timer !== null) {
					clearTimeout(this.timer);
					this.timer = null;
				}
			};
			schedule() {
				if (this.timer !== null) clearTimeout(this.timer);
				this.timer = setTimeout(() => {
					this.poll().finally(() => this.schedule());
				}, POLL_MS);
			}
			async loadPets() {
				try {
					const res = await this.fetchImpl(apiUrl("api/companion-pet/pets"), { cache: "no-store" });
					if (res.ok) {
						const pets = await res.json();
						this.emit({ pets });
					}
				} catch {}
			}
			async poll() {
				const seq = ++this.seq;
				try {
					const res = await this.fetchImpl(apiUrl("api/companion-pet/state"), { cache: "no-store" });
					if (!res.ok) throw new Error(`http ${res.status}`);
					const state = await res.json();
					if (seq !== this.seq) return;
					this.emit({
						state,
						status: "ready"
					});
				} catch {
					if (seq !== this.seq) return;
					if (this.snapshot.state) this.emit({});
					else this.emit({ status: "error" });
				}
			}
			showFeedback(text) {
				const until = Date.now() + FEEDBACK_MS;
				this.emit({ feedback: {
					text,
					until
				} });
				setTimeout(() => {
					if (this.snapshot.feedback?.until === until) this.emit({ feedback: null });
				}, FEEDBACK_MS);
			}
			async post(path, body) {
				try {
					return await (await this.fetchImpl(apiUrl(path), {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify(body)
					})).json();
				} catch {
					return { ok: false };
				}
			}
			async interact(kind) {
				const r = await this.post("api/companion-pet/interact", { kind });
				this.showFeedback(r?.message ?? (r?.accepted ? "" : r?.error ?? ""));
				this.poll();
				return r;
			}
		};
		const petStore = new PetStore();
		// src/client/spritesheet.ts
		/** Codex original percentage formula: col/(columns-1)*100%, row/(rows-1)*100%. */
		function codexBackgroundPosition(col, row, columns, rows) {
			return `${columns <= 1 ? 0 : col / (columns - 1) * 100}% ${rows <= 1 ? 0 : row / (rows - 1) * 100}%`;
		}
		function pickLookFrame(dx, dy) {
			if (Math.hypot(dx, dy) <= 1) return null;
			const angle = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
			const dir = Math.round(angle / 22.5) % 16;
			return {
				dir,
				row: 9 + Math.floor(dir / 8),
				col: dir % 8
			};
		}
		function animFrames(def, animation) {
			const a = def.animations[animation];
			if (!a) return [];
			const out = [];
			for (let i = 0; i < a.frameCount; i += 1) out.push({
				row: a.row,
				col: i,
				dur: a.durationsMs[i] ?? a.durationsMs[a.durationsMs.length - 1] ?? 100
			});
			return out;
		}
		/** Average gap between blinks while the pet waits (open-eye frames loop in between). */
		const WAITING_BLINK_INTERVAL_MS = 5e3;
		/**
		* Waiting-state plan for pets whose waiting animation has closed-eye frames:
		* stay in the waiting pose, loop the open-eye frames and play the blink frames
		* roughly every WAITING_BLINK_INTERVAL_MS instead of falling back to idle.
		*/
		function buildWaitingBlinkPlan(def) {
			const anim = animFrames(def, "waiting");
			const blinkIdx = new Set((def.waitingBlinkFrames ?? []).filter((i) => i >= 0 && i < anim.length));
			if (blinkIdx.size === 0) return null;
			const blink = anim.filter((_, i) => blinkIdx.has(i));
			const open = anim.filter((_, i) => !blinkIdx.has(i));
			if (open.length === 0 || blink.length === 0) return null;
			const openMs = open.reduce((sum, f) => sum + f.dur, 0);
			const blinkMs = blink.reduce((sum, f) => sum + f.dur, 0);
			const repeats = Math.max(1, Math.round(Math.max(0, WAITING_BLINK_INTERVAL_MS - blinkMs) / Math.max(1, openMs)));
			const frames = [];
			for (let r = 0; r < repeats; r += 1) frames.push(...open);
			frames.push(...blink);
			return {
				frames,
				loopStart: 0
			};
		}
		/**
		* Codex v2 `b()` playback plan:
		*  - paused: [anim[0]], no loop
		*  - state idle: idleSlow looped
		*  - state waiting: occasional-blink loop when the pet has waiting blink frames
		*  - loop=true: the animation looped
		*  - otherwise: anim x3 then idleSlow looped
		*/
		function buildFramePlan(def, state, paused, loop) {
			const anim = animFrames(def, state);
			const idle = animFrames(def, "idle").map((f, i) => ({
				...f,
				dur: def.idleSlowDurationsMs[i] ?? f.dur
			}));
			if (paused) return {
				frames: anim.length > 0 ? [anim[0]] : [],
				loopStart: null
			};
			if (state === "idle") return {
				frames: idle,
				loopStart: 0
			};
			if (state === "waiting") {
				const waitingPlan = buildWaitingBlinkPlan(def);
				if (waitingPlan !== null) return waitingPlan;
			}
			if (loop) return {
				frames: anim,
				loopStart: 0
			};
			return {
				frames: [
					...anim,
					...anim,
					...anim,
					...idle
				],
				loopStart: anim.length * 3
			};
		}
		// src/client/PetSprite.tsx
		/** How long a static look frame stays after the pointer stops moving (then idle animation resumes). */
		const LOOK_POINTER_IDLE_MS = 2e3;
		function usePrefersReducedMotion() {
			const [reduced, setReduced] = (0, react.useState)(() => {
				return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
			});
			(0, react.useEffect)(() => {
				if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
				const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
				const onChange = () => setReduced(mq.matches);
				mq.addEventListener?.("change", onChange);
				return () => mq.removeEventListener?.("change", onChange);
			}, []);
			return reduced;
		}
		function PetSprite(props) {
			const { def, animation, display, paused: pausedProp, onPet } = props;
			const onFrameCellRef = (0, react.useRef)(props.onFrameCell);
			onFrameCellRef.current = props.onFrameCell;
			const ref = (0, react.useRef)(null);
			const [hovered, setHovered] = (0, react.useState)(false);
			const [look, setLook] = (0, react.useState)(null);
			const paused = usePrefersReducedMotion() || pausedProp === true;
			const effectiveState = hovered ? "jumping" : animation;
			const lookActive = look !== null && !paused && !!def.look && def.look.activeStates.includes(effectiveState);
			(0, react.useEffect)(() => {
				if (typeof window === "undefined" || !def.look) return;
				let raf = 0;
				let lastX = -9999;
				let lastY = -9999;
				let idleTimer = null;
				const onMove = (ev) => {
					lastX = ev.clientX;
					lastY = ev.clientY;
					if (idleTimer !== null) clearTimeout(idleTimer);
					idleTimer = setTimeout(() => {
						setLook(null);
					}, LOOK_POINTER_IDLE_MS);
					if (raf !== 0) return;
					raf = window.requestAnimationFrame(() => {
						raf = 0;
						const el = ref.current;
						if (!el) return;
						const r = el.getBoundingClientRect();
						const next = pickLookFrame(lastX - (r.left + r.width / 2), lastY - (r.top + r.height / 2));
						setLook((prev) => {
							if (prev === null && next === null) return prev;
							if (prev && next && prev.dir === next.dir) return prev;
							return next;
						});
					});
				};
				window.addEventListener("mousemove", onMove, { passive: true });
				return () => {
					window.removeEventListener("mousemove", onMove);
					if (raf !== 0) window.cancelAnimationFrame(raf);
					if (idleTimer !== null) clearTimeout(idleTimer);
				};
			}, [def.look]);
			(0, react.useEffect)(() => {
				const el = ref.current;
				if (!el) return;
				el.style.backgroundImage = `url("${assetUrl(def.spritesheetUrl)}")`;
				el.style.backgroundSize = `${def.columns * 100}% ${def.atlasRows * 100}%`;
				el.style.backgroundRepeat = "no-repeat";
				if (lookActive && look) {
					el.style.backgroundPosition = codexBackgroundPosition(look.col, look.row, def.columns, def.atlasRows);
					onFrameCellRef.current?.(look.row, look.col);
					return;
				}
				const plan = buildFramePlan(def, effectiveState, paused, false);
				if (plan.frames.length === 0) return;
				let timer = null;
				const paint = (idx) => {
					const f = plan.frames[idx];
					if (!f) return;
					el.style.backgroundPosition = codexBackgroundPosition(f.col, f.row, def.columns, def.atlasRows);
					onFrameCellRef.current?.(f.row, f.col);
				};
				const step = (idx) => {
					paint(idx);
					const f = plan.frames[idx];
					if (!f) return;
					const next = idx + 1 < plan.frames.length ? idx + 1 : plan.loopStart;
					if (next !== null && next !== void 0) timer = setTimeout(() => step(next), f.dur);
				};
				step(0);
				return () => {
					if (timer !== null) clearTimeout(timer);
				};
			}, [
				def,
				effectiveState,
				paused,
				lookActive,
				look?.row,
				look?.col
			]);
			const width = Math.round(display.size * def.cell.width / def.cell.height);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				ref,
				className: "cp-pet",
				"data-companion-pet-animation": effectiveState,
				"aria-hidden": "true",
				style: {
					width,
					height: display.size,
					...props.style
				},
				onPointerEnter: () => setHovered(true),
				onPointerLeave: () => setHovered(false),
				onClick: () => onPet?.()
			});
		}
		// src/client/sheet-metrics.ts
		const cache = /* @__PURE__ */ new Map();
		function loadSheetTops(def) {
			const key = `${def.spritesheetUrl}|${def.columns}x${def.atlasRows}|${def.cell.width}x${def.cell.height}`;
			const cached = cache.get(key);
			if (cached) return cached;
			const task = (async () => {
				try {
					if (typeof document === "undefined" || typeof Image === "undefined") return null;
					if (typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent)) return null;
					const width = def.columns * def.cell.width;
					const height = def.atlasRows * def.cell.height;
					const canvas = document.createElement("canvas");
					canvas.width = width;
					canvas.height = height;
					const ctx = canvas.getContext("2d", { willReadFrequently: true });
					if (!ctx) return null;
					const img = new Image();
					img.src = assetUrl(def.spritesheetUrl);
					await img.decode();
					ctx.clearRect(0, 0, width, height);
					ctx.drawImage(img, 0, 0);
					const data = ctx.getImageData(0, 0, width, height).data;
					const rows = [];
					for (let r = 0; r < def.atlasRows; r += 1) {
						const row = [];
						for (let c = 0; c < def.columns; c += 1) {
							let top = def.cell.height;
							const x0 = c * def.cell.width;
							const y0 = r * def.cell.height;
							for (let y = 0; y < def.cell.height; y += 1) {
								let found = false;
								const py = y0 + y;
								for (let x = 0; x < def.cell.width; x += 1) if ((data[(py * width + x0 + x) * 4 + 3] ?? 0) > 8) {
									found = true;
									break;
								}
								if (found) {
									top = y;
									break;
								}
							}
							row.push(top / def.cell.height);
						}
						rows.push(row);
					}
					return rows;
				} catch {
					return null;
				}
			})();
			cache.set(key, task);
			return task;
		}
		// src/client/styles.ts
		const STYLES = `
.cp-root{position:fixed;z-index:2147483000;display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif}
.cp-pet{pointer-events:auto;background-repeat:no-repeat;cursor:pointer;filter:drop-shadow(0 8px 10px rgba(20,26,45,.22));user-select:none;touch-action:none;will-change:background-position}
.cp-bubble{pointer-events:none;max-width:260px;border-radius:12px;padding:6px 10px;font-size:13px;line-height:1.4;color:#e9edff;background:rgba(24,30,48,.88);border:1px solid rgba(120,140,210,.35);box-shadow:0 6px 18px rgba(10,18,42,.25);word-break:break-word}
/* Multi-session "+N" badge temporarily disabled.
.cp-session-more{pointer-events:auto;font:inherit;font-size:12px;line-height:1.1;padding:4px 8px;border-radius:999px;cursor:pointer}
*/
.cp-feedback{pointer-events:none;max-width:260px;border-radius:12px;padding:4px 9px;font-size:12px;color:#1c2440;background:rgba(230,238,255,.95);border:1px solid rgba(120,140,210,.4)}
/* Three visible lines: line 1 is the session title, then two scrolling lines of thinking text. */
.cp-think{pointer-events:none;width:max-content;max-width:320px;box-sizing:border-box;border-radius:16px;padding:8px 13px;margin-bottom:calc(2px - var(--cp-pet-content-top, 0px) - 6px);font-size:12.5px;color:#1c1c1e;background:rgba(255,255,255,.95);border:1px solid rgba(20,26,45,.08);box-shadow:0 8px 24px rgba(20,26,45,.16)}
.cp-think-title{font-size:12px;line-height:1.35;font-weight:700;color:#111;opacity:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:2px}
.cp-think-body{max-height:calc(1.55em * 2);overflow-y:auto;white-space:pre-wrap;word-break:break-word;line-height:1.55;scroll-behavior:smooth;scrollbar-width:none;-ms-overflow-style:none}
.cp-think-body::-webkit-scrollbar{display:none;width:0;height:0}
.cp-think-text{display:block}
.cp-summon{position:fixed;z-index:2147483000;pointer-events:auto;border:1px solid rgba(120,140,210,.5);border-radius:999px;padding:6px 12px;font-size:12px;background:#1d2540;color:#e9edff;cursor:pointer}
.cp-settings{display:flex;flex-direction:column;gap:14px;padding:6px 2px 20px}
.cp-settings h3{margin:0;font-size:15px}
.cp-settings .cp-muted{opacity:.65;font-size:12px}
.cp-grid{display:grid;grid-template-columns:repeat(3,minmax(120px,1fr));gap:8px}
.cp-card{appearance:none;font:inherit;color:inherit;text-align:center;cursor:pointer;background:transparent;border:1px solid rgba(128,136,160,.35);border-radius:10px;padding:8px 6px;display:flex;flex-direction:column;align-items:center;gap:2px}
.cp-card.sel{border-color:currentColor;box-shadow:0 0 0 1px currentColor}
.cp-thumb{width:48px;height:52px;background-repeat:no-repeat;background-size:800% auto}
.cp-card .cp-cname{font-size:12px;font-weight:600}
.cp-card .cp-cdesc{font-size:10.5px;opacity:.62;line-height:1.3;min-height:26px}
.cp-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:12px}
.cp-row input[type=range]{width:180px}
.cp-select{font:inherit;font-size:12px;border:1px solid rgba(128,136,160,.45);border-radius:8px;padding:4px 8px;background:transparent;color:inherit}
.cp-btn{font:inherit;font-size:12px;border:1px solid rgba(128,136,160,.45);border-radius:8px;padding:4px 10px;background:transparent;color:inherit;cursor:pointer}
.cp-approval{position:absolute;top:calc(100% + 6px);left:50%;transform:translateX(-50%);display:flex;gap:8px;pointer-events:auto;white-space:nowrap}
.cp-approval-btn{font:inherit;font-size:12px;font-weight:600;border-radius:999px;padding:5px 14px;border:1px solid transparent;cursor:pointer;box-shadow:0 4px 12px rgba(15,23,42,.18)}
.cp-approve{background:#16a34a;color:#fff;border-color:#15803d}
.cp-deny{background:rgba(255,255,255,.95);color:#374151;border-color:rgba(128,136,160,.45)}
`;
		// src/client/PetDockEntry.tsx
		const EMPTY_APPROVALS = /* @__PURE__ */ new Map();
		const EMPTY_APPROVAL_SOURCE = {
			subscribe: () => () => {},
			getSnapshot: () => EMPTY_APPROVALS
		};
		/** Three-line bubble: line 1 is the session title, then two scrolling lines of reasoning text. */
		function ThinkingBubble({ text, title }) {
			const ref = (0, react.useRef)(null);
			(0, react.useEffect)(() => {
				const el = ref.current;
				if (el) el.scrollTop = el.scrollHeight;
			}, [text]);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "cp-think",
				role: "status",
				"aria-label": "思考过程",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "cp-think-title",
					title,
					children: title || "新会话"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "cp-think-body",
					ref,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "cp-think-text",
						children: text
					})
				})]
			});
		}
		function PetDockEntry({ store = petStore, approvalSource = EMPTY_APPROVAL_SOURCE }) {
			const snap = (0, react.useSyncExternalStore)(store.subscribe, store.getSnapshot);
			const subscribeApprovals = (0, react.useCallback)((listener) => approvalSource.subscribe(listener), [approvalSource]);
			const getApprovals = (0, react.useCallback)(() => approvalSource.getSnapshot(), [approvalSource]);
			const pendingApprovals = (0, react.useSyncExternalStore)(subscribeApprovals, getApprovals);
			const [dragPos, setDragPos] = (0, react.useState)(null);
			const dragRef = (0, react.useRef)(null);
			const justDraggedRef = (0, react.useRef)(false);
			const rootRef = (0, react.useRef)(null);
			const topsRef = (0, react.useRef)(null);
			const cellRef = (0, react.useRef)(null);
			const sizeRef = (0, react.useRef)(0);
			const state = snap.state;
			const def = state ? snap.pets.find((p) => p.id === state.pet.id) : void 0;
			sizeRef.current = state?.display.size ?? sizeRef.current;
			const applyCellTop = () => {
				const cell = cellRef.current;
				const tops = topsRef.current;
				const root = rootRef.current;
				if (!cell || !tops || !root) return;
				const ratio = tops[cell.row]?.[cell.col] ?? 0;
				root.style.setProperty("--cp-pet-content-top", `${(ratio * sizeRef.current).toFixed(2)}px`);
			};
			(0, react.useEffect)(() => {
				let cancelled = false;
				topsRef.current = null;
				rootRef.current?.style.removeProperty("--cp-pet-content-top");
				if (def) loadSheetTops(def).then((tops) => {
					if (cancelled || !tops) return;
					topsRef.current = tops;
					applyCellTop();
				});
				return () => {
					cancelled = true;
				};
			}, [def?.id, def?.spritesheetUrl]);
			(0, react.useEffect)(() => {
				applyCellTop();
			}, [state?.display.size]);
			if (!state) return null;
			if (!state.enabled) return null;
			const display = state.display;
			const surface = display.surface ?? "inline";
			if (state.shell?.state === "running" && surface !== "inline" && surface !== "both") return null;
			if (!display.visible) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("style", {
				"data-companion-pet": true,
				children: STYLES
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
				type: "button",
				className: "cp-summon",
				style: {
					right: display.right,
					bottom: display.bottom
				},
				onClick: () => {
					store.post("/api/companion-pet/set-visible", { visible: true }).then(() => store.poll());
				},
				children: "召唤宠物"
			})] });
			const pos = dragPos ?? {
				right: display.right,
				bottom: display.bottom
			};
			const petWidth = Math.round(display.size * ((def?.cell.width ?? 192) / (def?.cell.height ?? 208)));
			const rootStyle = {
				right: pos.right,
				bottom: pos.bottom,
				width: petWidth
			};
			const onPointerDown = (e) => {
				if (e.button !== 0) return;
				dragRef.current = {
					sx: e.clientX,
					sy: e.clientY,
					right: pos.right,
					bottom: pos.bottom,
					moved: false
				};
				e.currentTarget.setPointerCapture?.(e.pointerId);
			};
			const onPointerMove = (e) => {
				const d = dragRef.current;
				if (!d) return;
				const dx = e.clientX - d.sx;
				const dy = e.clientY - d.sy;
				if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
				if (d.moved) setDragPos({
					right: Math.max(0, d.right - dx),
					bottom: Math.max(0, d.bottom - dy)
				});
			};
			const onPointerUp = (e) => {
				const d = dragRef.current;
				dragRef.current = null;
				if (!d) return;
				if (d.moved) {
					justDraggedRef.current = true;
					const right = Math.max(0, d.right - (e.clientX - d.sx));
					const bottom = Math.max(0, d.bottom - (e.clientY - d.sy));
					store.post("/api/companion-pet/set-config", {
						right: Math.round(right),
						bottom: Math.round(bottom)
					}).then(() => store.poll());
					setDragPos(null);
				}
			};
			const bubbleText = snap.feedback?.text || state.bubble;
			const bubbleFontSize = Math.max(10, Math.min(24, 12 * (display.size / 160) * display.bubbleScale));
			const thinkingText = (state.thinking ?? "").trim();
			let approval;
			for (const candidate of pendingApprovals.values()) if (candidate?.kind === "approval" && candidate.answerable !== false && typeof candidate.answer === "function") {
				approval = candidate;
				break;
			}
			const answerApproval = (outcome) => {
				if (!approval?.answer) return;
				try {
					const result = approval.answer(outcome);
					if (result && typeof result.then === "function") result.catch(() => {});
				} catch {}
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("style", {
				"data-companion-pet": true,
				children: STYLES
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "cp-root",
				ref: rootRef,
				style: rootStyle,
				"data-companion-pet-state": state.animation,
				children: [
					thinkingText ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ThinkingBubble, {
						text: thinkingText,
						title: state.sessionTitle
					}) : bubbleText ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "cp-bubble",
						style: { fontSize: bubbleFontSize },
						children: bubbleText
					}) : null,
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "cp-hit",
						style: {
							pointerEvents: "auto",
							touchAction: "none"
						},
						onPointerDown,
						onPointerMove,
						onPointerUp,
						onPointerCancel: onPointerUp,
						children: def ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PetSprite, {
							def,
							animation: state.animation,
							display,
							onFrameCell: (row, col) => {
								cellRef.current = {
									row,
									col
								};
								applyCellTop();
							},
							onPet: () => {
								if (justDraggedRef.current) {
									justDraggedRef.current = false;
									return;
								}
								store.interact("pet");
							}
						}) : null
					}),
					approval ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "cp-approval",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: "cp-approval-btn cp-approve",
							onClick: () => answerApproval("allowed-once"),
							children: "同意"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: "cp-approval-btn cp-deny",
							onClick: () => answerApproval("rejected"),
							children: "拒绝"
						})]
					}) : null
				]
			})] });
		}
		// src/client/approvals.ts
		const LOCAL_ANSWER_TTL_MS = 15e3;
		function sleep(ms) {
			return new Promise((resolve) => setTimeout(resolve, ms));
		}
		/**
		* Bridges DSH's client-side PendingInteraction approvals to the desktop shell:
		*  - posts the currently pending approvals so shell buttons can render;
		*  - long-polls shell answers (works even when the DSH window is minimized);
		*  - resolves the original PendingApproval through its own answer() method.
		* This never intercepts the approval waterfall itself, so the normal DSH
		* approval UI and this bridge can be used interchangeably.
		*/
		function startApprovalBridge(options) {
			const source = options.source;
			if (!source || typeof source.subscribe !== "function") return () => {};
			const fetcher = options.fetchImpl ?? ((input, init) => fetch(input, init));
			const waitSeconds = Math.max(0, Math.min(30, options.waitSeconds ?? 15));
			let stopped = false;
			let lastPosted = "";
			let loopRunning = false;
			let abortController = null;
			const localAnswered = /* @__PURE__ */ new Map();
			function shellRunning() {
				return options.shellState?.getSnapshot()?.state?.shell?.state === "running";
			}
			function cleanupAnswered() {
				const now = Date.now();
				const snapshot = source.getSnapshot();
				for (const [id, at] of [...localAnswered]) if (now - at > LOCAL_ANSWER_TTL_MS || !snapshot?.has(id)) localAnswered.delete(id);
			}
			function currentList() {
				const out = [];
				const snapshot = source.getSnapshot();
				if (!snapshot) return out;
				for (const [id, value] of snapshot) {
					if (!value || value.kind !== "approval" || value.answerable === false || typeof value.answer !== "function") continue;
					if (localAnswered.has(id)) continue;
					out.push({
						id,
						...typeof value.toolName === "string" && value.toolName ? { toolName: value.toolName.slice(0, 200) } : {},
						...typeof value.reason === "string" && value.reason ? { reason: value.reason.slice(0, 500) } : {}
					});
				}
				return out;
			}
			function postApprovals(force = false) {
				if (stopped) return;
				const list = currentList();
				const json = JSON.stringify(list);
				if (!force && json === lastPosted) return;
				lastPosted = json;
				try {
					fetcher(apiUrl("api/companion-pet/approvals"), {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify({ approvals: list }),
						cache: "no-store"
					}).catch(() => {
						lastPosted = "";
					});
				} catch {
					lastPosted = "";
				}
			}
			function processAnswers(answers) {
				if (!answers || answers.length === 0) return;
				const snapshot = source.getSnapshot();
				for (const answer of answers) {
					if (!answer || typeof answer.id !== "string") continue;
					const pending = snapshot?.get(answer.id);
					if (!pending || pending.kind !== "approval" || pending.answerable === false || typeof pending.answer !== "function") continue;
					const outcome = answer.outcome === "rejected" ? "rejected" : "allowed-once";
					localAnswered.set(answer.id, Date.now());
					try {
						const result = pending.answer(outcome);
						if (result && typeof result.then === "function") result.catch(() => {});
					} catch {}
				}
				cleanupAnswered();
				postApprovals();
			}
			async function pollLoop() {
				const controller = new AbortController();
				abortController = controller;
				loopRunning = true;
				try {
					while (!stopped && shellRunning() && currentList().length > 0) try {
						const res = await fetcher(apiUrl(`api/companion-pet/approvals/answers?wait=${waitSeconds}`), {
							signal: controller.signal,
							cache: "no-store"
						});
						if (!res.ok) throw new Error(`http ${res.status}`);
						processAnswers((await res.json())?.answers);
						cleanupAnswered();
						postApprovals();
					} catch {
						if (stopped || controller.signal.aborted) break;
						await sleep(1e3);
					}
				} finally {
					loopRunning = false;
					if (abortController === controller) abortController = null;
				}
			}
			function ensurePolling() {
				const should = shellRunning() && currentList().length > 0;
				if (should && !loopRunning && !stopped) pollLoop();
				if (!should && abortController) try {
					abortController.abort();
				} catch {}
			}
			function onSourceChange() {
				cleanupAnswered();
				postApprovals();
				ensurePolling();
			}
			function onShellStateChange() {
				postApprovals();
				ensurePolling();
			}
			const disposers = [source.subscribe(onSourceChange), options.shellState?.subscribe(onShellStateChange)];
			postApprovals();
			ensurePolling();
			const resync = setInterval(() => {
				if (stopped) return;
				cleanupAnswered();
				postApprovals(true);
				ensurePolling();
			}, 5e3);
			return () => {
				stopped = true;
				clearInterval(resync);
				try {
					abortController?.abort();
				} catch {}
				for (const dispose of disposers) if (dispose) try {
					dispose();
				} catch {}
			};
		}
		// src/client/locales.ts
		const zh = {
			"settings.title": "伙伴宠物",
			"settings.desc": "选择一只 DSH 伙伴宠物，它会随会话活动切换动作。",
			"settings.picker.title": "内置宠物（无 + 10 只）",
			"settings.none": "无",
			"settings.none.desc": "轻量级 Codex 小伙伴（关闭宠物）",
			"settings.size": "大小",
			"settings.visible": "显示宠物",
			"settings.summon": "召唤宠物",
			"settings.reset": "重置位置",
			"settings.damaged": "内置素材损坏",
			"bubble.summon": "召唤宠物",
			"settings.surface": "显示方式",
			"settings.surface.desktop": "桌面悬浮（首次开启时下载运行时）",
			"settings.surface.inline": "窗口内（默认）",
			"settings.surface.both": "同时显示（含桌面悬浮）",
			"settings.opacity": "悬浮窗透明度",
			"settings.shell": "桌面悬浮壳",
			"settings.shell.installing": "正在下载/安装桌面悬浮壳…",
			"settings.shell.starting": "正在启动…",
			"settings.shell.running": "运行中",
			"settings.shell.failed": "启动失败",
			"settings.shell.disabled": "未开启（当前在窗口内显示）",
			"settings.shell.enable": "开启桌面悬浮",
			"settings.shell.restart": "重试 / 重启悬浮壳",
			"settings.shell.note": "默认不会下载 Electron 运行时；只有选择「桌面悬浮 / 同时显示」或点击「开启桌面悬浮」后才会下载并安装（约 160MB，仅 Windows x64 自动安装）。开启后宠物会悬浮在其他应用之上，即使 DSH 最小化也仍在桌面上。"
		};
		const en = {
			"settings.title": "Companion pet",
			"settings.desc": "Pick a DSH companion pet; it reacts to session activity with animations.",
			"settings.picker.title": "Built-in pets (none + 10)",
			"settings.none": "None",
			"settings.none.desc": "Lightweight Codex companion (turns the pet off)",
			"settings.size": "Size",
			"settings.visible": "Show pet",
			"settings.summon": "Summon pet",
			"settings.reset": "Reset position",
			"settings.damaged": "Built-in assets damaged",
			"bubble.summon": "Summon pet",
			"settings.surface": "Display mode",
			"settings.surface.desktop": "Desktop overlay (downloads runtime on first enable)",
			"settings.surface.inline": "Inline in window (default)",
			"settings.surface.both": "Show both (includes desktop overlay)",
			"settings.opacity": "Overlay opacity",
			"settings.shell": "Desktop shell",
			"settings.shell.installing": "Downloading / installing the desktop shell…",
			"settings.shell.starting": "Starting…",
			"settings.shell.running": "Running",
			"settings.shell.failed": "Failed to start",
			"settings.shell.disabled": "Not enabled (showing in the window)",
			"settings.shell.enable": "Enable desktop overlay",
			"settings.shell.restart": "Retry / restart shell",
			"settings.shell.note": "No Electron runtime is downloaded by default; it is only downloaded and installed after you choose Desktop overlay / Show both or click Enable desktop overlay (~160 MB, auto-install on Windows x64 only). Once enabled the pet floats above other applications and stays visible even when DSH is minimized."
		};
		// src/client/PetSettingsCard.tsx
		function dict() {
			if (typeof navigator !== "undefined" && String(navigator.language || "").toLowerCase().startsWith("zh")) return zh;
			return typeof navigator !== "undefined" ? en : zh;
		}
		function PreviewThumb({ def }) {
			const [idx, setIdx] = (0, react.useState)(0);
			(0, react.useEffect)(() => {
				const durations = def.idleSlowDurationsMs;
				const t = setTimeout(() => setIdx((i) => (i + 1) % Math.max(1, def.animations.idle?.frameCount ?? 1)), durations[idx] ?? 1e3);
				return () => clearTimeout(t);
			}, [idx, def]);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: "cp-thumb",
				style: {
					backgroundImage: `url("${assetUrl(def.previewUrl ?? def.spritesheetUrl)}")`,
					backgroundPosition: `${idx / 7 * 100}% 0%`
				}
			});
		}
		function PetSettingsCard({ store = petStore }) {
			const snap = (0, react.useSyncExternalStore)(store.subscribe, store.getSnapshot);
			const t = dict();
			const state = snap.state;
			const pets = snap.pets;
			const [size, setSize] = (0, react.useState)(state?.display.size ?? 160);
			const [opacity, setOpacity] = (0, react.useState)(state?.display.opacity ?? 1);
			(0, react.useEffect)(() => {
				if (state) setSize(state.display.size);
			}, [state?.display.size]);
			(0, react.useEffect)(() => {
				if (state) setOpacity(state.display.opacity ?? 1);
			}, [state?.display.opacity]);
			const shell = state?.shell;
			const shellLabel = !shell ? "" : shell.state === "running" ? t["settings.shell.running"] : shell.state === "installing" ? t["settings.shell.installing"] : shell.state === "starting" ? t["settings.shell.starting"] : shell.state === "failed" ? t["settings.shell.failed"] : t["settings.shell.disabled"];
			(0, react.useEffect)(() => {
				if (pets.length === 0) store.loadPets();
			}, [pets.length, store]);
			const noneSelected = !!state && !state.display.visible;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "cp-settings",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("style", {
						"data-companion-pet": true,
						children: STYLES
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: t["settings.title"] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "cp-muted",
						children: t["settings.desc"]
					})] }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "cp-muted",
						children: t["settings.picker.title"]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "cp-grid",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							type: "button",
							className: `cp-card${noneSelected ? " sel" : ""}`,
							onClick: () => {
								store.post("/api/companion-pet/set-visible", { visible: false }).then(() => store.poll());
							},
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: "cp-thumb",
									style: {
										display: "flex",
										alignItems: "center",
										justifyContent: "center"
									},
									children: "∅"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: "cp-cname",
									children: t["settings.none"]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: "cp-cdesc",
									children: t["settings.none.desc"]
								})
							]
						}), pets.map((p) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							type: "button",
							className: `cp-card${state?.pet.id === p.id && state.display.visible ? " sel" : ""}`,
							onClick: () => {
								store.post("/api/companion-pet/set-pet", { petId: p.id }).then(() => store.post("/api/companion-pet/set-visible", { visible: true })).then(() => store.poll());
							},
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(PreviewThumb, { def: p }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: "cp-cname",
									children: p.displayName
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: "cp-cdesc",
									children: p.description
								}),
								p.damaged ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: "cp-cdesc",
									children: t["settings.damaged"]
								}) : null
							]
						}, p.id))]
					}),
					state ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "cp-row",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t["settings.size"] }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									type: "range",
									min: 32,
									max: 1024,
									step: 8,
									value: size,
									onChange: (e) => setSize(Number(e.target.value)),
									onMouseUp: () => {
										store.post("/api/companion-pet/set-config", { size }).then(() => store.poll());
									},
									onTouchEnd: () => {
										store.post("/api/companion-pet/set-config", { size }).then(() => store.poll());
									}
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [size, "px"] })
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "cp-row",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", { children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										type: "checkbox",
										checked: state.display.visible,
										onChange: (e) => {
											store.post("/api/companion-pet/set-visible", { visible: e.target.checked }).then(() => store.poll());
										}
									}),
									" ",
									t["settings.visible"]
								] }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: "cp-btn",
									onClick: () => {
										store.post("/api/companion-pet/set-visible", { visible: true }).then(() => store.poll());
									},
									children: t["settings.summon"]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: "cp-btn",
									onClick: () => {
										store.post("/api/companion-pet/set-config", {
											right: 24,
											bottom: 120
										}).then(() => store.poll());
									},
									children: t["settings.reset"]
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "cp-row",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t["settings.surface"] }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
								className: "cp-select",
								value: state.display.surface ?? "inline",
								onChange: (e) => {
									store.post("/api/companion-pet/set-config", { surface: e.target.value }).then(() => store.poll());
								},
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: "desktop",
										children: t["settings.surface.desktop"]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: "inline",
										children: t["settings.surface.inline"]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: "both",
										children: t["settings.surface.both"]
									})
								]
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "cp-row",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t["settings.opacity"] }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									type: "range",
									min: .3,
									max: 1,
									step: .05,
									value: opacity,
									onChange: (e) => setOpacity(Number(e.target.value)),
									onMouseUp: () => {
										store.post("/api/companion-pet/set-config", { opacity }).then(() => store.poll());
									},
									onTouchEnd: () => {
										store.post("/api/companion-pet/set-config", { opacity }).then(() => store.poll());
									}
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [Math.round(opacity * 100), "%"] })
							]
						}),
						shell ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "cp-row",
							style: {
								alignItems: "flex-start",
								flexDirection: "column",
								gap: 6
							},
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t["settings.shell"] }),
									"：",
									shellLabel
								] }),
								shell.message ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: "cp-muted",
									children: shell.message
								}) : null,
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [
									shell.desktopHost && state.display.surface === "inline" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: "cp-btn",
										onClick: () => {
											store.post("/api/companion-pet/set-config", { surface: "desktop" }).then(() => store.poll());
										},
										children: t["settings.shell.enable"]
									}) : null,
									" ",
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: "cp-btn",
										onClick: () => {
											store.post("/api/companion-pet/shell/restart", {}).then(() => store.poll());
										},
										children: t["settings.shell.restart"]
									})
								] }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: "cp-muted",
									children: t["settings.shell.note"]
								})
							]
						}) : null
					] }) : null
				]
			});
		}
		// src/client/index.ts
		const inject = [
			"slots",
			"locale",
			"connection",
			"configForms",
			"remote",
			"sessions",
			"uiWorkspace",
			"uiSession"
		];
		function apply(ctx) {
			const NS = "companion-pet";
			ctx.effect(() => ctx.locale.register(NS, {
				zh,
				en
			}), "companion-pet: locale");
			ctx.effect(() => {
				const container = document.createElement("div");
				container.dataset.dshPetRoot = "";
				container.dataset.dshPlugin = "companion-pet";
				document.body.appendChild(container);
				petStore.start();
				const root = (0, react_dom_client.createRoot)(container);
				root.render((0, react.createElement)(PetDockEntry, {
					store: petStore,
					approvalSource: ctx.uiSession?.pendingInteractions
				}));
				return () => {
					petStore.stop();
					root.unmount();
					container.remove();
				};
			}, "companion-pet: dock");
			ctx.effect(() => startApprovalBridge({
				source: ctx.uiSession?.pendingInteractions,
				shellState: petStore
			}), "companion-pet: approval bridge");
			ctx.effect(() => ctx.slots.inject("settings.section", () => ctx.slots.register({
				name: "settings.section",
				id: "companion-pet",
				order: 130,
				label: () => ctx.locale.bind(NS)("settings.title"),
				locale: NS
			}, PetSettingsCard)), "companion-pet: settings section");
		}
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});

//# sourceMappingURL=client.js.map