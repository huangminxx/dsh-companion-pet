import { type PetLedger } from './persist.js';
import type { PetRegistry } from './registry.js';
import type { PetActivityInput, PetDisplayConfig, PetInteractResult, PetShellStatus, PetStateView } from './types.js';
export declare const MAX_SESSION_BUBBLES = 12;
export declare const MAX_PANEL_ACTIONS = 8;
export declare const MAX_THINKING_CHARS = 4000;
/** Keep the thinking bubble visible briefly after a very fast thinking phase ends. */
export declare const THINKING_LINGER_MS = 3000;
export interface PetServiceConfig {
    enabled?: boolean;
    visible?: boolean;
    size?: number;
    right?: number;
    bottom?: number;
    bubbleScale?: number;
    petId?: string;
    surface?: PetDisplayConfig['surface'];
    opacity?: number;
}
export interface PanelAction {
    id: string;
    label: string;
    onSelect?: () => void;
}
export interface PetServiceOptions {
    registry: PetRegistry;
    ledger: PetLedger;
    config?: PetServiceConfig;
    now?: () => number;
    /** Optional lookup for the title service (ctx.get('sessionTitle')) of the Host. */
    getSessionTitle?: (session: any) => string | undefined;
}
export declare class PetService {
    readonly registry: PetRegistry;
    readonly ledger: PetLedger;
    readonly diagnostics: string[];
    enabled: boolean;
    private persist;
    private readonly now;
    private readonly machine;
    private readonly sessionActivity;
    private readonly sessionTitles;
    private displaySessionId;
    private shellStatus;
    private readonly panelActions;
    private announcement;
    private turnCounter;
    private readonly getSessionTitle;
    constructor(opts: PetServiceOptions);
    private save;
    /** Called by the desktop shell supervisor; surfaced in state.shell. */
    setShellStatus(status: PetShellStatus | undefined): void;
    private currentPet;
    pets(): import("./types.js").PetDefinitionView[];
    state(currentSessionId?: string): PetStateView;
    private getActivity;
    applyActivity(sessionId: string, input: PetActivityInput, whisper?: string): void;
    private recordTurn;
    onSessionEvent(session: any, event: any): void;
    onAssistantStream(payload: any): void;
    onSessionDisposed(session: any): void;
    interact(kind: 'pet' | 'feed'): PetInteractResult;
    setVisible(visible: boolean): {
        ok: true;
        display: PetDisplayConfig;
    };
    setConfig(patch: Partial<PetDisplayConfig>): {
        ok: true;
        display: PetDisplayConfig;
    };
    setName(name: string): {
        ok: boolean;
        name?: string;
        error?: string;
    };
    setPetId(petId: string): {
        ok: boolean;
        petId?: string;
        error?: string;
    };
    setSkin(skin?: string): {
        ok: boolean;
        skin?: string;
    };
    registerPanelAction(action: PanelAction): () => void;
    panelAction(id: string): {
        ok: boolean;
        error?: string;
    };
    announce(text: string, opts?: {
        until?: number;
    }): void;
    diagnosticsView(): {
        ok: true;
        diagnostics: unknown[];
        registry: string[];
    };
    dispose(): void;
}
//# sourceMappingURL=service.d.ts.map