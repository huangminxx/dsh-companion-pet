/**
 * Electron runtime downloaded on first use for the desktop floating shell.
 * Only Windows x64 is auto-installed; other targets need a manually placed
 * runtime at $DSH_HOME/companion-pet-shell/<platform>-<arch>/.
 */
export declare const SHELL_ELECTRON_VERSION = "45.8.3";
export declare const SHELL_RUNTIME_MARKER = ".companion-pet-shell-runtime.json";
interface ElectronTarget {
    file: string;
    sha256: string;
}
export declare const ELECTRON_TARGETS: Record<string, ElectronTarget>;
export interface ShellRuntimeProgress {
    phase: 'downloading' | 'extracting' | 'installing' | 'ready';
    progress?: number;
}
export interface EnsureShellRuntimeOptions {
    home: string;
    /** Package `shell/` directory with main.js/preload.js/index.html/renderer.js. */
    shellSourceDir: string;
    platform?: NodeJS.Platform;
    arch?: string;
    onProgress?: (progress: ShellRuntimeProgress) => void;
    /** Test hooks. */
    downloadImpl?: (url: string, dest: string, onProgress?: (fraction: number) => void) => Promise<void>;
    extractImpl?: (zipPath: string, dir: string) => Promise<void>;
}
export interface ShellRuntime {
    exe: string;
    runtimeDir: string;
    electronVersion: string;
    installed: boolean;
}
/** Stable hash of the shell app source; used to refresh resources/app after plugin updates. */
export declare function hashShellSource(shellSourceDir: string): string;
export declare function sha256File(file: string): Promise<string>;
/**
 * Make sure the Electron shell runtime exists under $DSH_HOME/companion-pet-shell.
 * On Windows x64 the pinned Electron zip is downloaded (npmmirror first, GitHub
 * fallback), verified by SHA-256 and extracted on first use. The shell app
 * source is copied into resources/app and refreshed whenever its hash changes.
 */
export declare function ensureShellRuntime(options: EnsureShellRuntimeOptions): Promise<ShellRuntime>;
/** Locate the shell runtime without downloading (used by status/diagnostics and tests). */
export declare function shellRuntimePaths(home: string, platform?: NodeJS.Platform, arch?: string): {
    root: string;
    runtimeDir: string;
    exe: string;
    appDir: string;
};
export {};
//# sourceMappingURL=shell-runtime.d.ts.map