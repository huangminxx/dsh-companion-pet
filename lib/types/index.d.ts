import z from '@deepseek-ai/schemastery';
export declare const name = "companion-pet";
export declare const inject: string[];
export declare const Config: z<Schemastery.ObjectS<NoInfer<{
    enabled: z<boolean, boolean, "defined">;
    visible: z<boolean, boolean, "defined">;
    size: z<number, number, "defined">;
    right: z<number, number, "defined">;
    bottom: z<number, number, "defined">;
    bubbleScale: z<number, number, "defined">;
    petId: z<string, string, "defined">;
    surface: z<string, string, "defined">;
    opacity: z<number, number, "defined">;
}>>, Schemastery.ObjectT<NoInfer<{
    enabled: z<boolean, boolean, "defined">;
    visible: z<boolean, boolean, "defined">;
    size: z<number, number, "defined">;
    right: z<number, number, "defined">;
    bottom: z<number, number, "defined">;
    bubbleScale: z<number, number, "defined">;
    petId: z<string, string, "defined">;
    surface: z<string, string, "defined">;
    opacity: z<number, number, "defined">;
}>>, "plain">;
export interface CompanionPetConfig {
    enabled?: boolean;
    visible?: boolean;
    size?: number;
    right?: number;
    bottom?: number;
    bubbleScale?: number;
    petId?: string;
    surface?: 'auto' | 'desktop' | 'inline' | 'both';
    opacity?: number;
}
export interface PetHostContext {
    webServer: any;
    on?: (event: string, listener: (...args: any[]) => void) => unknown;
    effect?: (callback: () => unknown, label?: string) => unknown;
    [key: string]: unknown;
}
export declare function apply(ctx: PetHostContext, config?: CompanionPetConfig): void;
export { PetService } from './service.js';
export { PetRegistry } from './registry.js';
export { PetLedger, getDshHome } from './persist.js';
export * from './types.js';
//# sourceMappingURL=index.d.ts.map