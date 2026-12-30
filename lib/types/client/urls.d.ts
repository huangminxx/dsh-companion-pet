/**
 * This deployment serves the DSH Web GUI behind a path prefix
 * (`https://host/app/fn-deepseek-harness`), so an absolute path like
 * `/companion-pet-assets/...` would resolve to the origin root and 404.
 * Resolve all plugin URLs against document.baseURI instead.
 */
export declare function withBase(path: string): string;
export declare const apiUrl: (path: string) => string;
export declare const assetUrl: (path: string) => string;
//# sourceMappingURL=urls.d.ts.map