import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PET_ANIMATIONS } from './types.js';
export const CODEX_PETS_ASSET_SUBDIR = 'codex-pets';
export const CODEX_PETS_URL_PREFIX = '/companion-pet-assets/codex-pets';
/** Directory of the shipped assets, relative to this module's location. */
export function defaultCodexPetsDir() {
    return fileURLToPath(new URL('../assets/codex-pets/', import.meta.url));
}
function sha256File(file) {
    return createHash('sha256').update(readFileSync(file)).digest('hex');
}
/** Truncate/pad a duration list to exactly `count` entries, cycling valid values. */
function normalizeDurations(durations, count) {
    const usable = (durations ?? []).filter((n) => typeof n === 'number' && Number.isFinite(n) && n > 0);
    if (usable.length === 0)
        return [];
    const out = [];
    for (let i = 0; i < count; i += 1)
        out.push(usable[i % usable.length]);
    return out;
}
/** Build the nine built-in Codex pet definitions from assets/codex-pets. */
export function loadCodexPets(assetsDir = defaultCodexPetsDir()) {
    const diagnostics = [];
    const jsonPath = path.join(assetsDir, 'codex-pets.json');
    let data;
    try {
        data = JSON.parse(readFileSync(jsonPath, 'utf8'));
    }
    catch (err) {
        return {
            definitions: [],
            diagnostics: [{
                    level: 'error',
                    code: 'codex-pets-unreadable',
                    message: `cannot read ${jsonPath}: ${String(err)}`,
                    path: jsonPath,
                }],
        };
    }
    const definitions = [];
    for (const pet of data.pets) {
        const sheetPath = path.join(assetsDir, pet.spritesheet);
        const previewPath = path.join(assetsDir, pet.preview);
        let damaged = false;
        for (const [label, file, expected, expectedBytes] of [
            ['spritesheet', sheetPath, pet.spritesheetSha256, pet.spritesheetBytes],
            ['preview', previewPath, pet.previewSha256, pet.previewBytes],
        ]) {
            try {
                if (!existsSync(file)) {
                    damaged = true;
                    diagnostics.push({ level: 'error', code: 'codex-pet-missing', message: `${pet.id} ${label} missing: ${file}`, petId: pet.id, path: file });
                    continue;
                }
                const size = statSync(file).size;
                if (size !== expectedBytes) {
                    damaged = true;
                    diagnostics.push({ level: 'error', code: 'codex-pet-damaged', message: `${pet.id} ${label} size ${size} != ${expectedBytes}`, petId: pet.id, path: file });
                }
                const actual = sha256File(file);
                if (actual !== expected) {
                    damaged = true;
                    diagnostics.push({ level: 'error', code: 'codex-pet-damaged', message: `${pet.id} ${label} sha256 mismatch`, petId: pet.id, path: file });
                }
            }
            catch (err) {
                damaged = true;
                diagnostics.push({ level: 'error', code: 'codex-pet-damaged', message: `${pet.id} ${label}: ${String(err)}`, petId: pet.id, path: file });
            }
        }
        const animations = {};
        for (const name of PET_ANIMATIONS) {
            const a = data.animations[name];
            if (!a)
                continue;
            animations[name] = { row: a.row, frameCount: a.frameCount, durationsMs: [...a.durationsMs] };
        }
        if (pet.animationDurationsMs) {
            for (const name of PET_ANIMATIONS) {
                const current = animations[name];
                if (!current)
                    continue;
                const durationsMs = normalizeDurations(pet.animationDurationsMs[name], current.frameCount);
                if (durationsMs.length > 0)
                    animations[name] = { ...current, durationsMs };
            }
        }
        definitions.push({
            id: pet.id,
            displayName: pet.displayName,
            description: pet.description,
            renderer: 'sprite2d',
            cell: { width: data.sprite.cellWidth, height: data.sprite.cellHeight },
            columns: data.sprite.columns,
            atlasRows: data.sprite.spriteRowCount,
            frames: [...data.sprite.requiredFramesByRow],
            animations,
            idleSlowDurationsMs: [...(pet.idleSlowDurationsMs ?? data.idleSlow.durationsMs)],
            ...(pet.waitingBlinkFrames && pet.waitingBlinkFrames.length > 0 ? { waitingBlinkFrames: [...pet.waitingBlinkFrames] } : {}),
            ...(pet.lookMode === 'none' || pet.lookMode === 'whole' ? {} : { look: { rows: [9, 10], activeStates: ['idle', 'running', 'waving'] } }),
            spritesheetUrl: `${CODEX_PETS_URL_PREFIX}/${pet.spritesheet.split(path.sep).join('/')}`,
            previewUrl: `${CODEX_PETS_URL_PREFIX}/${pet.preview.split(path.sep).join('/')}`,
            builtin: true,
            ...(damaged ? { damaged: true } : {}),
        });
    }
    return { definitions, diagnostics };
}
/** Standalone hash verification over the 9 full sheets and 9 preview strips. */
export function verifyCodexPets(assetsDir = defaultCodexPetsDir()) {
    return loadCodexPets(assetsDir).diagnostics;
}
//# sourceMappingURL=codex-pets.js.map