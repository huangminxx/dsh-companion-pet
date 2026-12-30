import { assetUrl } from './urls.js';
const cache = new Map();
export function loadSheetTops(def) {
    const key = `${def.spritesheetUrl}|${def.columns}x${def.atlasRows}|${def.cell.width}x${def.cell.height}`;
    const cached = cache.get(key);
    if (cached)
        return cached;
    const task = (async () => {
        try {
            if (typeof document === 'undefined' || typeof Image === 'undefined')
                return null;
            if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))
                return null;
            const width = def.columns * def.cell.width;
            const height = def.atlasRows * def.cell.height;
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (!ctx)
                return null;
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
                        for (let x = 0; x < def.cell.width; x += 1) {
                            if ((data[(py * width + x0 + x) * 4 + 3] ?? 0) > 8) {
                                found = true;
                                break;
                            }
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
        }
        catch {
            return null;
        }
    })();
    cache.set(key, task);
    return task;
}
//# sourceMappingURL=sheet-metrics.js.map