export interface ZipExtractOptions {
    dir: string;
    /**
     * Extract `.asar` entries too. Defaults to false.
     *
     * Electron's asar-aware `fs` intercepts paths ending in `.asar`. Under
     * ELECTRON_RUN_AS_NODE (the DSH desktop host), writing such a path through
     * extract-zip can hang forever without resolving or rejecting, so the
     * default extractor skips these archives. The shell ships as `resources/app`
     * (a directory) and does not need Electron's `default_app.asar`.
     */
    includeAsar?: boolean;
    /** Reject when no entry or file chunk arrives for this many milliseconds. */
    stallTimeoutMs?: number;
}
/**
 * Extract a trusted zip archive without using Electron's asar-aware write path
 * for `.asar` entries. The archive is expected to be the pinned Electron
 * runtime zip (integrity checked before extraction).
 */
export declare function extractZipSafely(zipPath: string, options: ZipExtractOptions): Promise<void>;
//# sourceMappingURL=zip-extract.d.ts.map