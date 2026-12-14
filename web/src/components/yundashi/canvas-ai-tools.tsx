import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
    applyAgentDraftToCanvas,
    createScriptNodeOnCanvas,
    createTextNodeOnCanvas,
    generateCanvasAgentDraft,
    optimizeCanvasPrompt,
    splitCanvasScript,
    type CanvasAgentDraft,
    type CanvasScriptShot,
} from "./canvas-ai-tools-api";

import { DirectorEditPanel } from "./director-edit-panel";
import { DirectorPipelinePanel } from "./director-pipeline-drawer";

type StudioTab = "tools" | "director" | "edit";
type ToolTab = "optimize" | "split" | "draft";

function extractCanvasIdFromPath(pathname: string): string | null {
    const match = pathname.match(/^\/(?:canvas|projects)\/([^/]+)/);
    return match?.[1] ? decodeURIComponent(match[1]) : null;
}

let activePortalOwner: symbol | null = null;

export function YundashiCanvasAiToolsPortal() {
    const [isOwner, setIsOwner] = useState(false);
    const [canvasId, setCanvasId] = useState<string | null>(() =>
        typeof window !== "undefined" ? extractCanvasIdFromPath(window.location.pathname) : null,
    );
    const [open, setOpen] = useState(false);

    useEffect(() => {
        const token = Symbol("yundashi-canvas-ai-tools");
        if (activePortalOwner === null) {
            activePortalOwner = token;
            setIsOwner(true);
        }
        return () => {
            if (activePortalOwner === token) {
                activePortalOwner = null;
            }
        };
    }, []);

    useEffect(() => {
        if (typeof window === "undefined") return;
        const sync = () => setCanvasId(extractCanvasIdFromPath(window.location.pathname));
        const origPush = window.history.pushState.bind(window.history);
        const origReplace = window.history.replaceState.bind(window.history);
        window.history.pushState = (...args) => {
            origPush(...args);
            sync();
        };
        window.history.replaceState = (...args) => {
            origReplace(...args);
            sync();
        };
        window.addEventListener("popstate", sync);
        return () => {
            window.history.pushState = origPush;
            window.history.replaceState = origReplace;
            window.removeEventListener("popstate", sync);
        };
    }, []);
    const [studioTab, setStudioTab] = useState<StudioTab>("tools");
    const [tab, setTab] = useState<ToolTab>("optimize");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    // Tab 1: Prompt Optimize
    const [draftPrompt, setDraftPrompt] = useState("");
    const [optimizedPrompt, setOptimizedPrompt] = useState("");

    // Tab 2: Script Split
    const [scriptText, setScriptText] = useState("");
    const [totalDuration, setTotalDuration] = useState("");
    const [perShotDuration, setPerShotDuration] = useState("");
    const [shots, setShots] = useState<CanvasScriptShot[]>([]);

    // Tab 3: Agent Draft
    const [agentGoal, setAgentGoal] = useState("");
    const [agentDraft, setAgentDraft] = useState<CanvasAgentDraft | null>(null);

    if (!isOwner || !canvasId || typeof document === "undefined") {
        return null;
    }

    const runAction = async (fn: () => Promise<void>) => {
        setBusy(true);
        setError("");
        setNotice("");
        try {
            await fn();
        } catch (err) {
            setError(err instanceof Error ? err.message : "操作失败，请稍后重试");
        } finally {
            setBusy(false);
        }
    };

    return createPortal(
        <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-2">
            {open && (
                <div className="w-[420px] max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-background/95 p-4 shadow-2xl backdrop-blur">
                    <div className="mb-3 flex items-center justify-between">
                        <span className="text-sm font-semibold">云工坊</span>
                        <button
                            type="button"
                            className="rounded px-2 py-0.5 text-xs text-muted-foreground hover:bg-muted"
                            onClick={() => setOpen(false)}
                        >
                            关闭
                        </button>
                    </div>

                    <div className="mb-3 flex gap-1 rounded-lg bg-muted p-1 text-xs">
                        {(
                            [
                                ["tools", "AI 快捷工具"],
                                ["director", "云导演流水线"],
                                ["edit", "云剪辑增强"],
                            ] as const
                        ).map(([key, label]) => (
                            <button
                                key={key}
                                type="button"
                                className={`flex-1 rounded-md px-2 py-1.5 font-medium transition ${
                                    studioTab === key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"
                                }`}
                                onClick={() => {
                                    setStudioTab(key);
                                    setError("");
                                    setNotice("");
                                }}
                            >
                                {label}
                            </button>
                        ))}
                    </div>

                    {studioTab === "director" && (
                        <DirectorPipelinePanel canvasId={canvasId} isOpen={open && studioTab === "director"} />
                    )}

                    {studioTab === "edit" && (
                        <DirectorEditPanel canvasId={canvasId} isOpen={open && studioTab === "edit"} />
                    )}

                    {studioTab === "tools" && (
                        <>
                    <div className="mb-3 flex gap-1 rounded-lg bg-muted p-1 text-xs">
                        {(
                            [
                                ["optimize", "提示词优化"],
                                ["split", "剧本快拆"],
                                ["draft", "Agent 草案"],
                            ] as const
                        ).map(([key, label]) => (
                            <button
                                key={key}
                                type="button"
                                className={`flex-1 rounded-md px-2 py-1.5 font-medium transition ${
                                    tab === key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"
                                }`}
                                onClick={() => {
                                    setTab(key);
                                    setError("");
                                    setNotice("");
                                }}
                            >
                                {label}
                            </button>
                        ))}
                    </div>

                    {error && (
                        <div className="mb-2 rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
                            {error}
                        </div>
                    )}
                    {notice && (
                        <div className="mb-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs text-emerald-600">
                            {notice}
                        </div>
                    )}

                    {tab === "optimize" && (
                        <div className="flex flex-col gap-2.5">
                            <textarea
                                className="min-h-[84px] w-full rounded-md border border-border bg-background p-2 text-xs"
                                placeholder="输入草稿提示词，AI 将补充光线、构图与镜头细节…"
                                value={draftPrompt}
                                onChange={(e) => setDraftPrompt(e.target.value)}
                            />
                            <button
                                type="button"
                                disabled={busy || !draftPrompt.trim()}
                                className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
                                onClick={() =>
                                    void runAction(async () => {
                                        const res = await optimizeCanvasPrompt(draftPrompt.trim());
                                        setOptimizedPrompt(res.prompt);
                                    })
                                }
                            >
                                {busy ? "优化中…" : "一键优化提示词"}
                            </button>
                            {optimizedPrompt && (
                                <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 p-2.5 text-xs">
                                    <div className="font-medium text-muted-foreground">优化结果</div>
                                    <div className="max-h-36 overflow-y-auto whitespace-pre-wrap">{optimizedPrompt}</div>
                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            className="rounded border border-border px-2.5 py-1 hover:bg-muted"
                                            onClick={() => {
                                                void navigator.clipboard?.writeText(optimizedPrompt);
                                                setNotice("已复制到剪贴板");
                                            }}
                                        >
                                            复制
                                        </button>
                                        <button
                                            type="button"
                                            disabled={busy}
                                            className="rounded bg-primary px-2.5 py-1 text-primary-foreground"
                                            onClick={() =>
                                                void runAction(async () => {
                                                    await createTextNodeOnCanvas(canvasId, "优化提示词", optimizedPrompt);
                                                    setNotice("已创建文本节点到当前画布");
                                                })
                                            }
                                        >
                                            新建文本节点
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {tab === "split" && (
                        <div className="flex flex-col gap-2.5">
                            <textarea
                                className="min-h-[84px] w-full rounded-md border border-border bg-background p-2 text-xs"
                                placeholder="输入剧本或剧情描述，自动拆分为连续分镜…"
                                value={scriptText}
                                onChange={(e) => setScriptText(e.target.value)}
                            />
                            <div className="grid grid-cols-2 gap-2">
                                <input
                                    type="number"
                                    min={0}
                                    max={3600}
                                    className="rounded-md border border-border bg-background px-2 py-1 text-xs"
                                    placeholder="总时长(秒, 可选)"
                                    value={totalDuration}
                                    onChange={(e) => setTotalDuration(e.target.value)}
                                />
                                <input
                                    type="number"
                                    min={0}
                                    max={15}
                                    className="rounded-md border border-border bg-background px-2 py-1 text-xs"
                                    placeholder="单镜时长(秒, 可选)"
                                    value={perShotDuration}
                                    onChange={(e) => setPerShotDuration(e.target.value)}
                                />
                            </div>
                            <button
                                type="button"
                                disabled={busy || !scriptText.trim()}
                                className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
                                onClick={() =>
                                    void runAction(async () => {
                                        const res = await splitCanvasScript({
                                            script: scriptText.trim(),
                                            ...(totalDuration ? { totalDuration: Number(totalDuration) } : {}),
                                            ...(perShotDuration ? { perShotDuration: Number(perShotDuration) } : {}),
                                        });
                                        setShots(res.shots ?? []);
                                    })
                                }
                            >
                                {busy ? "拆分中…" : "拆分为分镜"}
                            </button>
                            {shots.length > 0 && (
                                <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 p-2.5 text-xs">
                                    <div className="font-medium">预览：{shots.length} 个镜头</div>
                                    <div className="max-h-36 space-y-1.5 overflow-y-auto">
                                        {shots.map((s, idx) => (
                                            <div key={idx} className="rounded border border-border/60 bg-background p-1.5">
                                                <div className="font-medium">
                                                    #{idx + 1} {s.title} ({s.duration}s)
                                                </div>
                                                <div className="text-muted-foreground">{s.description}</div>
                                            </div>
                                        ))}
                                    </div>
                                    <button
                                        type="button"
                                        disabled={busy}
                                        className="rounded bg-primary px-2.5 py-1.5 text-primary-foreground"
                                        onClick={() =>
                                            void runAction(async () => {
                                                await createScriptNodeOnCanvas(canvasId, shots);
                                                setNotice("已写入分镜节点到当前画布");
                                            })
                                        }
                                    >
                                        一键写入分镜节点
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                    {tab === "draft" && (
                        <div className="flex flex-col gap-2.5">
                            <textarea
                                className="min-h-[84px] w-full rounded-md border border-border bg-background p-2 text-xs"
                                placeholder="输入创作需求，AI 将生成完整画布节点与连线草案…"
                                value={agentGoal}
                                onChange={(e) => setAgentGoal(e.target.value)}
                            />
                            <button
                                type="button"
                                disabled={busy || !agentGoal.trim()}
                                className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
                                onClick={() =>
                                    void runAction(async () => {
                                        const res = await generateCanvasAgentDraft(agentGoal.trim());
                                        setAgentDraft(res);
                                    })
                                }
                            >
                                {busy ? "生成中…" : "生成画布草案"}
                            </button>
                            {agentDraft && (
                                <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 p-2.5 text-xs">
                                    <div className="font-medium">
                                        草案：{agentDraft.nodes.length} 个节点 · {agentDraft.connections.length} 条连线
                                    </div>
                                    <div className="max-h-36 space-y-1 overflow-y-auto">
                                        {agentDraft.nodes.map((n, idx) => (
                                            <div key={idx} className="rounded border border-border/60 bg-background p-1.5">
                                                <span className="mr-1.5 rounded bg-muted px-1 py-0.5 text-[10px]">
                                                    {n.type}
                                                </span>
                                                <span className="font-medium">{n.title}</span>
                                            </div>
                                        ))}
                                    </div>
                                    <button
                                        type="button"
                                        disabled={busy}
                                        className="rounded bg-primary px-2.5 py-1.5 text-primary-foreground"
                                        onClick={() =>
                                            void runAction(async () => {
                                                await applyAgentDraftToCanvas(canvasId, agentDraft);
                                                setNotice("草案已应用到当前画布");
                                            })
                                        }
                                    >
                                        一键应用到画布
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                        </>
                    )}
                </div>
            )}

            <button
                type="button"
                className="rounded-full border border-border bg-background/95 px-3.5 py-2 text-xs font-medium shadow-lg backdrop-blur hover:bg-muted"
                onClick={() => setOpen((v) => !v)}
            >
                ✨ 云工坊
            </button>
        </div>,
        document.body,
    );
}
