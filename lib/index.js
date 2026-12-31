import z from "@deepseek-ai/schemastery";
import { chmodSync, createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, readFile, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import * as yauzl from "yauzl";
const DISPLAY_SIZE_MAX = 1024;
const DISPLAY_INSET_MAX = 1e4;
const BUBBLE_SCALE_MIN = .5;
const SHELL_OPACITY_MIN = .3;
const DISPLAY_POSITION_LIMIT = 1e5;
const DEFAULT_DISPLAY = {
	visible: true,
	size: 160,
	right: 24,
	bottom: 120,
	bubbleScale: 1,
	surface: "inline",
	position: null,
	opacity: 1,
	hideOnFullscreen: false
};
function defaultPersist() {
	return {
		petId: "codex",
		names: {},
		skins: {},
		affinity: {
			points: 0,
			lastPetAt: 0,
			lastFeedAt: 0,
			pets: 0,
			feeds: 0,
			petRejects: 0,
			feedRejects: 0,
			turns: 0
		},
		treats: {
			treats: 0,
			lastTreatGrantAt: 0,
			turnsAtLastTreatGrant: 0
		},
		display: { ...DEFAULT_DISPLAY },
		gameplay: {}
	};
}
function num(v, fallback) {
	return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}
function clamp(n, lo, hi) {
	return Math.min(hi, Math.max(lo, n));
}
const SURFACES = [
	"desktop",
	"inline",
	"both"
];
function clampSurface(value, fallback) {
	if (value === "auto") return "inline";
	if (typeof value === "string" && SURFACES.includes(value)) return value;
	return fallback && fallback !== "auto" ? fallback : "inline";
}
function clampPosition(value, fallback) {
	if (value === void 0) return fallback ?? null;
	if (value === null) return null;
	if (typeof value !== "object" || Array.isArray(value)) return fallback ?? null;
	const v = value;
	const x = num(v.x, NaN);
	const y = num(v.y, NaN);
	if (!Number.isFinite(x) || !Number.isFinite(y)) return fallback ?? null;
	const lim = DISPLAY_POSITION_LIMIT;
	return {
		x: clamp(Math.round(x), -1e5, lim),
		y: clamp(Math.round(y), -1e5, lim)
	};
}
function clampDisplay(input, base = DEFAULT_DISPLAY) {
	const d = input ?? {};
	return {
		visible: typeof d.visible === "boolean" ? d.visible : base.visible,
		size: clamp(Math.round(num(d.size, base.size)), 32, DISPLAY_SIZE_MAX),
		right: clamp(Math.round(num(d.right, base.right)), 0, DISPLAY_INSET_MAX),
		bottom: clamp(Math.round(num(d.bottom, base.bottom)), 0, DISPLAY_INSET_MAX),
		bubbleScale: clamp(num(d.bubbleScale, base.bubbleScale), BUBBLE_SCALE_MIN, 2),
		surface: clampSurface(d.surface, base.surface),
		position: clampPosition(d.position, base.position),
		opacity: clamp(num(d.opacity, base.opacity ?? 1), SHELL_OPACITY_MIN, 1),
		hideOnFullscreen: typeof d.hideOnFullscreen === "boolean" ? d.hideOnFullscreen : base.hideOnFullscreen ?? false
	};
}
/** Normalize arbitrary persisted JSON back into a safe PetPersist. Never throws. */
function normalizePersist(raw) {
	const diagnostics = [];
	const value = defaultPersist();
	if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
		diagnostics.push("companion-pet.json is not an object; using defaults");
		return {
			value,
			diagnostics
		};
	}
	const r = raw;
	if (typeof r.petId === "string" && r.petId.length > 0) value.petId = r.petId;
	if (r.names && typeof r.names === "object" && !Array.isArray(r.names)) {
		for (const [k, v] of Object.entries(r.names)) if (typeof v === "string" && v.length > 0) value.names[k] = v.slice(0, 32);
	}
	if (typeof r.name === "string" && r.name.length > 0) {
		value.names[value.petId] = r.name.slice(0, 32);
		diagnostics.push("migrated flat name to names map");
	}
	if (r.skins && typeof r.skins === "object" && !Array.isArray(r.skins)) {
		for (const [k, v] of Object.entries(r.skins)) if (typeof v === "string") value.skins[k] = v;
	}
	const a = r.affinity;
	if (a && typeof a === "object" && !Array.isArray(a)) {
		const ar = a;
		value.affinity = {
			points: clamp(Math.floor(num(ar.points, 0)), 0, 999999999),
			lastPetAt: num(ar.lastPetAt, 0),
			lastFeedAt: num(ar.lastFeedAt, 0),
			pets: num(ar.pets, 0),
			feeds: num(ar.feeds, 0),
			petRejects: num(ar.petRejects, 0),
			feedRejects: num(ar.feedRejects, 0),
			turns: num(ar.turns, 0)
		};
	}
	const t = r.treats;
	if (t && typeof t === "object" && !Array.isArray(t)) {
		const tr = t;
		value.treats = {
			treats: clamp(Math.floor(num(tr.treats, 0)), 0, 20),
			lastTreatGrantAt: num(tr.lastTreatGrantAt, 0),
			turnsAtLastTreatGrant: num(tr.turnsAtLastTreatGrant, 0)
		};
	}
	if (r.display && typeof r.display === "object" && !Array.isArray(r.display)) {
		const rawDisplay = r.display;
		value.display = clampDisplay(rawDisplay);
		if (rawDisplay.surface === "auto") diagnostics.push("migrated legacy surface 'auto' to 'inline' (desktop overlay is now opt-in)");
	}
	if (r.gameplay && typeof r.gameplay === "object" && !Array.isArray(r.gameplay)) value.gameplay = r.gameplay;
	return {
		value,
		diagnostics
	};
}
function getDshHome(env = process.env) {
	return env.DSH_HOME || path.join(os.homedir(), ".dsh");
}
var PetLedger = class {
	home;
	file;
	constructor(home = getDshHome()) {
		this.home = home;
		this.file = path.join(home, "companion-pet.json");
	}
	read() {
		try {
			const text = readFileSync(this.file, "utf8");
			return normalizePersist(JSON.parse(text)).value;
		} catch {
			return defaultPersist();
		}
	}
	write(value) {
		mkdirSync(this.home, { recursive: true });
		const tmp = `${this.file}.tmp`;
		writeFileSync(tmp, JSON.stringify(value, null, 2), "utf8");
		renameSync(tmp, this.file);
	}
};
// src/types.ts
const ACTIVITY_PHASES = [
	"idle",
	"waiting",
	"thinking",
	"tool",
	"review",
	"done",
	"failed"
];
function isActivityPhase(value) {
	return typeof value === "string" && ACTIVITY_PHASES.includes(value);
}
const PET_ANIMATIONS = [
	"idle",
	"running-right",
	"running-left",
	"waving",
	"jumping",
	"failed",
	"waiting",
	"running",
	"review"
];
// src/codex-pets.ts
const CODEX_PETS_URL_PREFIX = "/companion-pet-assets/codex-pets";
/** Directory of the shipped assets, relative to this module's location. */
function defaultCodexPetsDir() {
	return fileURLToPath(new URL("../assets/codex-pets/", import.meta.url));
}
function sha256File$1(file) {
	return createHash("sha256").update(readFileSync(file)).digest("hex");
}
/** Truncate/pad a duration list to exactly `count` entries, cycling valid values. */
function normalizeDurations$1(durations, count) {
	const usable = (durations ?? []).filter((n) => typeof n === "number" && Number.isFinite(n) && n > 0);
	if (usable.length === 0) return [];
	const out = [];
	for (let i = 0; i < count; i += 1) out.push(usable[i % usable.length]);
	return out;
}
/** Build the nine built-in Codex pet definitions from assets/codex-pets. */
function loadCodexPets(assetsDir = defaultCodexPetsDir()) {
	const diagnostics = [];
	const jsonPath = path.join(assetsDir, "codex-pets.json");
	let data;
	try {
		data = JSON.parse(readFileSync(jsonPath, "utf8"));
	} catch (err) {
		return {
			definitions: [],
			diagnostics: [{
				level: "error",
				code: "codex-pets-unreadable",
				message: `cannot read ${jsonPath}: ${String(err)}`,
				path: jsonPath
			}]
		};
	}
	const definitions = [];
	for (const pet of data.pets) {
		const sheetPath = path.join(assetsDir, pet.spritesheet);
		const previewPath = path.join(assetsDir, pet.preview);
		let damaged = false;
		for (const [label, file, expected, expectedBytes] of [[
			"spritesheet",
			sheetPath,
			pet.spritesheetSha256,
			pet.spritesheetBytes
		], [
			"preview",
			previewPath,
			pet.previewSha256,
			pet.previewBytes
		]]) try {
			if (!existsSync(file)) {
				damaged = true;
				diagnostics.push({
					level: "error",
					code: "codex-pet-missing",
					message: `${pet.id} ${label} missing: ${file}`,
					petId: pet.id,
					path: file
				});
				continue;
			}
			const size = statSync(file).size;
			if (size !== expectedBytes) {
				damaged = true;
				diagnostics.push({
					level: "error",
					code: "codex-pet-damaged",
					message: `${pet.id} ${label} size ${size} != ${expectedBytes}`,
					petId: pet.id,
					path: file
				});
			}
			if (sha256File$1(file) !== expected) {
				damaged = true;
				diagnostics.push({
					level: "error",
					code: "codex-pet-damaged",
					message: `${pet.id} ${label} sha256 mismatch`,
					petId: pet.id,
					path: file
				});
			}
		} catch (err) {
			damaged = true;
			diagnostics.push({
				level: "error",
				code: "codex-pet-damaged",
				message: `${pet.id} ${label}: ${String(err)}`,
				petId: pet.id,
				path: file
			});
		}
		const animations = {};
		for (const name of PET_ANIMATIONS) {
			const a = data.animations[name];
			if (!a) continue;
			animations[name] = {
				row: a.row,
				frameCount: a.frameCount,
				durationsMs: [...a.durationsMs]
			};
		}
		if (pet.animationDurationsMs) for (const name of PET_ANIMATIONS) {
			const current = animations[name];
			if (!current) continue;
			const durationsMs = normalizeDurations$1(pet.animationDurationsMs[name], current.frameCount);
			if (durationsMs.length > 0) animations[name] = {
				...current,
				durationsMs
			};
		}
		definitions.push({
			id: pet.id,
			displayName: pet.displayName,
			description: pet.description,
			renderer: "sprite2d",
			cell: {
				width: data.sprite.cellWidth,
				height: data.sprite.cellHeight
			},
			columns: data.sprite.columns,
			atlasRows: data.sprite.spriteRowCount,
			frames: [...data.sprite.requiredFramesByRow],
			animations,
			idleSlowDurationsMs: [...pet.idleSlowDurationsMs ?? data.idleSlow.durationsMs],
			...pet.waitingBlinkFrames && pet.waitingBlinkFrames.length > 0 ? { waitingBlinkFrames: [...pet.waitingBlinkFrames] } : {},
			...pet.lookMode === "none" || pet.lookMode === "whole" ? {} : { look: {
				rows: [9, 10],
				activeStates: [
					"idle",
					"running",
					"waving"
				]
			} },
			spritesheetUrl: `${CODEX_PETS_URL_PREFIX}/${pet.spritesheet.split(path.sep).join("/")}`,
			previewUrl: `${CODEX_PETS_URL_PREFIX}/${pet.preview.split(path.sep).join("/")}`,
			builtin: true,
			...damaged ? { damaged: true } : {}
		});
	}
	return {
		definitions,
		diagnostics
	};
}
// src/manifest-v2.ts
const ALLOWED_TOP = /* @__PURE__ */ new Set([
	"$schema",
	"petManifestVersion",
	"id",
	"displayName",
	"description",
	"version",
	"author",
	"license",
	"homepage",
	"renderer",
	"sprite2d",
	"live2d",
	"frames2d",
	"sequences",
	"remarks",
	"gameplay"
]);
const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
function isRecord(v) {
	return typeof v === "object" && v !== null && !Array.isArray(v);
}
function validatePetManifestV2(input) {
	const diagnostics = [];
	const fail = (code, message) => {
		diagnostics.push({
			level: "error",
			code,
			message
		});
		return {
			ok: false,
			diagnostics
		};
	};
	if (!isRecord(input)) return fail("manifest-not-object", "manifest must be a JSON object");
	for (const key of Object.keys(input)) if (!ALLOWED_TOP.has(key)) return fail("manifest-unknown-field", `unknown field: ${key}`);
	if (input.petManifestVersion !== 2) return fail("manifest-version", "petManifestVersion must be 2");
	if (typeof input.id !== "string" || !ID_RE.test(input.id)) return fail("manifest-id", "id must be kebab-case");
	if (typeof input.displayName !== "string" || input.displayName.length === 0) return fail("manifest-displayName", "displayName is required");
	if (typeof input.license !== "string" || input.license.length === 0) return fail("manifest-license", "license is required");
	if (input.renderer !== "sprite2d" && input.renderer !== "live2d" && input.renderer !== "frames2d") return fail("manifest-renderer", `unknown renderer: ${String(input.renderer)}`);
	if (input.renderer !== "sprite2d") return fail("manifest-renderer-unsupported", `renderer ${String(input.renderer)} is not implemented in v1`);
	if (!isRecord(input.sprite2d)) return fail("manifest-sprite2d", "sprite2d block is required for renderer sprite2d");
	const s = input.sprite2d;
	if (typeof s.spritesheetPath !== "string" || s.spritesheetPath.length === 0) return fail("manifest-spritesheet", "sprite2d.spritesheetPath is required");
	if (s.columns !== void 0 && (typeof s.columns !== "number" || !Number.isInteger(s.columns) || s.columns < 1 || s.columns > 32)) return fail("manifest-columns", "sprite2d.columns must be an integer 1..32");
	if (s.frames !== void 0) {
		if (!Array.isArray(s.frames) || s.frames.length !== 9 && s.frames.length !== 11 || s.frames.some((n) => typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > (typeof s.columns === "number" ? s.columns : 8))) return fail("manifest-frames", "sprite2d.frames must be 9 or 11 integers in 1..columns");
	}
	const value = { ...input };
	if (input.sequences !== void 0) {
		if (!isRecord(input.sequences)) {
			diagnostics.push({
				level: "warn",
				code: "manifest-sequences-dropped",
				message: "sequences is not an object; dropped"
			});
			delete value.sequences;
		} else {
			const cleaned = {};
			for (const [phase, seq] of Object.entries(input.sequences)) {
				if (!ACTIVITY_PHASES.includes(phase) || !Array.isArray(seq) || seq.length < 5 || seq.some((a) => !PET_ANIMATIONS.includes(a))) {
					diagnostics.push({
						level: "warn",
						code: "manifest-sequence-dropped",
						message: `sequence for ${phase} dropped`
					});
					continue;
				}
				cleaned[phase] = seq;
			}
			value.sequences = cleaned;
		}
	}
	return {
		ok: true,
		value,
		diagnostics
	};
}
[...ALLOWED_TOP];
// src/registry.ts
const DEFAULT_FRAME_COUNTS = [
	6,
	8,
	8,
	4,
	5,
	8,
	6,
	6,
	6
];
const DEFAULT_TRACK_PATTERNS = {
	idle: {
		durations: [
			500,
			500,
			600,
			500,
			500,
			600
		],
		loop: true
	},
	"running-right": {
		durations: [
			300,
			300,
			300,
			300,
			300,
			300,
			300,
			400
		],
		loop: true
	},
	"running-left": {
		durations: [
			300,
			300,
			300,
			300,
			300,
			300,
			300,
			400
		],
		loop: true
	},
	waving: {
		durations: [
			450,
			450,
			450,
			450
		],
		loop: true
	},
	jumping: {
		durations: [
			400,
			400,
			400,
			450,
			450
		],
		loop: false,
		fallback: "idle"
	},
	failed: {
		durations: [
			550,
			550,
			550,
			600,
			650,
			700,
			550,
			550
		],
		loop: false,
		fallback: "idle"
	},
	waiting: {
		durations: [
			550,
			550,
			600,
			550,
			550,
			600
		],
		loop: true
	},
	running: {
		durations: [
			330,
			330,
			330,
			330,
			330,
			400
		],
		loop: true
	},
	review: {
		durations: [
			650,
			650,
			650,
			650,
			650,
			650
		],
		loop: true
	}
};
const ANIMATION_ROW = {
	idle: 0,
	"running-right": 1,
	"running-left": 2,
	waving: 3,
	jumping: 4,
	failed: 5,
	waiting: 6,
	running: 7,
	review: 8
};
function normalizeDurations(durations, count) {
	const usable = (durations ?? []).filter((n) => typeof n === "number" && Number.isFinite(n) && n > 0);
	if (usable.length === 0) return [];
	const out = [];
	for (let i = 0; i < count; i += 1) out.push(usable[i % usable.length]);
	return out;
}
function defaultAnimations(frames) {
	const out = {};
	for (const anim of PET_ANIMATIONS) {
		const row = ANIMATION_ROW[anim];
		const frameCount = Math.max(1, Math.min(frames[row] ?? DEFAULT_FRAME_COUNTS[row] ?? 1, 8));
		out[anim] = {
			row,
			frameCount,
			durationsMs: normalizeDurations(DEFAULT_TRACK_PATTERNS[anim].durations, frameCount)
		};
	}
	return out;
}
function asRecord(v) {
	return typeof v === "object" && v !== null && !Array.isArray(v) ? v : void 0;
}
/** Parse a v1 / v2 pet.json at `manifestPath` (strict v2, lenient v1). */
function parsePetManifest(manifestPath) {
	const diagnostics = [];
	let raw;
	try {
		raw = JSON.parse(readFileSync(manifestPath, "utf8"));
	} catch (err) {
		return { diagnostics: [{
			level: "error",
			code: "manifest-unreadable",
			message: String(err),
			path: manifestPath
		}] };
	}
	const dir = path.dirname(manifestPath);
	const rec = asRecord(raw);
	if (!rec) return { diagnostics: [{
		level: "error",
		code: "manifest-not-object",
		message: "manifest is not an object",
		path: manifestPath
	}] };
	let id;
	let displayName;
	let description = "";
	let frames;
	let animations;
	let columns = 8;
	let atlasRows = 9;
	let cell = {
		width: 192,
		height: 208
	};
	let spritesheetPath;
	if (rec.petManifestVersion === 2) {
		const result = validatePetManifestV2(rec);
		diagnostics.push(...result.diagnostics);
		if (!result.ok || !result.value) return { diagnostics };
		const v = result.value;
		id = v.id;
		displayName = v.displayName;
		description = v.description ?? "";
		const s = v.sprite2d;
		spritesheetPath = s.spritesheetPath;
		columns = s.columns ?? 8;
		atlasRows = s.spriteVersionNumber === 2 ? 11 : 9;
		cell = s.cell ?? {
			width: 192,
			height: 208
		};
		frames = s.frames ?? DEFAULT_FRAME_COUNTS;
		animations = defaultAnimations(frames);
		if (s.tracks) for (const anim of PET_ANIMATIONS) {
			const t = asRecord(s.tracks[anim]);
			if (!t) continue;
			const count = Math.max(1, Math.min(frames[ANIMATION_ROW[anim]] ?? DEFAULT_FRAME_COUNTS[ANIMATION_ROW[anim]] ?? 1, 32));
			const normalized = normalizeDurations(Array.isArray(t.durations) ? t.durations : void 0, count);
			if (normalized.length > 0) animations[anim].durationsMs = normalized;
		}
	} else {
		if (typeof rec.id !== "string" || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(rec.id)) {
			diagnostics.push({
				level: "error",
				code: "manifest-id",
				message: "invalid id",
				path: manifestPath
			});
			return { diagnostics };
		}
		if (typeof rec.displayName !== "string") {
			diagnostics.push({
				level: "error",
				code: "manifest-displayName",
				message: "missing displayName",
				path: manifestPath
			});
			return { diagnostics };
		}
		id = rec.id;
		displayName = rec.displayName;
		description = typeof rec.description === "string" ? rec.description : "";
		if (typeof rec.spritesheetPath !== "string") {
			diagnostics.push({
				level: "error",
				code: "manifest-spritesheet",
				message: "missing spritesheetPath",
				path: manifestPath
			});
			return { diagnostics };
		}
		spritesheetPath = rec.spritesheetPath;
		if (typeof rec.columns === "number") columns = rec.columns;
		if (rec.spriteVersionNumber === 2) atlasRows = 11;
		const c = asRecord(rec.cell);
		if (c && typeof c.width === "number" && typeof c.height === "number") cell = {
			width: c.width,
			height: c.height
		};
		frames = Array.isArray(rec.frames) ? rec.frames : atlasRows === 11 ? [
			...DEFAULT_FRAME_COUNTS,
			8,
			8
		] : DEFAULT_FRAME_COUNTS;
		animations = defaultAnimations(frames);
	}
	const sheet = path.resolve(dir, spritesheetPath);
	if (!existsSync(sheet)) diagnostics.push({
		level: "warn",
		code: "manifest-spritesheet-missing",
		message: `spritesheet not found: ${sheet}`,
		path: sheet
	});
	return {
		definition: {
			id,
			displayName,
			description,
			renderer: "sprite2d",
			cell,
			columns,
			atlasRows,
			frames,
			animations,
			idleSlowDurationsMs: animations.idle.durationsMs
		},
		spritesheetRelative: spritesheetPath,
		diagnostics
	};
}
var PetRegistry = class {
	definitions = [];
	diagnostics = [];
	/** petId -> absolute directory containing its pet.json (user pets only). */
	userDirs = /* @__PURE__ */ new Map();
	assetsDir;
	constructor(opts = {}) {
		this.assetsDir = opts.codexPetsDir ?? defaultCodexPetsDir();
		const loaded = loadCodexPets(this.assetsDir);
		this.diagnostics.push(...loaded.diagnostics);
		this.definitions.push(...loaded.definitions);
		if (opts.scanExternal !== false && opts.dshHome) this.scanUserPets(path.join(opts.dshHome, "pets"));
	}
	scanUserPets(petsDir) {
		let names;
		try {
			names = readdirSync(petsDir);
		} catch {
			return;
		}
		for (const name of names) {
			const file = path.join(petsDir, name, "pet.json");
			try {
				if (!statSync(file).isFile()) continue;
			} catch {
				continue;
			}
			const parsed = parsePetManifest(file);
			this.diagnostics.push(...parsed.diagnostics);
			if (!parsed.definition) continue;
			const def = parsed.definition;
			if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(def.id)) continue;
			const rel = (parsed.spritesheetRelative ?? "spritesheet.webp").split(path.sep).join("/");
			this.definitions.push({
				...def,
				spritesheetUrl: `/companion-pet-assets/${def.id}/${rel}`,
				builtin: false
			});
			this.userDirs.set(def.id, path.dirname(file));
		}
	}
	list() {
		return this.definitions;
	}
	get(id) {
		return this.definitions.find((d) => d.id === id);
	}
	get default() {
		return this.definitions.find((d) => d.builtin) ?? this.definitions[0];
	}
	userDirOf(id) {
		return this.userDirs.get(id);
	}
};
// src/http.ts
const MAX_BODY_BYTES = 65536;
var HttpError = class extends Error {
	status;
	code;
	constructor(status, code) {
		super(code);
		this.status = status;
		this.code = code;
	}
};
function writeJson(res, status, body) {
	const text = JSON.stringify(body);
	res.statusCode = status;
	res.setHeader("Content-Type", "application/json; charset=utf-8");
	res.setHeader("Cache-Control", "no-store");
	res.setHeader("Content-Length", String(Buffer.byteLength(text)));
	res.end(text);
}
async function readJsonBody(req, limit = MAX_BODY_BYTES) {
	const chunks = [];
	let total = 0;
	try {
		for await (const chunk of req) {
			const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
			total += buf.length;
			if (total > limit) throw new HttpError(413, "payload-too-large");
			chunks.push(buf);
		}
	} catch (err) {
		if (err instanceof HttpError) throw err;
		throw new HttpError(400, "bad-request");
	}
	const text = Buffer.concat(chunks).toString("utf8").trim();
	if (!text) return void 0;
	try {
		return JSON.parse(text);
	} catch {
		throw new HttpError(400, "bad-request");
	}
}
function sendError(res, err) {
	if (err instanceof HttpError) {
		writeJson(res, err.status, {
			ok: false,
			error: err.code
		});
		return;
	}
	writeJson(res, 500, {
		ok: false,
		error: "internal"
	});
}
// src/routes.ts
const API_PREFIX = "/api/companion-pet";
const ASSET_PREFIX = "/companion-pet-assets";
const ASSET_EXTENSIONS = {
	".webp": "image/webp",
	".png": "image/png",
	".gif": "image/gif",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".json": "application/json; charset=utf-8"
};
function isSafeRelative(rel) {
	if (!rel || rel.includes("\0")) return false;
	const cleaned = rel.replace(/\\/g, "/");
	if (cleaned.startsWith("/")) return false;
	for (const seg of cleaned.split("/")) if (seg === "" || seg === "." || seg === "..") return false;
	return true;
}
function resolveAsset(service, pathname) {
	const prefix = `${ASSET_PREFIX}/`;
	if (!pathname.startsWith(prefix)) return void 0;
	let relRaw;
	try {
		relRaw = decodeURIComponent(pathname.slice(prefix.length));
	} catch {
		return;
	}
	if (!isSafeRelative(relRaw)) return void 0;
	const [first, ...rest] = relRaw.split("/");
	if (!first || rest.length === 0) return void 0;
	let root;
	if (first === "codex-pets") root = service.registry.assetsDir;
	else root = service.registry.userDirOf(first);
	if (!root) return void 0;
	const extension = path.extname(rest[rest.length - 1] ?? "").toLowerCase();
	const contentType = ASSET_EXTENSIONS[extension];
	if (!contentType) return void 0;
	try {
		const base = realpathSync(root);
		const target = realpathSync(path.resolve(root, ...rest));
		if (target !== base && !target.startsWith(base + path.sep)) return void 0;
		const st = statSync(target);
		if (!st.isFile()) return void 0;
		if (extension === ".json" ? st.size > 65536 : st.size > 20971520) return void 0;
		return {
			file: target,
			contentType
		};
	} catch {
		return;
	}
}
function serveAsset(service, req, res) {
	const resolved = resolveAsset(service, new URL(req.url ?? "/", "http://localhost").pathname);
	if (!resolved) {
		writeJson(res, 404, {
			ok: false,
			error: "not-found"
		});
		return;
	}
	try {
		const st = statSync(resolved.file);
		const etag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
		res.setHeader("Content-Type", resolved.contentType);
		res.setHeader("Cache-Control", "no-cache");
		res.setHeader("ETag", etag);
		res.setHeader("X-Content-Type-Options", "nosniff");
		if (req.headers["if-none-match"] === etag) {
			res.statusCode = 304;
			res.end();
			return;
		}
		res.statusCode = 200;
		res.setHeader("Content-Length", String(st.size));
		if (req.method === "HEAD") {
			res.end();
			return;
		}
		createReadStream(resolved.file).pipe(res);
	} catch {
		writeJson(res, 404, {
			ok: false,
			error: "not-found"
		});
	}
}
function queryOf(req) {
	return new URL(req.url ?? "/", "http://localhost");
}
function registerPetRoutes(webServer, service, shell) {
	const disposers = [];
	const add = (route) => disposers.push(webServer.register(route));
	add({
		kind: "exact",
		path: `${API_PREFIX}/state`,
		handler: (req, res) => {
			const q = queryOf(req);
			writeJson(res, 200, service.state(q.searchParams.get("current") ?? void 0));
		}
	});
	add({
		kind: "exact",
		path: `${API_PREFIX}/pets`,
		handler: (_req, res) => {
			writeJson(res, 200, service.pets());
		}
	});
	add({
		kind: "exact",
		path: `${API_PREFIX}/diagnostics`,
		handler: (_req, res) => {
			writeJson(res, 200, service.diagnosticsView());
		}
	});
	add({
		kind: "exact",
		path: `${API_PREFIX}/interact`,
		handler: async (req, res) => {
			try {
				const body = await readJsonBody(req);
				const kind = body && (body.kind === "pet" || body.kind === "feed") ? body.kind : void 0;
				if (!kind) {
					writeJson(res, 400, {
						ok: false,
						error: "bad-request"
					});
					return;
				}
				writeJson(res, 200, service.interact(kind));
			} catch (err) {
				sendError(res, err);
			}
		}
	});
	add({
		kind: "exact",
		path: `${API_PREFIX}/set-visible`,
		handler: async (req, res) => {
			try {
				const body = await readJsonBody(req);
				if (!body || typeof body.visible !== "boolean") {
					writeJson(res, 400, {
						ok: false,
						error: "bad-request"
					});
					return;
				}
				writeJson(res, 200, service.setVisible(body.visible));
			} catch (err) {
				sendError(res, err);
			}
		}
	});
	add({
		kind: "exact",
		path: `${API_PREFIX}/set-config`,
		handler: async (req, res) => {
			try {
				const body = await readJsonBody(req);
				if (!body) {
					writeJson(res, 400, {
						ok: false,
						error: "bad-request"
					});
					return;
				}
				const patch = {};
				for (const key of [
					"visible",
					"size",
					"right",
					"bottom",
					"bubbleScale",
					"surface",
					"position",
					"opacity",
					"hideOnFullscreen"
				]) if (body[key] !== void 0) patch[key] = body[key];
				writeJson(res, 200, service.setConfig(patch));
			} catch (err) {
				sendError(res, err);
			}
		}
	});
	add({
		kind: "exact",
		path: `${API_PREFIX}/set-name`,
		handler: async (req, res) => {
			try {
				const body = await readJsonBody(req);
				if (!body || typeof body.name !== "string") {
					writeJson(res, 400, {
						ok: false,
						error: "bad-request"
					});
					return;
				}
				writeJson(res, 200, service.setName(body.name));
			} catch (err) {
				sendError(res, err);
			}
		}
	});
	add({
		kind: "exact",
		path: `${API_PREFIX}/set-pet`,
		handler: async (req, res) => {
			try {
				const body = await readJsonBody(req);
				if (!body || typeof body.petId !== "string") {
					writeJson(res, 400, {
						ok: false,
						error: "bad-request"
					});
					return;
				}
				writeJson(res, 200, service.setPetId(body.petId));
			} catch (err) {
				sendError(res, err);
			}
		}
	});
	add({
		kind: "exact",
		path: `${API_PREFIX}/panel-action`,
		handler: async (req, res) => {
			try {
				const body = await readJsonBody(req);
				if (!body || typeof body.id !== "string") {
					writeJson(res, 400, {
						ok: false,
						error: "bad-request"
					});
					return;
				}
				writeJson(res, 200, service.panelAction(body.id));
			} catch (err) {
				sendError(res, err);
			}
		}
	});
	add({
		kind: "exact",
		path: `${API_PREFIX}/set-skin`,
		handler: async (req, res) => {
			try {
				const body = await readJsonBody(req);
				writeJson(res, 200, service.setSkin(typeof body?.skin === "string" ? body.skin : void 0));
			} catch (err) {
				sendError(res, err);
			}
		}
	});
	add({
		kind: "exact",
		path: `${API_PREFIX}/shell/status`,
		handler: (_req, res) => {
			writeJson(res, 200, shell ? shell.status() : {
				state: "disabled",
				desktopHost: false
			});
		}
	});
	add({
		kind: "exact",
		path: `${API_PREFIX}/approvals`,
		handler: async (req, res) => {
			try {
				const body = await readJsonBody(req);
				if (!body || !Array.isArray(body.approvals)) {
					writeJson(res, 400, {
						ok: false,
						error: "bad-request"
					});
					return;
				}
				shell?.setApprovals(body.approvals);
				writeJson(res, 200, {
					ok: true,
					count: body.approvals.length
				});
			} catch (err) {
				sendError(res, err);
			}
		}
	});
	add({
		kind: "exact",
		path: `${API_PREFIX}/approvals/answers`,
		handler: async (req, res) => {
			const q = queryOf(req);
			const seconds = Math.max(0, Math.min(15, Number(q.searchParams.get("wait") ?? "0") || 0));
			const deadline = Date.now() + seconds * 1e3;
			let answers = shell?.takeAnswers() ?? [];
			while (answers.length === 0 && shell && Date.now() < deadline) {
				if (res.destroyed || res.writableEnded) return;
				await new Promise((resolve) => setTimeout(resolve, 200));
				answers = shell.takeAnswers();
			}
			if (!res.destroyed && !res.writableEnded) writeJson(res, 200, { answers });
		}
	});
	add({
		kind: "exact",
		path: `${API_PREFIX}/shell/restart`,
		handler: (_req, res) => {
			writeJson(res, 200, shell ? shell.restart() : {
				state: "disabled",
				desktopHost: false
			});
		}
	});
	add({
		kind: "prefix",
		path: ASSET_PREFIX,
		handler: (req, res) => serveAsset(service, req, res)
	});
	return () => {
		for (const d of disposers.splice(0)) try {
			d();
		} catch {}
	};
}
function encodeShellLine(message) {
	const json = JSON.stringify(message);
	if (Buffer.byteLength(json, "utf8") > 65536) throw new Error("shell message exceeds line limit");
	return `${json}\n`;
}
/**
* Incremental decoder for newline-delimited messages. Emits only complete
* lines, strips CR, ignores blank lines and drops (without throwing) any line
* that is too long; bad JSON is reported through `onError` by the caller's
* parser if it decodes there. This class intentionally does not JSON.parse.
*/
var ShellLineDecoder = class {
	onLine;
	options;
	buffer = "";
	constructor(onLine, options = {}) {
		this.onLine = onLine;
		this.options = options;
	}
	push(chunk) {
		this.buffer += typeof chunk === "string" ? chunk : chunk.toString("utf8");
		for (;;) {
			const index = this.buffer.indexOf("\n");
			if (index < 0) break;
			let line = this.buffer.slice(0, index);
			this.buffer = this.buffer.slice(index + 1);
			if (line.endsWith("\r")) line = line.slice(0, -1);
			if (line.trim().length === 0) continue;
			if (Buffer.byteLength(line, "utf8") > (this.options.maxBytes ?? 65536)) {
				this.options.onError?.("shell line exceeds limit");
				continue;
			}
			this.onLine(line);
		}
		if (Buffer.byteLength(this.buffer, "utf8") > (this.options.maxBytes ?? 65536)) {
			this.buffer = "";
			this.options.onError?.("unterminated shell line exceeds limit");
		}
	}
	/** Feed a final non-newline-terminated chunk at stream end (defensive). */
	flush() {
		const line = this.buffer;
		this.buffer = "";
		if (line.trim().length === 0) return;
		if (Buffer.byteLength(line, "utf8") > (this.options.maxBytes ?? 65536)) return;
		this.onLine(line.endsWith("\r") ? line.slice(0, -1) : line);
	}
};
/** Build a shell-safe snapshot: drop multi-session chatter the shell does not render. */
function shellStateOf(state) {
	const { sessions: _sessions, panelActions: _panelActions, ...rest } = state;
	return rest;
}
// src/zip-extract.ts
const FILE_TYPE_MASK = 61440;
const FILE_TYPE_DIRECTORY = 16384;
const FILE_TYPE_SYMLINK = 40960;
const DEFAULT_STALL_TIMEOUT_MS = 12e4;
const MAX_SYMLINK_TARGET_BYTES = 4096;
function symlinkTarget(chunks) {
	return Buffer.concat(chunks).toString("utf8");
}
/**
* Extract a trusted zip archive without using Electron's asar-aware write path
* for `.asar` entries. The archive is expected to be the pinned Electron
* runtime zip (integrity checked before extraction).
*/
async function extractZipSafely(zipPath, options) {
	await mkdir(options.dir, { recursive: true });
	const targetDir = await realpath(options.dir);
	const includeAsar = options.includeAsar ?? false;
	const stallTimeoutMs = options.stallTimeoutMs ?? DEFAULT_STALL_TIMEOUT_MS;
	await new Promise((resolve, reject) => {
		let settled = false;
		let zipfile;
		let activeStream;
		let timer;
		const finish = (error) => {
			if (settled) return;
			settled = true;
			if (timer !== void 0) clearTimeout(timer);
			if (error) {
				try {
					activeStream?.destroy();
				} catch {}
				try {
					zipfile?.close();
				} catch {}
				reject(error);
			} else resolve();
		};
		const touch = () => {
			if (settled) return;
			if (timer !== void 0) clearTimeout(timer);
			timer = setTimeout(() => {
				finish(/* @__PURE__ */ new Error(`解压 Electron 运行时超时（${Math.round(stallTimeoutMs / 1e3)} 秒无进展）`));
			}, stallTimeoutMs);
			timer.unref?.();
		};
		touch();
		yauzl.open(zipPath, { lazyEntries: true }, (error, opened) => {
			if (settled) {
				try {
					opened?.close();
				} catch {}
				return;
			}
			if (error || !opened) {
				finish(error ?? /* @__PURE__ */ new Error("无法打开 Electron 运行时压缩包"));
				return;
			}
			zipfile = opened;
			opened.on("error", (zipError) => finish(zipError));
			opened.on("end", () => finish());
			opened.on("entry", (entry) => {
				extractEntry(entry);
			});
			opened.readEntry();
		});
		const extractEntry = async (entry) => {
			try {
				const file = zipfile;
				if (!file) throw new Error("压缩包已关闭");
				touch();
				if (entry.fileName.startsWith("__MACOSX/")) {
					file.readEntry();
					return;
				}
				if (!includeAsar && entry.fileName.toLowerCase().endsWith(".asar")) {
					file.readEntry();
					return;
				}
				const invalid = yauzl.validateFileName(entry.fileName);
				if (invalid !== null) throw new Error(`压缩包条目路径非法：${entry.fileName}（${invalid}）`);
				const dest = path.resolve(targetDir, entry.fileName);
				const relative = path.relative(targetDir, dest);
				if (relative.startsWith("..") || path.isAbsolute(relative)) throw new Error(`压缩包条目越界：${entry.fileName}`);
				const rawMode = entry.externalFileAttributes >>> 16 & 65535;
				const type = rawMode & FILE_TYPE_MASK;
				const isDirectory = type === FILE_TYPE_DIRECTORY || entry.fileName.endsWith("/");
				const isSymlink = type === FILE_TYPE_SYMLINK;
				const permissions = rawMode & 511;
				if (isDirectory) {
					await mkdir(dest, {
						recursive: true,
						mode: permissions || 493
					});
					touch();
					file.readEntry();
					return;
				}
				await mkdir(path.dirname(dest), { recursive: true });
				const stream = await new Promise((resolveStream, rejectStream) => {
					file.openReadStream(entry, (streamError, readStream) => {
						if (streamError) rejectStream(streamError);
						else resolveStream(readStream);
					});
				});
				activeStream = stream;
				if (isSymlink) {
					const chunks = [];
					let length = 0;
					for await (const chunk of stream) {
						touch();
						const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
						length += buffer.length;
						if (length > MAX_SYMLINK_TARGET_BYTES) throw new Error(`压缩包符号链接目标过长：${entry.fileName}`);
						chunks.push(buffer);
					}
					activeStream = void 0;
					await symlink(symlinkTarget(chunks), dest);
				} else {
					const monitor = new Transform({ transform(chunk, _encoding, callback) {
						touch();
						callback(null, chunk);
					} });
					await pipeline(stream, monitor, createWriteStream(dest, { mode: permissions || 420 }));
					activeStream = void 0;
				}
				touch();
				file.readEntry();
			} catch (entryError) {
				finish(entryError instanceof Error ? entryError : new Error(String(entryError)));
			}
		};
	});
}
// src/shell-runtime.ts
/**
* Electron runtime downloaded on first use for the desktop floating shell.
* Only Windows x64 is auto-installed; other targets need a manually placed
* runtime at $DSH_HOME/companion-pet-shell/<platform>-<arch>/.
*/
const SHELL_ELECTRON_VERSION = "45.8.3";
const SHELL_RUNTIME_MARKER = ".companion-pet-shell-runtime.json";
const DOWNLOAD_IDLE_TIMEOUT_MS = 12e4;
const ELECTRON_TARGETS = { "win32-x64": {
	file: "electron-v45.8.3-win32-x64.zip",
	sha256: "ecd177071a451c969516cc945187ea1c9dcd5c95804c852081e8d36a994c7600"
} };
function electronMirrors(target) {
	const v = SHELL_ELECTRON_VERSION;
	return [`https://npmmirror.com/mirrors/electron/${v}/${target.file}`, `https://github.com/electron/electron/releases/download/v${v}/${target.file}`];
}
function shellExeName(platform) {
	return platform === "win32" ? "companion-pet-shell.exe" : "companion-pet-shell";
}
function walkFiles(dir, base = dir, out = []) {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (entry.name === "node_modules" || entry.name === ".DS_Store") continue;
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) walkFiles(full, base, out);
		else if (entry.isFile()) out.push(path.relative(base, full).split(path.sep).join("/"));
	}
	return out.sort();
}
/** Stable hash of the shell app source; used to refresh resources/app after plugin updates. */
function hashShellSource(shellSourceDir) {
	const hash = createHash("sha256");
	for (const rel of walkFiles(shellSourceDir)) {
		hash.update(rel);
		hash.update("\0");
		hash.update(readFileSync(path.join(shellSourceDir, rel)));
		hash.update("\0");
	}
	return hash.digest("hex");
}
async function sha256File(file) {
	const hash = createHash("sha256");
	await new Promise((resolve, reject) => {
		const stream = createReadStream(file);
		stream.on("data", (chunk) => hash.update(chunk));
		stream.on("error", reject);
		stream.on("end", () => resolve());
	});
	return hash.digest("hex");
}
async function downloadToFile(url, dest, onProgress) {
	const part = `${dest}.part`;
	const out = createWriteStream(part);
	let received = 0;
	let writeError;
	const controller = new AbortController();
	let idleTimer;
	const armIdleTimer = () => {
		if (idleTimer !== void 0) clearTimeout(idleTimer);
		idleTimer = setTimeout(() => controller.abort(), DOWNLOAD_IDLE_TIMEOUT_MS);
		idleTimer.unref?.();
	};
	out.on("error", (err) => {
		writeError = err;
	});
	try {
		armIdleTimer();
		const res = await fetch(url, {
			redirect: "follow",
			signal: controller.signal
		});
		if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
		const total = Number(res.headers.get("content-length") ?? 0);
		const body = Readable.fromWeb(res.body);
		for await (const chunk of body) {
			armIdleTimer();
			const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
			received += buf.length;
			if (writeError) throw writeError;
			if (!out.write(buf)) await new Promise((resolve) => out.once("drain", resolve));
			if (total > 0) onProgress?.(Math.min(1, received / total));
		}
		await new Promise((resolve, reject) => {
			out.end(() => resolve());
			out.once("error", reject);
		});
		if (writeError) throw writeError;
		await rename(part, dest);
	} catch (err) {
		if (idleTimer !== void 0) clearTimeout(idleTimer);
		out.destroy();
		await rm(part, { force: true }).catch(() => {});
		if (controller.signal.aborted) throw new Error(`下载 Electron 运行时超时（${Math.round(DOWNLOAD_IDLE_TIMEOUT_MS / 1e3)} 秒无数据）`);
		throw err;
	} finally {
		if (idleTimer !== void 0) clearTimeout(idleTimer);
	}
}
/**
* Remove Electron's bundled `.asar` apps safely.
*
* Under Electron, fs operations on paths ending in `.asar` are intercepted by
* its asar layer. Disable that layer for this synchronous cleanup only, so a
* stale archive cannot wedge installation. Nothing else can interleave while
* the event loop is blocked, and the previous value is always restored.
*/
function removeElectronAsarBundles(runtimeDir) {
	const target = process;
	const previous = target.noAsar;
	target.noAsar = true;
	try {
		for (const relative of ["resources/app.asar", "resources/default_app.asar"]) try {
			rmSync(path.join(runtimeDir, relative), { force: true });
		} catch {}
	} finally {
		if (previous === void 0) delete target.noAsar;
		else target.noAsar = previous;
	}
}
async function readMarker(markerPath) {
	try {
		return JSON.parse(await readFile(markerPath, "utf8"));
	} catch {
		return;
	}
}
/**
* Make sure the Electron shell runtime exists under $DSH_HOME/companion-pet-shell.
* On Windows x64 the pinned Electron zip is downloaded (npmmirror first, GitHub
* fallback), verified by SHA-256 and extracted on first use. The shell app
* source is copied into resources/app and refreshed whenever its hash changes.
*/
async function ensureShellRuntime(options) {
	const platform = options.platform ?? process.platform;
	const key = `${platform}-${options.arch ?? process.arch}`;
	const shellRoot = path.join(options.home, "companion-pet-shell");
	const runtimeDir = path.join(shellRoot, key);
	const exeName = shellExeName(platform);
	const exePath = path.join(runtimeDir, exeName);
	const appDir = path.join(runtimeDir, "resources", "app");
	const markerPath = path.join(runtimeDir, SHELL_RUNTIME_MARKER);
	const appHash = hashShellSource(options.shellSourceDir);
	const extract = options.extractImpl ?? ((zipPath, dir) => extractZipSafely(zipPath, { dir }));
	let installed = false;
	mkdirSync(shellRoot, { recursive: true });
	let marker = await readMarker(markerPath);
	let electronVersion = marker?.electronVersion;
	if (!existsSync(exePath)) {
		const target = ELECTRON_TARGETS[key];
		if (!target) throw new Error(`桌面悬浮壳自动安装仅支持 Windows x64（当前 ${key}）；可手动放置 Electron 便携版到 ${runtimeDir}`);
		options.onProgress?.({
			phase: "downloading",
			progress: 0
		});
		const zipPath = path.join(shellRoot, target.file);
		let zipReady = false;
		if (existsSync(zipPath) && await sha256File(zipPath) === target.sha256) zipReady = true;
		if (!zipReady) {
			let lastError;
			for (const url of electronMirrors(target)) try {
				await rm(zipPath, { force: true });
				await (options.downloadImpl ?? downloadToFile)(url, zipPath, (fraction) => {
					options.onProgress?.({
						phase: "downloading",
						progress: fraction
					});
				});
				if (await sha256File(zipPath) !== target.sha256) throw new Error("Electron zip SHA-256 mismatch");
				zipReady = true;
				break;
			} catch (err) {
				lastError = err;
			}
			if (!zipReady) {
				await rm(zipPath, { force: true }).catch(() => {});
				throw new Error(`下载 Electron 运行时失败（${String(lastError)}）；请检查网络后重试`);
			}
		}
		options.onProgress?.({ phase: "extracting" });
		removeElectronAsarBundles(runtimeDir);
		rmSync(runtimeDir, {
			recursive: true,
			force: true
		});
		mkdirSync(runtimeDir, { recursive: true });
		try {
			await extract(zipPath, runtimeDir);
		} catch (err) {
			removeElectronAsarBundles(runtimeDir);
			try {
				rmSync(runtimeDir, {
					recursive: true,
					force: true
				});
			} catch {}
			throw new Error(`解压 Electron 运行时失败：${err instanceof Error ? err.message : String(err)}`);
		}
		const originalExe = path.join(runtimeDir, platform === "win32" ? "electron.exe" : "electron");
		if (!existsSync(originalExe)) throw new Error("Electron 运行时解压后缺少可执行文件");
		renameSync(originalExe, exePath);
		electronVersion = SHELL_ELECTRON_VERSION;
		installed = true;
		marker = void 0;
	} else if (!electronVersion) {
		const versionFile = path.join(runtimeDir, "version");
		try {
			electronVersion = existsSync(versionFile) ? readFileSync(versionFile, "utf8").trim() : void 0;
		} catch {
			electronVersion = void 0;
		}
	}
	if (!existsSync(appDir) || marker?.appHash !== appHash || marker === void 0) {
		options.onProgress?.({ phase: "installing" });
		rmSync(appDir, {
			recursive: true,
			force: true
		});
		mkdirSync(path.dirname(appDir), { recursive: true });
		mkdirSync(appDir, { recursive: true });
		for (const rel of walkFiles(options.shellSourceDir)) {
			const dest = path.join(appDir, ...rel.split("/"));
			mkdirSync(path.dirname(dest), { recursive: true });
			writeFileSync(dest, readFileSync(path.join(options.shellSourceDir, rel)));
		}
		removeElectronAsarBundles(runtimeDir);
		installed = true;
	}
	if (platform !== "win32" && existsSync(exePath)) try {
		await import("node:fs/promises").then(({ chmod }) => chmod(exePath, 493));
	} catch {}
	await writeFile(markerPath, JSON.stringify({
		electronVersion: electronVersion ?? "",
		appHash,
		installedAt: Date.now()
	}, null, 2), "utf8");
	options.onProgress?.({ phase: "ready" });
	return {
		exe: exePath,
		runtimeDir,
		electronVersion: electronVersion ?? "",
		installed
	};
}
// src/shell-supervisor.ts
const DEFAULT_RETRY_DELAYS_MS = [
	1e3,
	3e3,
	1e4
];
const MAX_RETRY_ATTEMPTS = 3;
const MAX_PENDING_IPC_LINES = 64;
/**
* A per-shell local IPC endpoint. Windows uses a named pipe because an Electron
* GUI process does not get a usable stdin there; other platforms use a private
* Unix socket in the temp directory.
*/
function createIpcAddress(platform) {
	const id = `${process.pid}-${randomBytes(8).toString("hex")}`;
	if (platform === "win32") return `\\\\.\\pipe\\dsh-companion-pet-shell-${id}`;
	return path.join(os.tmpdir(), `dsh-companion-pet-shell-${id}.sock`);
}
function defaultShellSourceDir() {
	return fileURLToPath(new URL("../shell/", import.meta.url));
}
function sanitizeEnv(env, home) {
	const out = { ...env };
	delete out.ELECTRON_RUN_AS_NODE;
	delete out.ELECTRON_NO_ATTACH_CONSOLE;
	if (typeof out.NODE_OPTIONS === "string") {
		const kept = out.NODE_OPTIONS.split(/\s+/).filter((part) => part.length > 0 && !part.startsWith("--inspect"));
		if (kept.length > 0) out.NODE_OPTIONS = kept.join(" ");
		else delete out.NODE_OPTIONS;
	}
	out.COMPANION_PET_SHELL_HOME = home;
	delete out.COMPANION_PET_SHELL_IPC;
	return out;
}
var ShellSupervisor = class ShellSupervisor {
	service;
	home;
	shellSourceDir;
	platform;
	arch;
	env;
	now;
	desktopHost;
	logger;
	ensureRuntimeImpl;
	spawnImpl;
	pollMs;
	heartbeatMs;
	readyTimeoutMs;
	statusValue;
	child = null;
	ready = false;
	started = false;
	stopping = false;
	installing = false;
	timer = null;
	readyTimer = null;
	retryTimer = null;
	retryCount = 0;
	nextAttemptAt = 0;
	installFailed = false;
	lastPongAt = 0;
	lastPingAt = 0;
	lastSentState = "";
	stderrTail = "";
	runtime = null;
	approvals = [];
	pendingAnswers = [];
	ipcServer = null;
	ipcSocket = null;
	ipcPath = null;
	pendingIpcWrites = [];
	constructor(options) {
		this.service = options.service;
		this.home = options.home;
		this.shellSourceDir = options.shellSourceDir ?? defaultShellSourceDir();
		this.platform = options.platform ?? process.platform;
		this.arch = options.arch ?? process.arch;
		this.env = options.env ?? process.env;
		this.now = options.now ?? Date.now;
		this.logger = options.logger ?? (() => {});
		this.ensureRuntimeImpl = options.ensureRuntimeImpl ?? ensureShellRuntime;
		this.spawnImpl = options.spawnImpl ?? spawn;
		this.pollMs = options.pollMs ?? 400;
		this.heartbeatMs = options.heartbeatMs ?? 5e3;
		this.readyTimeoutMs = options.readyTimeoutMs ?? 2e4;
		this.desktopHost = options.desktopHost ?? ShellSupervisor.detectDesktopHost(this.platform, this.env);
		this.statusValue = {
			state: "disabled",
			desktopHost: this.desktopHost,
			requestedSurface: this.requestedSurface(),
			effectiveSurface: "inline"
		};
		this.service.setShellStatus(this.statusValue);
	}
	static detectDesktopHost(platform, env = process.env) {
		if (platform !== "win32" && platform !== "darwin" && platform !== "linux") return false;
		if (env.COMPANION_PET_DESKTOP === "1") return true;
		if (typeof process.versions.electron === "string") return true;
		if (env.ELECTRON_RUN_AS_NODE === "1") return true;
		if (typeof env.DSH_DESKTOP_NODE_EXECUTABLE === "string" && env.DSH_DESKTOP_NODE_EXECUTABLE.length > 0) return true;
		if (env.DSH_DESKTOP === "1") return true;
		return false;
	}
	status() {
		return { ...this.statusValue };
	}
	/** Pending approvals reported by the DSH client; forwarded to the shell for its buttons. */
	setApprovals(input) {
		const list = [];
		if (Array.isArray(input)) for (const raw of input.slice(0, 32)) {
			if (!raw || typeof raw !== "object") continue;
			const value = raw;
			const id = typeof value.id === "string" ? value.id.slice(0, 200) : "";
			if (!id) continue;
			const approval = { id };
			if (typeof value.toolName === "string" && value.toolName) approval.toolName = value.toolName.slice(0, 200);
			if (typeof value.reason === "string" && value.reason) approval.reason = value.reason.slice(0, 500);
			list.push(approval);
		}
		this.approvals = list;
		this.sendApprovals();
		return list;
	}
	/** Answers collected from the desktop shell, consumed by the client bridge. */
	takeAnswers() {
		const answers = this.pendingAnswers;
		this.pendingAnswers = [];
		return answers;
	}
	get runtimeInstalled() {
		return this.runtime !== null;
	}
	requestedSurface() {
		const value = this.service.state().display.surface;
		return value === "desktop" || value === "both" ? value : "inline";
	}
	attemptFor(surface, enabled) {
		if (!enabled) return false;
		if (surface === "inline") return false;
		if (surface === "desktop") return true;
		return this.desktopHost;
	}
	setStatus(patch) {
		const requested = this.requestedSurface();
		const surface = patch.effectiveSurface ?? this.effectiveSurface(requested, patch.state ?? this.statusValue.state);
		this.statusValue = {
			...this.statusValue,
			...patch,
			desktopHost: this.desktopHost,
			requestedSurface: requested,
			effectiveSurface: surface
		};
		this.service.setShellStatus(this.statusValue);
	}
	effectiveSurface(requested, state) {
		if (state === "running") return requested === "both" ? "both" : "desktop";
		return requested === "both" ? "both" : "inline";
	}
	start() {
		if (this.started) return;
		this.started = true;
		this.stopping = false;
		this.nextAttemptAt = 0;
		this.timer = setInterval(() => this.tick(), this.pollMs);
		this.tick();
	}
	stop() {
		this.started = false;
		this.stopping = true;
		if (this.timer !== null) {
			clearInterval(this.timer);
			this.timer = null;
		}
		this.clearChildTimers();
		const child = this.child;
		this.child = null;
		this.ready = false;
		if (child) {
			this.sendTo(child, { type: "shutdown" });
			this.endIpc();
			this.scheduleChildKill(child);
		} else this.endIpc();
		this.lastSentState = "";
		this.setStatus({
			state: "disabled",
			pid: void 0,
			progress: void 0,
			message: void 0
		});
	}
	/** Restart the desktop shell, retrying installation/spawn. */
	restart() {
		this.stopping = false;
		this.retryCount = 0;
		this.installFailed = false;
		this.nextAttemptAt = 0;
		if (this.child) {
			const child = this.child;
			this.child = null;
			this.ready = false;
			this.clearChildTimers();
			this.sendTo(child, { type: "shutdown" });
			this.endIpc();
			this.scheduleChildKill(child);
		}
		this.setStatus({
			state: "starting",
			pid: void 0,
			message: void 0,
			progress: void 0
		});
		if (this.started) this.tick();
		return this.status();
	}
	clearChildTimers() {
		if (this.readyTimer !== null) {
			clearTimeout(this.readyTimer);
			this.readyTimer = null;
		}
		if (this.retryTimer !== null) {
			clearTimeout(this.retryTimer);
			this.retryTimer = null;
		}
	}
	tick() {
		if (!this.started) return;
		let state;
		try {
			state = this.service.state();
		} catch {
			return;
		}
		const requested = state.display.surface === "desktop" || state.display.surface === "both" ? state.display.surface : "inline";
		const enabled = state.enabled;
		if (!this.attemptFor(requested, enabled)) {
			if (this.child || this.installing) {
				if (this.child) {
					const child = this.child;
					this.child = null;
					this.ready = false;
					this.clearChildTimers();
					this.sendTo(child, { type: "shutdown" });
					this.endIpc();
					this.scheduleChildKill(child);
				} else this.endIpc();
				this.installFailed = false;
				this.retryCount = 0;
				this.nextAttemptAt = 0;
			}
			if (!this.installing) this.setStatus({
				state: enabled ? "disabled" : "disabled",
				pid: void 0,
				progress: void 0,
				message: void 0,
				effectiveSurface: requested === "both" ? "both" : "inline"
			});
			return;
		}
		if (!this.child && !this.installing && !this.installFailed && this.now() >= this.nextAttemptAt) this.startShell(requested);
		if (this.child && this.ready) {
			this.pushStateIfChanged();
			const now = this.now();
			if (now - this.lastPongAt > this.heartbeatMs * 4) {
				this.logger("warn", "companion-pet shell heartbeat lost; restarting");
				this.handleChildGone(this.child, "heartbeat timeout");
				return;
			}
			if (now - this.lastPingAt >= this.heartbeatMs) {
				this.lastPingAt = now;
				this.sendTo(this.child, {
					type: "ping",
					t: now
				});
			}
		}
		this.setStatus({
			requestedSurface: requested,
			effectiveSurface: this.effectiveSurface(requested, this.ready ? "running" : this.statusValue.state)
		});
	}
	async startShell(requested) {
		this.installing = true;
		this.installFailed = false;
		this.stderrTail = "";
		this.setStatus({
			state: "starting",
			requestedSurface: requested,
			pid: void 0,
			progress: void 0,
			message: void 0
		});
		try {
			const runtime = await this.ensureRuntimeImpl({
				home: this.home,
				shellSourceDir: this.shellSourceDir,
				platform: this.platform,
				arch: this.arch,
				onProgress: (progress) => {
					if (!this.started) return;
					if (progress.phase === "downloading") {
						const pct = progress.progress === void 0 ? void 0 : Math.round(progress.progress * 100);
						this.setStatus({
							state: "installing",
							progress: progress.progress,
							message: pct === void 0 ? "正在下载桌面悬浮壳（Electron 运行时）…" : `正在下载桌面悬浮壳（Electron 运行时）… ${pct}%`
						});
					} else if (progress.phase === "extracting") this.setStatus({
						state: "installing",
						progress: void 0,
						message: "正在解压桌面悬浮壳…"
					});
					else if (progress.phase === "installing") this.setStatus({
						state: "installing",
						progress: void 0,
						message: "正在准备桌面悬浮壳…"
					});
				}
			});
			this.runtime = runtime;
			if (!this.started || !this.attemptFor(this.requestedSurface(), this.service.enabled)) {
				this.installing = false;
				if (this.started) this.setStatus({
					state: "disabled",
					pid: void 0,
					progress: void 0,
					message: void 0
				});
				return;
			}
			const ipcPath = await this.openIpc();
			if (!this.started || !this.attemptFor(this.requestedSurface(), this.service.enabled)) {
				this.installing = false;
				this.closeIpc();
				if (this.started) this.setStatus({
					state: "disabled",
					pid: void 0,
					progress: void 0,
					message: void 0
				});
				return;
			}
			const env = sanitizeEnv(this.env, this.home);
			env.COMPANION_PET_SHELL_IPC = ipcPath;
			const child = this.spawnImpl(runtime.exe, [], {
				stdio: [
					"ignore",
					"pipe",
					"pipe"
				],
				windowsHide: true,
				detached: false,
				env
			});
			this.child = child;
			this.installing = false;
			this.ready = false;
			this.lastSentState = "";
			this.setStatus({
				state: "starting",
				pid: child.pid,
				message: void 0
			});
			this.attachChild(child);
		} catch (err) {
			this.installing = false;
			this.closeIpc();
			if (!this.started) return;
			this.installFailed = true;
			const message = err instanceof Error ? err.message : String(err);
			this.setStatus({
				state: "failed",
				pid: void 0,
				progress: void 0,
				message
			});
			this.logger("error", `companion-pet shell install failed: ${message}`);
		}
	}
	attachChild(child) {
		this.ready = false;
		this.attachDecoders(child);
		this.readyTimer = setTimeout(() => {
			if (this.child === child && !this.ready) {
				this.logger("warn", `companion-pet shell not ready in ${this.readyTimeoutMs}ms`);
				this.handleChildGone(child, "ready timeout");
			}
		}, this.readyTimeoutMs);
		this.readyTimer.unref?.();
		child.on("error", (err) => {
			this.logger("warn", `companion-pet shell spawn error: ${err.message}`);
			this.handleChildGone(child, `spawn error: ${err.message}`);
		});
		child.on("exit", (code, signal) => {
			if (this.child !== child) return;
			this.handleChildGone(child, `exited (code ${String(code)}, signal ${String(signal)})`);
		});
	}
	attachDecoders(child) {
		const decoder = new ShellLineDecoder((line) => {
			let message;
			try {
				message = JSON.parse(line);
			} catch {
				this.logger("warn", "companion-pet shell sent invalid JSON");
				return;
			}
			if (!message || typeof message !== "object") return;
			this.onShellMessage(child, message);
		}, { onError: (message) => this.logger("warn", `companion-pet shell protocol: ${message}`) });
		child.stdout?.on("data", (chunk) => decoder.push(chunk));
		child.stdout?.on("end", () => decoder.flush());
		child.stderr?.on("data", (chunk) => {
			this.stderrTail = (this.stderrTail + chunk.toString()).slice(-4096);
		});
	}
	openIpc() {
		const ipcPath = createIpcAddress(this.platform);
		return new Promise((resolve, reject) => {
			const server = createServer((socket) => this.onIpcConnection(socket));
			const onListenError = (err) => {
				server.removeListener("error", onListenError);
				try {
					server.close();
				} catch {}
				reject(err);
			};
			server.once("error", onListenError);
			server.listen(ipcPath, () => {
				server.removeListener("error", onListenError);
				server.on("error", (err) => this.logger("warn", `companion-pet shell IPC server error: ${err.message}`));
				this.ipcServer = server;
				this.ipcPath = ipcPath;
				if (this.platform !== "win32") try {
					chmodSync(ipcPath, 384);
				} catch {}
				resolve(ipcPath);
			});
		});
	}
	onIpcConnection(socket) {
		if (this.ipcSocket && !this.ipcSocket.destroyed) {
			socket.destroy();
			return;
		}
		this.ipcSocket = socket;
		socket.on("error", (err) => {
			this.logger("warn", `companion-pet shell IPC error: ${err.message}`);
		});
		socket.on("close", () => {
			if (this.ipcSocket !== socket) return;
			this.ipcSocket = null;
			this.pendingIpcWrites = [];
			const child = this.child;
			if (child) this.handleChildGone(child, "shell IPC channel closed");
		});
		const queued = this.pendingIpcWrites;
		this.pendingIpcWrites = [];
		for (const line of queued) this.writeIpc(socket, line);
	}
	writeIpc(socket, line) {
		try {
			if (!socket.destroyed && socket.writable) socket.write(line);
		} catch (err) {
			this.logger("warn", `companion-pet shell IPC write failed: ${String(err)}`);
		}
	}
	endIpc() {
		const socket = this.ipcSocket;
		this.ipcSocket = null;
		this.pendingIpcWrites = [];
		if (socket && !socket.destroyed) {
			try {
				socket.end();
			} catch {}
			socket.unref?.();
		}
		this.closeIpcServer();
	}
	closeIpc() {
		const socket = this.ipcSocket;
		this.ipcSocket = null;
		this.pendingIpcWrites = [];
		if (socket && !socket.destroyed) try {
			socket.destroy();
		} catch {}
		this.closeIpcServer();
	}
	closeIpcServer() {
		const server = this.ipcServer;
		this.ipcServer = null;
		if (server) try {
			server.close();
		} catch {}
		const ipcPath = this.ipcPath;
		this.ipcPath = null;
		if (ipcPath && this.platform !== "win32") try {
			rmSync(ipcPath, { force: true });
		} catch {}
	}
	scheduleChildKill(child) {
		setTimeout(() => {
			try {
				if (child.exitCode === null) child.kill();
			} catch {}
		}, 1500).unref?.();
	}
	onShellMessage(child, message) {
		if (this.child !== child) return;
		switch (message.type) {
			case "ready": {
				if (message.protocol !== 1) {
					this.logger("warn", `companion-pet shell protocol mismatch: ${String(message.protocol)}`);
					this.handleChildGone(child, `protocol mismatch: ${String(message.protocol)}`);
					return;
				}
				if (this.readyTimer !== null) {
					clearTimeout(this.readyTimer);
					this.readyTimer = null;
				}
				this.ready = true;
				this.retryCount = 0;
				this.lastPongAt = this.now();
				this.lastPingAt = 0;
				this.setStatus({
					state: "running",
					pid: child.pid,
					message: void 0,
					progress: void 0
				});
				const state = shellStateOf(this.service.state());
				const hello = {
					type: "hello",
					protocol: 1,
					state,
					pets: this.shellPets()
				};
				this.lastSentState = JSON.stringify(state);
				this.sendTo(child, hello);
				this.sendApprovals();
				break;
			}
			case "pong":
				this.lastPongAt = this.now();
				break;
			case "answer-approval": {
				const id = typeof message.id === "string" ? message.id : "";
				const outcome = message.outcome === "rejected" ? "rejected" : message.outcome === "allowed-once" ? "allowed-once" : void 0;
				if (!id || !outcome) return;
				if (this.pendingAnswers.length < 32) this.pendingAnswers.push({
					id,
					outcome
				});
				this.approvals = this.approvals.filter((approval) => approval.id !== id);
				this.sendApprovals();
				break;
			}
			case "interact": {
				const kind = message.kind === "pet" || message.kind === "feed" ? message.kind : void 0;
				if (!kind) return;
				const result = this.service.interact(kind);
				const reply = {
					type: "interact-result",
					id: typeof message.id === "string" ? message.id : "",
					ok: result.ok,
					accepted: result.accepted,
					...result.message === void 0 ? {} : { message: result.message },
					points: result.points,
					...result.error === void 0 ? {} : { error: result.error }
				};
				this.sendTo(child, reply);
				break;
			}
			case "drag-end":
				if (Number.isFinite(message.x) && Number.isFinite(message.y)) {
					this.service.setConfig({ position: {
						x: Math.round(message.x),
						y: Math.round(message.y)
					} });
					this.pushStateIfChanged(true);
				}
				break;
			case "set-visible":
				if (typeof message.visible === "boolean") this.service.setVisible(message.visible);
				break;
			case "log": {
				const level = message.level === "error" ? "error" : message.level === "warn" ? "warn" : "info";
				this.logger(level, `companion-pet shell: ${String(message.message).slice(0, 500)}`);
				break;
			}
		}
	}
	shellPets() {
		return this.service.pets().map((pet) => {
			const rewrite = (url) => {
				if (!url) return url;
				try {
					const resolved = resolveAsset(this.service, new URL(url, "http://localhost").pathname);
					if (resolved) return pathToFileURL(resolved.file).href;
				} catch {}
				return url;
			};
			const spritesheetUrl = rewrite(pet.spritesheetUrl) ?? pet.spritesheetUrl;
			const previewUrl = rewrite(pet.previewUrl);
			return {
				...pet,
				spritesheetUrl,
				...previewUrl === void 0 ? {} : { previewUrl }
			};
		});
	}
	pushStateIfChanged(force = false) {
		const child = this.child;
		if (!child || !this.ready) return;
		const state = shellStateOf(this.service.state());
		const json = JSON.stringify(state);
		if (!force && json === this.lastSentState) return;
		this.lastSentState = json;
		this.sendTo(child, {
			type: "state",
			state
		});
	}
	sendApprovals() {
		if (this.child && this.ready) this.sendTo(this.child, {
			type: "approvals",
			approvals: this.approvals
		});
	}
	sendTo(_child, message) {
		try {
			const line = encodeShellLine(message);
			const socket = this.ipcSocket;
			if (!socket || socket.destroyed || !socket.writable) {
				if (this.pendingIpcWrites.length < MAX_PENDING_IPC_LINES) this.pendingIpcWrites.push(line);
				return;
			}
			this.writeIpc(socket, line);
		} catch (err) {
			this.logger("warn", `companion-pet shell write failed: ${String(err)}`);
		}
	}
	handleChildGone(child, reason) {
		if (this.child !== child) {
			try {
				child.kill();
			} catch {}
			return;
		}
		this.child = null;
		this.ready = false;
		this.clearChildTimers();
		this.closeIpc();
		try {
			child.kill();
		} catch {}
		const tail = this.stderrTail.trim().slice(-300);
		const message = tail ? `${reason}: ${tail}` : reason;
		this.logger("warn", `companion-pet shell stopped: ${message}`);
		this.retryCount += 1;
		if (this.retryCount > MAX_RETRY_ATTEMPTS) {
			this.installFailed = true;
			this.setStatus({
				state: "failed",
				pid: void 0,
				message
			});
			return;
		}
		const delay = DEFAULT_RETRY_DELAYS_MS[Math.min(this.retryCount - 1, DEFAULT_RETRY_DELAYS_MS.length - 1)] ?? 1e4;
		this.nextAttemptAt = this.now() + delay;
		this.setStatus({
			state: "starting",
			pid: void 0,
			message: `${message}（${delay}ms 后重试）`,
			attempt: this.retryCount
		});
	}
};
// src/affinity.ts
const AFFINITY_MAX = 999999999;
const AFFINITY_RANKS = [
	"幼鲸",
	"伙伴",
	"挚友",
	"深海羁绊",
	"心有灵犀",
	"传说羁绊",
	"神话羁绊",
	"永恒之契",
	"鲸生共渡"
];
const AFFINITY_THRESHOLDS = [
	0,
	10,
	30,
	60,
	100,
	200,
	400,
	800,
	1600
];
function rankOf(points) {
	let idx = 0;
	for (let i = 0; i < AFFINITY_THRESHOLDS.length; i += 1) if (points >= AFFINITY_THRESHOLDS[i]) idx = i;
	const next = AFFINITY_THRESHOLDS[idx + 1] ?? 999999999;
	return {
		rank: AFFINITY_RANKS[idx],
		rankIndex: idx,
		nextThreshold: next
	};
}
function affinityView(rec, now = Date.now()) {
	const r = rankOf(rec.points);
	return {
		points: rec.points,
		rank: r.rank,
		rankIndex: r.rankIndex,
		nextThreshold: r.nextThreshold,
		petCooldown: rec.lastPetAt > 0 && now - rec.lastPetAt < 1e4,
		feedCooldown: rec.lastFeedAt > 0 && now - rec.lastFeedAt < 3e4
	};
}
function tryPet(rec, now = Date.now()) {
	if (rec.lastPetAt > 0 && now - rec.lastPetAt < 1e4) {
		rec.petRejects += 1;
		return "cooldown";
	}
	rec.points = Math.min(AFFINITY_MAX, rec.points + 1);
	rec.pets += 1;
	rec.lastPetAt = now;
	return "accepted";
}
function tryFeed(rec, now = Date.now()) {
	if (rec.lastFeedAt > 0 && now - rec.lastFeedAt < 3e4) {
		rec.feedRejects += 1;
		return "cooldown";
	}
	rec.points = Math.min(AFFINITY_MAX, rec.points + 5);
	rec.feeds += 1;
	rec.lastFeedAt = now;
	return "accepted";
}
// src/event-projection.ts
function emptyProjectionRuntime() {
	return {
		activeTools: /* @__PURE__ */ new Set(),
		stepHadFailure: false
	};
}
/**
* DSH 0.3.0-rc.2 has no `activity/status` event; project the official session
* events into the seven ActivityPhase values instead (same mapping as the
* reference companion-pet implementation).
*/
function projectOfficialEvent(event, runtime) {
	const data = event.data ?? {};
	switch (event.type) {
		case "turn/start":
			runtime.activeTools.clear();
			runtime.stepHadFailure = false;
			return { phase: "waiting" };
		case "step/start":
			runtime.activeTools.clear();
			runtime.stepHadFailure = false;
			return { phase: "waiting" };
		case "assistant/message": return { phase: "review" };
		case "tool/call": {
			const callId = String(data.callId ?? "");
			if (callId) runtime.activeTools.add(callId);
			return { phase: "tool" };
		}
		case "tool/result": {
			const callId = String(data.message?.toolCallId ?? "");
			if (callId) runtime.activeTools.delete(callId);
			if (data.error !== void 0 || data.message?.isError === true) runtime.stepHadFailure = true;
			if (runtime.activeTools.size > 0) return { phase: "tool" };
			return runtime.stepHadFailure ? { phase: "failed" } : { phase: "thinking" };
		}
		case "turn/end": {
			runtime.activeTools.clear();
			runtime.stepHadFailure = false;
			const kind = data.reason?.kind;
			if (kind === "completed") return { phase: "done" };
			if (kind === "blocked") return { phase: "waiting" };
			if (kind === "aborted") return { phase: "idle" };
			if (kind === "error" || kind === "max-tokens" || kind === "interrupted") return { phase: "failed" };
			return { phase: "idle" };
		}
		default: return;
	}
}
/** Optional live assistant-stream projection (thinking / review). */
function projectAssistantStreamFrame(frame) {
	if (!frame || frame.type !== "chunk" || !frame.chunk) return void 0;
	const chunk = frame.chunk;
	if (chunk.type === "reasoning-delta" && typeof chunk.text === "string" && chunk.text.length > 0) return { phase: "thinking" };
	if (chunk.type === "text-delta" && typeof chunk.text === "string" && chunk.text.length > 0) return { phase: "review" };
}
/** Legacy activity/status payload: accept only the seven legal phases. */
function parseLegacyActivityStatus(data) {
	if (typeof data !== "object" || data === null) return void 0;
	const d = data;
	if (!isActivityPhase(d.phase)) return void 0;
	const out = { phase: d.phase };
	if (typeof d.line === "string") out.line = d.line;
	if (typeof d.phrase === "string") out.phrase = d.phrase;
	return out;
}
const defaultPetStateConfig = {
	celebrateMs: 2400,
	failureMs: 2400
};
function animationForPhase(phase) {
	switch (phase) {
		case "thinking": return "running";
		case "tool": return "running-right";
		case "review": return "review";
		case "waiting": return "waiting";
		case "done": return "jumping";
		case "failed": return "failed";
		case "idle": return "idle";
	}
}
var PetStateMachine = class {
	now;
	phase = "idle";
	line;
	phrase;
	sessionActive = false;
	doneAt;
	failedAt;
	config;
	constructor(config = {}, now = Date.now) {
		this.now = now;
		this.config = {
			...defaultPetStateConfig,
			...config
		};
	}
	onActivityStatus(input) {
		this.phase = input.phase;
		this.line = input.line;
		this.phrase = input.phrase;
		this.doneAt = input.phase === "done" ? this.now() : void 0;
		this.failedAt = input.phase === "failed" ? this.now() : void 0;
	}
	onSessionActive() {
		this.sessionActive = true;
	}
	onSessionDisposed() {
		this.sessionActive = false;
		this.phase = "idle";
		this.line = void 0;
		this.phrase = void 0;
		this.doneAt = void 0;
		this.failedAt = void 0;
	}
	render() {
		const nowMs = this.now();
		let animation = animationForPhase(this.phase);
		const doneSettled = this.phase === "done" && this.doneAt !== void 0 && nowMs - this.doneAt >= this.config.celebrateMs;
		const failedSettled = this.phase === "failed" && this.failedAt !== void 0 && nowMs - this.failedAt >= this.config.failureMs;
		if (doneSettled || failedSettled) animation = "idle";
		const bubble = this.phase === "idle" || doneSettled || failedSettled ? void 0 : this.phrase ?? this.line;
		return {
			animation,
			...bubble === void 0 ? {} : { bubble },
			animationStartedAt: nowMs,
			phase: this.phase,
			sessionActive: this.sessionActive
		};
	}
};
const TIME_TREAT_MS = 18e6;
/** Award stored treats from the two reference rules (every 30 turns; every 300 min). */
function grantTreats(rec, now = Date.now()) {
	let granted = 0;
	if (rec.treats >= 20) return {
		granted,
		record: rec
	};
	const byTime = rec.lastTreatGrantAt === 0 ? false : now - rec.lastTreatGrantAt >= TIME_TREAT_MS;
	const byTurns = rec.turnsAtLastTreatGrant >= 30;
	if (byTime || byTurns) {
		granted = 1;
		rec.treats = Math.min(20, rec.treats + 1);
		rec.lastTreatGrantAt = now;
		rec.turnsAtLastTreatGrant = 0;
	}
	return {
		granted,
		record: rec
	};
}
/** Count one completed turn, then apply the turn-based treat rule. */
function onTurnCompleted(rec, now = Date.now()) {
	rec.turnsAtLastTreatGrant += 1;
	return grantTreats(rec, now);
}
function spendTreat(rec) {
	if (rec.treats <= 0) return false;
	rec.treats -= 1;
	return true;
}
const MAX_BUBBLE_TEXT = 120;
function reasoningFromStream(stream) {
	if (!Array.isArray(stream)) return "";
	let out = "";
	for (const rec of stream) if (rec?.type === "reasoning-chunks" && Array.isArray(rec.texts)) out += rec.texts.join("");
	else if (rec?.type === "chunk" && rec.chunk?.type === "reasoning-delta" && typeof rec.chunk.text === "string") out += rec.chunk.text;
	return out;
}
var PetService = class {
	registry;
	ledger;
	diagnostics = [];
	enabled;
	persist;
	now;
	machine = new PetStateMachine({}, () => this.now());
	sessionActivity = /* @__PURE__ */ new Map();
	sessionTitles = /* @__PURE__ */ new Map();
	displaySessionId;
	shellStatus;
	panelActions = [];
	announcement;
	turnCounter = 0;
	getSessionTitle;
	constructor(opts) {
		this.registry = opts.registry;
		this.ledger = opts.ledger;
		this.now = opts.now ?? Date.now;
		this.getSessionTitle = opts.getSessionTitle;
		this.enabled = opts.config?.enabled !== false;
		const existed = existsSync(this.ledger.file);
		this.persist = this.ledger.read();
		if (!existed) {
			this.persist.display = clampDisplay({
				visible: opts.config?.visible ?? this.persist.display.visible,
				size: opts.config?.size ?? this.persist.display.size,
				right: opts.config?.right ?? this.persist.display.right,
				bottom: opts.config?.bottom ?? this.persist.display.bottom,
				bubbleScale: opts.config?.bubbleScale ?? this.persist.display.bubbleScale,
				surface: opts.config?.surface ?? this.persist.display.surface,
				opacity: opts.config?.opacity ?? this.persist.display.opacity
			});
			if (opts.config?.petId) this.persist.petId = opts.config.petId;
		}
	}
	save() {
		try {
			this.ledger.write(this.persist);
		} catch (err) {
			this.diagnostics.push(`persist write failed: ${String(err)}`);
		}
	}
	/** Called by the desktop shell supervisor; surfaced in state.shell. */
	setShellStatus(status) {
		this.shellStatus = status ? { ...status } : void 0;
	}
	currentPet() {
		return this.registry.get(this.persist.petId) ?? this.registry.list()[0];
	}
	pets() {
		return this.registry.list();
	}
	state(currentSessionId) {
		const now = this.now();
		const chosenId = currentSessionId && this.sessionActivity.has(currentSessionId) ? currentSessionId : this.displaySessionId && this.sessionActivity.has(this.displaySessionId) ? this.displaySessionId : void 0;
		const snap = chosenId ? this.sessionActivity.get(chosenId).machine.render() : this.machine.render();
		const chosenActivity = chosenId ? this.sessionActivity.get(chosenId) : void 0;
		const pet = this.currentPet();
		const petId = pet?.id ?? this.persist.petId;
		const sessions = [];
		for (const [id, a] of this.sessionActivity) {
			const s = a.machine.render();
			const showThinking = !!a.thinking && (s.phase === "thinking" || a.thinkingAt !== void 0 && now - a.thinkingAt < 3e3);
			if (s.animation === "idle" && s.bubble === void 0 && !showThinking) continue;
			sessions.push({
				sessionId: id,
				animation: s.animation,
				bubble: (s.bubble ?? "").slice(0, MAX_BUBBLE_TEXT),
				phase: s.phase,
				...a.whisper ? { whisper: a.whisper } : {},
				...showThinking ? { thinking: a.thinking.slice(-4e3) } : {},
				...this.sessionTitles.get(id) ? { sessionTitle: this.sessionTitles.get(id) } : {}
			});
			if (sessions.length >= 12) break;
		}
		const showChosenThinking = !!chosenActivity?.thinking && (snap.phase === "thinking" || chosenActivity.thinkingAt !== void 0 && now - chosenActivity.thinkingAt < 3e3);
		return {
			animation: snap.animation,
			phase: snap.phase,
			...chosenId ? { sessionId: chosenId } : {},
			...snap.bubble === void 0 ? {} : { bubble: snap.bubble.slice(0, MAX_BUBBLE_TEXT) },
			...showChosenThinking ? { thinking: chosenActivity.thinking.slice(-4e3) } : {},
			...chosenId && this.sessionTitles.get(chosenId) ? { sessionTitle: this.sessionTitles.get(chosenId) } : {},
			sessionActive: snap.sessionActive,
			...sessions.length > 0 ? { sessions } : {},
			...this.shellStatus ? { shell: { ...this.shellStatus } } : {},
			affinity: affinityView(this.persist.affinity, now),
			display: { ...this.persist.display },
			pet: {
				id: petId,
				displayName: pet?.displayName ?? petId,
				description: pet?.description ?? ""
			},
			name: this.persist.names[petId] ?? pet?.displayName ?? petId,
			...this.persist.skins[petId] ? { skin: this.persist.skins[petId] } : {},
			treats: {
				stocked: this.persist.treats.treats,
				max: 20
			},
			statusBubbles: "on",
			panelActions: this.panelActions.map((p) => ({
				id: p.id,
				label: p.label
			})),
			...this.announcement && (this.announcement.until === void 0 || now < this.announcement.until) ? { announcement: this.announcement } : {},
			enabled: this.enabled
		};
	}
	getActivity(sessionId) {
		let a = this.sessionActivity.get(sessionId);
		if (!a) {
			a = {
				sessionId,
				machine: new PetStateMachine({}, () => this.now()),
				runtime: emptyProjectionRuntime(),
				thinking: "",
				updatedAt: this.now()
			};
			this.sessionActivity.set(sessionId, a);
		}
		return a;
	}
	applyActivity(sessionId, input, whisper) {
		if (!this.enabled) return;
		const a = this.getActivity(sessionId);
		a.lastInput = input;
		a.updatedAt = this.now();
		a.machine.onActivityStatus(input);
		a.machine.onSessionActive();
		if (whisper !== void 0) a.whisper = whisper;
		this.sessionActivity.delete(sessionId);
		this.sessionActivity.set(sessionId, a);
		while (this.sessionActivity.size > 12) {
			const oldest = this.sessionActivity.keys().next().value;
			if (oldest === void 0) break;
			this.sessionActivity.delete(oldest);
		}
		this.displaySessionId = sessionId;
		this.machine.onActivityStatus(input);
		this.machine.onSessionActive();
		if (input.phase === "done") this.recordTurn();
	}
	recordTurn() {
		this.turnCounter += 1;
		this.persist.affinity.turns += 1;
		this.persist.affinity.points = Math.min(AFFINITY_MAX, this.persist.affinity.points + 1);
		onTurnCompleted(this.persist.treats, this.now());
		this.save();
	}
	onSessionEvent(session, event) {
		if (!this.enabled || !event || typeof event.type !== "string") return;
		const sessionId = session?.id ?? session?.sessionId;
		if (typeof sessionId !== "string" || sessionId.length === 0) return;
		if (session?.header?.origin === "subagent") return;
		if (event.type === "session/title" && typeof event.data?.title === "string" && event.data.title) this.sessionTitles.set(sessionId, event.data.title);
		else if (this.getSessionTitle) try {
			const title = this.getSessionTitle(session);
			if (typeof title === "string" && title) this.sessionTitles.set(sessionId, title);
		} catch {}
		if (event.type === "activity/status") {
			const input = parseLegacyActivityStatus(event.data);
			if (input) this.applyActivity(sessionId, input);
			return;
		}
		const a = this.getActivity(sessionId);
		if (event.type === "turn/start") {
			a.thinking = "";
			a.thinkingAt = void 0;
		}
		if ((event.type === "assistant/attempt" || event.type === "assistant/message") && event.data?.stream) {
			const streamReasoning = reasoningFromStream(event.data.stream);
			if (streamReasoning) {
				a.thinking = streamReasoning.slice(-4e3);
				a.thinkingAt = this.now();
			}
		}
		const input = projectOfficialEvent(event, a.runtime);
		if (input) this.applyActivity(sessionId, input);
	}
	onAssistantStream(payload) {
		if (!this.enabled) return;
		if (payload?.agent?.session?.header?.origin === "subagent") return;
		const sessionId = payload?.agent?.session?.id ?? payload?.agent?.sessionId ?? payload?.agent?.id;
		if (typeof sessionId !== "string") return;
		const frame = payload?.frame;
		const a = this.getActivity(sessionId);
		if (frame?.type === "start") a.thinking = "";
		if (frame?.type === "chunk" && frame.chunk?.type === "reasoning-delta" && typeof frame.chunk.text === "string") {
			a.thinking = (a.thinking + frame.chunk.text).slice(-4e3);
			a.thinkingAt = this.now();
		}
		const input = projectAssistantStreamFrame(frame);
		if (input) this.applyActivity(sessionId, input);
	}
	onSessionDisposed(session) {
		const id = typeof session === "string" ? session : session?.id ?? session?.sessionId;
		if (typeof id !== "string") return;
		this.sessionActivity.delete(id);
		this.sessionTitles.delete(id);
		if (this.displaySessionId === id) {
			const last = [...this.sessionActivity.keys()].pop();
			if (last) {
				this.displaySessionId = last;
				const a = this.sessionActivity.get(last);
				if (a.lastInput) this.machine.onActivityStatus(a.lastInput);
				this.machine.onSessionActive();
			} else {
				this.displaySessionId = void 0;
				this.machine.onSessionDisposed();
			}
		}
	}
	interact(kind) {
		const now = this.now();
		if (kind !== "pet" && kind !== "feed") return {
			ok: false,
			kind: "pet",
			accepted: false,
			points: this.persist.affinity.points,
			affinity: affinityView(this.persist.affinity, now),
			treats: {
				stocked: this.persist.treats.treats,
				max: 20
			},
			error: "bad-request"
		};
		if (kind === "feed" && this.persist.treats.treats <= 0) {
			this.persist.affinity.feedRejects += 1;
			this.save();
			return {
				ok: false,
				kind,
				accepted: false,
				points: this.persist.affinity.points,
				affinity: affinityView(this.persist.affinity, now),
				treats: {
					stocked: this.persist.treats.treats,
					max: 20
				},
				error: "no-treats"
			};
		}
		if ((kind === "pet" ? tryPet(this.persist.affinity, now) : tryFeed(this.persist.affinity, now)) === "cooldown") {
			this.save();
			return {
				ok: false,
				kind,
				accepted: false,
				points: this.persist.affinity.points,
				affinity: affinityView(this.persist.affinity, now),
				treats: {
					stocked: this.persist.treats.treats,
					max: 20
				},
				error: "cooldown",
				message: "还在冷却中～"
			};
		}
		if (kind === "feed") spendTreat(this.persist.treats);
		this.save();
		return {
			ok: true,
			kind,
			accepted: true,
			points: this.persist.affinity.points,
			affinity: affinityView(this.persist.affinity, now),
			treats: {
				stocked: this.persist.treats.treats,
				max: 20
			},
			message: kind === "pet" ? "摸摸头～" : "小鱼干真香～"
		};
	}
	setVisible(visible) {
		this.persist.display.visible = !!visible;
		this.save();
		return {
			ok: true,
			display: { ...this.persist.display }
		};
	}
	setConfig(patch) {
		this.persist.display = clampDisplay({
			...this.persist.display,
			...patch
		}, this.persist.display);
		this.save();
		return {
			ok: true,
			display: { ...this.persist.display }
		};
	}
	setName(name) {
		const cleaned = typeof name === "string" ? name.trim().slice(0, 32) : "";
		if (!cleaned) return {
			ok: false,
			error: "empty-name"
		};
		const petId = this.currentPet()?.id ?? this.persist.petId;
		this.persist.names[petId] = cleaned;
		this.save();
		return {
			ok: true,
			name: cleaned
		};
	}
	setPetId(petId) {
		if (!this.registry.get(petId)) return {
			ok: false,
			error: "unknown-pet"
		};
		this.persist.petId = petId;
		this.save();
		return {
			ok: true,
			petId
		};
	}
	setSkin(skin) {
		const petId = this.currentPet()?.id ?? this.persist.petId;
		if (skin) this.persist.skins[petId] = skin;
		else delete this.persist.skins[petId];
		this.save();
		return {
			ok: true,
			skin
		};
	}
	registerPanelAction(action) {
		if (this.panelActions.length >= 8) return () => {};
		this.panelActions.push(action);
		return () => {
			const i = this.panelActions.indexOf(action);
			if (i >= 0) this.panelActions.splice(i, 1);
		};
	}
	panelAction(id) {
		const a = this.panelActions.find((p) => p.id === id);
		if (!a) return {
			ok: false,
			error: "unknown-action"
		};
		try {
			a.onSelect?.();
		} catch {}
		return { ok: true };
	}
	announce(text, opts = {}) {
		this.announcement = {
			text,
			...opts.until === void 0 ? {} : { until: opts.until }
		};
	}
	diagnosticsView() {
		return {
			ok: true,
			diagnostics: this.registry.diagnostics,
			registry: this.registry.list().map((d) => d.id)
		};
	}
	dispose() {
		this.sessionActivity.clear();
	}
};
// src/index.ts
const name = "companion-pet";
const inject = ["webServer"];
const Config = z.object({
	enabled: z.boolean().default(true),
	visible: z.boolean().default(true),
	size: z.number().min(32).max(1024).step(1).default(160),
	right: z.number().min(0).max(1e4).step(1).default(24),
	bottom: z.number().min(0).max(1e4).step(1).default(120),
	bubbleScale: z.number().min(.5).max(2).default(1),
	petId: z.string().default("codex"),
	surface: z.string().default("inline"),
	opacity: z.number().min(.3).max(1).default(1)
});
function apply(ctx, config = {}) {
	const home = getDshHome();
	const registry = new PetRegistry({ dshHome: home });
	const ledger = new PetLedger(home);
	let getSessionTitle;
	try {
		const sessionTitle = typeof ctx.get === "function" ? ctx.get("sessionTitle") : void 0;
		if (sessionTitle && typeof sessionTitle.get === "function") getSessionTitle = (session) => sessionTitle.get(session)?.title;
	} catch {}
	const service = new PetService({
		registry,
		ledger,
		config,
		getSessionTitle
	});
	const shell = new ShellSupervisor({
		service,
		home,
		logger: (level, message) => {
			try {
				const logger = ctx.logger;
				if (logger && typeof logger[level] === "function") logger[level](message);
			} catch {}
		}
	});
	const effect = typeof ctx.effect === "function" ? ctx.effect.bind(ctx) : (callback) => callback();
	effect(() => registerPetRoutes(ctx.webServer, service, shell), "companion-pet: routes");
	effect(() => {
		shell.start();
		return () => shell.stop();
	}, "companion-pet: desktop shell");
	const on = ctx.on?.bind(ctx);
	if (on) {
		on("session/event", (session, event) => service.onSessionEvent(session, event));
		on("session/disposed", (session) => service.onSessionDisposed(session));
		on("agent/assistant-stream", (payload) => service.onAssistantStream(payload));
	}
	effect(() => () => service.dispose(), "companion-pet: host lifecycle");
	try {
		ctx.companionPet = service;
	} catch {}
}
export { ACTIVITY_PHASES, Config, PET_ANIMATIONS, PetLedger, PetRegistry, PetService, apply, getDshHome, inject, isActivityPhase, name };

//# sourceMappingURL=index.js.map