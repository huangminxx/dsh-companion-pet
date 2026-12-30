export const STYLES = `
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
//# sourceMappingURL=styles.js.map