import { useEffect, useState } from "react";
import {
    correctEditSubtitles,
    createDefaultFilter,
    EDIT_FILTER_PRESETS,
    EDIT_TRANSITIONS,
    getEditProject,
    getEditRenderProgress,
    importVideoUrlToCanvas,
    saveEditProject,
    submitEditRender,
    uploadDirectorFile,
    type EditClip,
    type EditSubtitle,
    type EditTimeline,
} from "./director-edit-api";

export function DirectorEditPanel({ canvasId, isOpen }: { canvasId: string; isOpen: boolean }) {
    const [episodeId, setEpisodeId] = useState<number>(0);
    const [projectId, setProjectId] = useState<number | null>(null);
    const [projectName, setProjectName] = useState("桌面端云剪辑工程");
    const [timeline, setTimeline] = useState<EditTimeline>({
        clips: [],
        subtitles: [],
        audio: { bgmUrl: "", bgmVolume: 0.8, voiceVolume: 1 },
        stickers: [],
        aspectRatio: "",
    });
    const [warnings, setWarnings] = useState<string[]>([]);
    const [correctedSubs, setCorrectedSubs] = useState<EditSubtitle[] | null>(null);
    const [renderStatus, setRenderStatus] = useState<{
        rendering: boolean;
        progress: number;
        message: string;
        outputUrl?: string;
    }>({ rendering: false, progress: 0, message: "" });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    useEffect(() => {
        if (!isOpen || !renderStatus.rendering || projectId === null) return;
        const timer = window.setInterval(() => {
            void getEditRenderProgress(projectId)
                .then(async (prog) => {
                    const done = prog.stage === "done" || prog.progress >= 100;
                    const failed = prog.stage === "failed" || prog.stage === "error";
                    if (done) {
                        const proj = await getEditProject(episodeId);
                        setRenderStatus({
                            rendering: false,
                            progress: 100,
                            message: prog.message || "渲染完成",
                            outputUrl: proj.outputUrl,
                        });
                    } else if (failed) {
                        setRenderStatus({
                            rendering: false,
                            progress: prog.progress,
                            message: prog.message || "渲染失败",
                        });
                        setError(prog.message || "云端渲染失败");
                    } else {
                        setRenderStatus((prev) => ({
                            ...prev,
                            progress: prog.progress,
                            message: prog.message || "渲染中…",
                        }));
                    }
                })
                .catch((err) => {
                    setRenderStatus((prev) => ({ ...prev, rendering: false }));
                    setError(err instanceof Error ? err.message : "查询渲染进度失败");
                });
        }, 3500);
        return () => window.clearInterval(timer);
    }, [isOpen, renderStatus.rendering, projectId, episodeId]);

    const runAction = async (fn: () => Promise<void>) => {
        setBusy(true);
        setError("");
        setNotice("");
        try {
            await fn();
        } catch (err) {
            setError(err instanceof Error ? err.message : "操作失败");
        } finally {
            setBusy(false);
        }
    };

    const updateClip = (idx: number, patch: Partial<EditClip>) => {
        setTimeline((prev) => ({
            ...prev,
            clips: prev.clips.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
        }));
    };

    return (
        <div className="flex flex-col gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
                <button
                    type="button"
                    disabled={busy}
                    className="rounded border border-border px-2 py-1 hover:bg-muted disabled:opacity-50"
                    onClick={() =>
                        void runAction(async () => {
                            const proj = await getEditProject(episodeId);
                            setProjectId(proj.id || null);
                            if (proj.episodeId) setEpisodeId(proj.episodeId);
                            if (proj.name) setProjectName(proj.name);
                            if (proj.timeline) {
                                try {
                                    const parsed = JSON.parse(proj.timeline) as EditTimeline;
                                    if (parsed && Array.isArray(parsed.clips)) {
                                        setTimeline(parsed);
                                    }
                                } catch {
                                    // ignore invalid draft json
                                }
                            }
                            if (proj.outputUrl) {
                                setRenderStatus({
                                    rendering: false,
                                    progress: 100,
                                    message: "已有成片",
                                    outputUrl: proj.outputUrl,
                                });
                            }
                            setWarnings([]);
                            setNotice("已加载云端剪辑工程");
                        })
                    }
                >
                    加载云端工程
                </button>
                <label className="cursor-pointer rounded border border-border px-2 py-1 hover:bg-muted">
                    上传视频片段
                    <input
                        type="file"
                        accept="video/*"
                        className="hidden"
                        onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            void runAction(async () => {
                                const res = await uploadDirectorFile(file);
                                setTimeline((prev) => ({
                                    ...prev,
                                    clips: [
                                        ...prev.clips,
                                        {
                                            storyboardId: 0,
                                            srcUrl: res.url,
                                            start: 0,
                                            end: 5,
                                            speed: 1,
                                            volume: 1,
                                            muted: false,
                                            transition: { type: "", duration: 0.5 },
                                            rotate: 0,
                                            flip: "",
                                            crop: null,
                                            filter: createDefaultFilter(),
                                        },
                                    ],
                                }));
                                setNotice(`已上传并添加片段：${file.name}`);
                            });
                        }}
                    />
                </label>
            </div>

            {warnings.length > 0 && (
                <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-amber-600">
                    {warnings.map((w, i) => (
                        <div key={i}>• {w}</div>
                    ))}
                </div>
            )}
            {error && (
                <div className="rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-destructive">
                    {error}
                </div>
            )}
            {notice && (
                <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-emerald-600">
                    {notice}
                </div>
            )}

            <div className="max-h-48 space-y-2 overflow-y-auto rounded-md border border-border p-2">
                {timeline.clips.length === 0 ? (
                    <div className="py-4 text-center text-muted-foreground">暂无视频片段，请先上传视频片段或加载云端工程</div>
                ) : (
                    timeline.clips.map((clip, idx) => (
                        <div key={idx} className="space-y-1.5 rounded border border-border/60 bg-background p-2">
                            <div className="flex items-center justify-between">
                                <span className="font-medium">片段 #{idx + 1}</span>
                                <span className="max-w-[180px] truncate text-[10px] text-muted-foreground">
                                    {clip.srcUrl}
                                </span>
                            </div>
                            <div className="grid grid-cols-3 gap-1.5">
                                <label className="flex flex-col gap-0.5">
                                    <span className="text-[10px] text-muted-foreground">转场</span>
                                    <select
                                        className="rounded border border-border bg-background px-1 py-0.5"
                                        value={clip.transition.type}
                                        onChange={(e) =>
                                            updateClip(idx, {
                                                transition: { ...clip.transition, type: e.target.value },
                                            })
                                        }
                                    >
                                        {EDIT_TRANSITIONS.map((t) => (
                                            <option key={t || "none"} value={t}>
                                                {t || "无转场"}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                                <label className="flex flex-col gap-0.5">
                                    <span className="text-[10px] text-muted-foreground">变速 (0.25-10)</span>
                                    <input
                                        type="number"
                                        step="0.25"
                                        min={0.25}
                                        max={10}
                                        className="rounded border border-border bg-background px-1 py-0.5"
                                        value={clip.speed}
                                        onChange={(e) => updateClip(idx, { speed: Number(e.target.value) || 1 })}
                                    />
                                </label>
                                <label className="flex flex-col gap-0.5">
                                    <span className="text-[10px] text-muted-foreground">滤镜预设</span>
                                    <select
                                        className="rounded border border-border bg-background px-1 py-0.5"
                                        value={clip.filter.preset}
                                        onChange={(e) =>
                                            updateClip(idx, {
                                                filter: { ...clip.filter, preset: e.target.value },
                                            })
                                        }
                                    >
                                        {EDIT_FILTER_PRESETS.map((p) => (
                                            <option key={p || "none"} value={p}>
                                                {p || "原色"}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            </div>
                            <div className="grid grid-cols-3 gap-1.5">
                                <label className="flex flex-col gap-0.5">
                                    <span className="text-[10px] text-muted-foreground">旋转</span>
                                    <select
                                        className="rounded border border-border bg-background px-1 py-0.5"
                                        value={clip.rotate}
                                        onChange={(e) => updateClip(idx, { rotate: Number(e.target.value) })}
                                    >
                                        {[0, 90, 180, 270].map((deg) => (
                                            <option key={deg} value={deg}>
                                                {deg}°
                                            </option>
                                        ))}
                                    </select>
                                </label>
                                <label className="flex flex-col gap-0.5">
                                    <span className="text-[10px] text-muted-foreground">翻转</span>
                                    <select
                                        className="rounded border border-border bg-background px-1 py-0.5"
                                        value={clip.flip}
                                        onChange={(e) => updateClip(idx, { flip: e.target.value })}
                                    >
                                        <option value="">无</option>
                                        <option value="h">水平</option>
                                        <option value="v">垂直</option>
                                        <option value="hv">双向</option>
                                    </select>
                                </label>
                                <label className="flex items-center gap-1 pt-3">
                                    <input
                                        type="checkbox"
                                        checked={clip.muted}
                                        onChange={(e) => updateClip(idx, { muted: e.target.checked })}
                                    />
                                    <span>静音</span>
                                </label>
                            </div>
                        </div>
                    ))
                )}
            </div>

            {timeline.subtitles.length > 0 && (
                <div className="flex flex-col gap-1.5 rounded-md border border-border bg-muted/20 p-2">
                    <div className="flex items-center justify-between">
                        <span className="font-medium">字幕 ({timeline.subtitles.length} 条)</span>
                        <button
                            type="button"
                            disabled={busy}
                            className="rounded border border-border px-2 py-0.5 hover:bg-muted"
                            onClick={() =>
                                void runAction(async () => {
                                    const res = await correctEditSubtitles({
                                        episodeId,
                                        subtitles: timeline.subtitles,
                                    });
                                    setCorrectedSubs(res.subtitles ?? []);
                                })
                            }
                        >
                            AI 字幕纠错
                        </button>
                    </div>
                    {correctedSubs && (
                        <div className="space-y-1 rounded border border-border bg-background p-1.5">
                            <div className="text-[10px] text-muted-foreground">纠错对比预览：</div>
                            {correctedSubs.slice(0, 3).map((sub, i) => (
                                <div key={i} className="truncate">
                                    {timeline.subtitles[i]?.text} → <strong>{sub.text}</strong>
                                </div>
                            ))}
                            <button
                                type="button"
                                className="rounded bg-primary px-2 py-0.5 text-primary-foreground"
                                onClick={() => {
                                    setTimeline((prev) => ({ ...prev, subtitles: correctedSubs }));
                                    setCorrectedSubs(null);
                                    setNotice("已应用 AI 纠错字幕");
                                }}
                            >
                                一键应用纠错结果
                            </button>
                        </div>
                    )}
                </div>
            )}

            <button
                type="button"
                disabled={busy || renderStatus.rendering || timeline.clips.length === 0}
                className="rounded-md bg-primary px-3 py-1.5 font-medium text-primary-foreground disabled:opacity-50"
                onClick={() =>
                    void runAction(async () => {
                        const saved = await saveEditProject({
                            episodeId,
                            name: projectName,
                            timeline,
                        });
                        if (saved.episodeId) setEpisodeId(saved.episodeId);
                        const renderRes = await submitEditRender(saved.episodeId || episodeId);
                        setProjectId(renderRes.projectId);
                        setRenderStatus({
                            rendering: true,
                            progress: 10,
                            message: "已提交云端渲染…",
                        });
                    })
                }
            >
                {renderStatus.rendering
                    ? `云端渲染中 (${renderStatus.progress}%)…`
                    : "保存并提交云端渲染"}
            </button>

            {renderStatus.outputUrl && (
                <div className="flex items-center justify-between gap-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 p-2">
                    <a
                        href={renderStatus.outputUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="truncate text-emerald-700 underline"
                    >
                        成片已就绪（点击下载/预览）
                    </a>
                    <button
                        type="button"
                        disabled={busy}
                        className="shrink-0 rounded bg-primary px-2 py-1 text-primary-foreground"
                        onClick={() =>
                            void runAction(async () => {
                                await importVideoUrlToCanvas(canvasId, projectName, renderStatus.outputUrl!);
                                setNotice("已导入为当前画布视频节点");
                            })
                        }
                    >
                        导入画布视频节点
                    </button>
                </div>
            )}
        </div>
    );
}
