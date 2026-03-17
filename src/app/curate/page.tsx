"use client";

import { useState, useEffect, useCallback, useMemo, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { createClient } from "@supabase/supabase-js";
import {
    DragDropContext,
    Droppable,
    Draggable,
    type DropResult,
} from "@hello-pangea/dnd";
import {
    TreePine,
    Plus,
    Trash2,
    GripVertical,
    Send,
    ArrowLeft,
    Inbox,
    CalendarDays,
    Link2,
    Loader2,
    Sparkles,
    CheckCircle2,
} from "lucide-react";

// ──────────────────────────────────────────────
// Supabase client
// ──────────────────────────────────────────────
const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

// ──────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────
interface KanbanCard {
    id: string;
    content: string;
    mediaUrl: string;
}

interface LearningJourney {
    slug: string;
    title: string;
}

type Columns = Record<string, KanbanCard[]>;

interface ArcDay {
    day: number;
    title: string;
    description: string;
    insightIndices?: number[];
}

interface ArcSpine {
    name: string;
    logic: string;
    rewrittenInsights?: Record<string, string>;
    days: ArcDay[];
}

// ──────────────────────────────────────────────
// Constants
// ──────────────────────────────────────────────
const CARDS_PER_DAY = 4;

// ──────────────────────────────────────────────
// Curator Page Component
// ──────────────────────────────────────────────
function CurateContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const jobId = searchParams.get("jobId");

    // ── Board state ───────────────────────────
    const [columns, setColumns] = useState<Columns>({
        inbox: [],
        "day-1": [],
        "day-2": [],
    });
    const [dayCount, setDayCount] = useState(2);
    const [jobInsights, setJobInsights] = useState<KanbanCard[]>([]);

    // ── Journey setup state ───────────────────
    const [journeys, setJourneys] = useState<LearningJourney[]>([]);
    const [journeyMode, setJourneyMode] = useState<"select" | "create">(
        "create"
    );
    const [selectedSlug, setSelectedSlug] = useState("");
    const [newTitle, setNewTitle] = useState("");
    const [newSlug, setNewSlug] = useState(() => Math.floor(100000 + Math.random() * 900000).toString());

    // ── UI state ──────────────────────────────
    const [isLoadingData, setIsLoadingData] = useState(true);
    const [isArcPolling, setIsArcPolling] = useState(true);
    const [isBoardLoading, setIsBoardLoading] = useState(false);
    const [isPublishing, setIsPublishing] = useState(false);
    const [isPublished, setIsPublished] = useState(false);

    // ── Arc state ──────────────────────────────
    const [arcs, setArcs] = useState<ArcSpine[]>([]);
    const [selectedArc, setSelectedArc] = useState<ArcSpine | null>(null);
    const [arcStep, setArcStep] = useState<"select" | "sequence" | "board">("board");
    const [sequenceDays, setSequenceDays] = useState<ArcDay[]>([]);
    const [sequenceInbox, setSequenceInbox] = useState<number[]>([]);

    // ── Column order (stable, derived) ────────
    const columnOrder = useMemo(() => {
        const dayKeys = Object.keys(columns)
            .filter((k) => k.startsWith("day-"))
            .sort((a, b) => {
                const numA = parseInt(a.split("-")[1]);
                const numB = parseInt(b.split("-")[1]);
                return numA - numB;
            });
        return ["inbox", ...dayKeys];
    }, [columns]);

    // ── Fetch data on mount ───────────────────

    // Helper to robustly parse arcs (handles string-encoded or native array)
    function parseArcsData(raw: unknown): ArcSpine[] {
        if (!raw) return [];
        let parsed = raw;
        // If Supabase returns a double-encoded JSON string, parse it
        if (typeof parsed === "string") {
            try { parsed = JSON.parse(parsed); } catch { return []; }
        }
        if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed as ArcSpine[];
        }
        return [];
    }

    useEffect(() => {
        if (!jobId) {
            toast.error("No job ID provided.");
            router.push("/");
            return;
        }

        async function fetchData() {
            setIsLoadingData(true);

            try {
                // Fetch insights for this job
                const { data: jobData, error: jobError } = await supabase
                    .from("extraction_jobs")
                    .select("insights, arcs")
                    .eq("job_id", jobId)
                    .single();

                if (jobError) throw jobError;

                // Parse arcs if available
                const parsedArcs = parseArcsData(jobData?.arcs);
                if (parsedArcs.length > 0) {
                    setArcs(parsedArcs);
                    setArcStep("select");
                    setIsArcPolling(false);
                }

                const rawInsights = (jobData?.insights ?? []) as Array<{
                    insight?: string;
                    hook?: string;
                    content?: string;
                    [key: string]: unknown;
                }>;

                const cards: KanbanCard[] = rawInsights.map((item, idx) => ({
                    id: `card-${Date.now()}-${idx}`,
                    content: item.insight || item.hook || item.content || "",
                    mediaUrl: "",
                }));
                setJobInsights(cards);

                // Fetch existing learning journeys
                const { data: journeyData } = await supabase
                    .from("learning_journeys")
                    .select("slug, title");

                if (journeyData && journeyData.length > 0) {
                    setJourneys(journeyData);
                    setSelectedSlug(journeyData[0].slug);
                    // Only default to "select" if no arcs are in play. If arcs exist, they imply a new journey creation.
                    if (parsedArcs.length === 0) {
                        setJourneyMode("select");
                    }
                }
            } catch (err) {
                console.error("Failed to load data:", err);
                toast.error("Failed to load job data.");
            } finally {
                setIsLoadingData(false);
            }
        }

        fetchData();
    }, [jobId, router]);

    // ── Poll for arcs (they generate async after insights) ──
    useEffect(() => {
        // If arcs are already loaded or no jobId, skip
        if (arcs.length > 0 || !jobId || isLoadingData) return;

        const POLL_INTERVAL = 5000; // 5 seconds
        const MAX_POLLS = 24; // stop after 2 minutes
        let pollCount = 0;

        const interval = setInterval(async () => {
            pollCount++;
            if (pollCount > MAX_POLLS) {
                clearInterval(interval);
                setIsArcPolling(false);
                return;
            }

            try {
                const { data } = await supabase
                    .from("extraction_jobs")
                    .select("arcs")
                    .eq("job_id", jobId)
                    .single();

                const parsedArcs = parseArcsData(data?.arcs);
                if (parsedArcs.length > 0) {
                    setArcs(parsedArcs);
                    setArcStep("select");
                    setIsArcPolling(false);
                    clearInterval(interval);
                }
            } catch {
                // silently retry
            }
        }, POLL_INTERVAL);

        return () => clearInterval(interval);
    }, [arcs.length, jobId, isLoadingData]);

    // ── Distribute Board Effect ────────────────
    useEffect(() => {
        if (jobInsights.length === 0 && journeyMode === "create") return;

        let active = true;

        async function layoutBoard() {
            if (journeyMode === "create") {
                // Determine number of days from selected arc or fallback
                const arcDayCount = selectedArc ? selectedArc.days.length : 0;

                if (arcDayCount > 0) {
                    // Distribute insights using the backend's explicit mapping
                    const newCols: Columns = { inbox: [] };
                    const assignedIndices = new Set<number>();

                    // 1. Place explicitly mapped insights into their respective days
                    selectedArc!.days.forEach((arcDay, idx) => {
                        const d = idx + 1;
                        newCols[`day-${d}`] = [];

                        if (Array.isArray(arcDay.insightIndices)) {
                            arcDay.insightIndices.forEach((insightIdx) => {
                                // Prevent duplicates and strictly bound check
                                if (!assignedIndices.has(insightIdx) && insightIdx >= 0 && insightIdx < jobInsights.length) {
                                    const original = jobInsights[insightIdx];
                                    const rewrite = selectedArc!.rewrittenInsights?.[String(insightIdx)];
                                    newCols[`day-${d}`].push({
                                        ...original,
                                        content: rewrite || original.content
                                    });
                                    assignedIndices.add(insightIdx);
                                }
                            });
                        }
                    });

                    // 2. Any leftover insights go to the inbox
                    jobInsights.forEach((insight, idx) => {
                        if (!assignedIndices.has(idx)) {
                            newCols.inbox.push(insight);
                        }
                    });

                    if (active) {
                        setColumns(newCols);
                        setDayCount(arcDayCount);
                    }
                } else if (jobInsights.length > CARDS_PER_DAY) {
                    // No arc selected — fallback to 4-per-day distribution
                    const totalDays = Math.ceil(jobInsights.length / CARDS_PER_DAY);
                    const newCols: Columns = { inbox: [] };
                    for (let d = 1; d <= totalDays; d++) {
                        const start = (d - 1) * CARDS_PER_DAY;
                        const end = start + CARDS_PER_DAY;
                        newCols[`day-${d}`] = jobInsights.slice(start, end);
                    }
                    if (active) {
                        setColumns(newCols);
                        setDayCount(totalDays);
                    }
                } else {
                    if (active) {
                        setColumns({ inbox: jobInsights, "day-1": [], "day-2": [] });
                        setDayCount(2);
                    }
                }
                return;
            }

            if (journeyMode === "select" && selectedSlug) {
                setIsBoardLoading(true);
                try {
                    // Fetch existing messages
                    const { data: msgs, error } = await supabase
                        .from("messages")
                        .select("*")
                        .eq("journey_slug", selectedSlug)
                        .order("order_index", { ascending: true })
                        .order("message_number", { ascending: true });

                    if (error) throw error;

                    const newCols: Columns = { inbox: [] };
                    let maxDay = 0;

                    // Group existing messages by day
                    if (msgs && msgs.length > 0) {
                        msgs.forEach((m) => {
                            const dayNum = Number(m.order_index);
                            const colKey = `day-${dayNum}`;
                            if (!newCols[colKey]) {
                                newCols[colKey] = [];
                            }
                            newCols[colKey].push({
                                id: `existing-${m.id}`,
                                content: m.content || "",
                                mediaUrl: m.media_url || "",
                            });
                            maxDay = Math.max(maxDay, dayNum);
                        });
                    }

                    // Append new insights to subsequent days
                    let currentNewDay = maxDay > 0 ? maxDay + 1 : 1;
                    if (jobInsights.length > 0) {
                        const arcDayCount = selectedArc ? selectedArc.days.length : 0;

                        if (arcDayCount > 0) {
                            // Append the specific arc structure to the end of the existing journey
                            const assignedIndices = new Set<number>();

                            selectedArc!.days.forEach((arcDay, idx) => {
                                const d = currentNewDay + idx;
                                if (!newCols[`day-${d}`]) newCols[`day-${d}`] = [];

                                if (Array.isArray(arcDay.insightIndices)) {
                                    arcDay.insightIndices.forEach((insightIdx) => {
                                        if (!assignedIndices.has(insightIdx) && insightIdx >= 0 && insightIdx < jobInsights.length) {
                                            const original = jobInsights[insightIdx];
                                            const rewrite = selectedArc!.rewrittenInsights?.[String(insightIdx)];
                                            newCols[`day-${d}`].push({
                                                ...original,
                                                content: rewrite || original.content
                                            });
                                            assignedIndices.add(insightIdx);
                                        }
                                    });
                                }
                            });

                            // Leftovers go to the inbox
                            jobInsights.forEach((insight, idx) => {
                                if (!assignedIndices.has(idx)) {
                                    newCols.inbox.push(insight);
                                }
                            });

                            maxDay = currentNewDay + arcDayCount - 1;
                        } else {
                            // No arc — fallback to even distribution
                            const totalNewDays = Math.ceil(jobInsights.length / CARDS_PER_DAY);
                            for (let d = 0; d < totalNewDays; d++) {
                                const start = d * CARDS_PER_DAY;
                                const end = start + CARDS_PER_DAY;
                                newCols[`day-${currentNewDay + d}`] = jobInsights.slice(start, end);
                            }
                            maxDay = currentNewDay + totalNewDays - 1;
                        }
                    }

                    // Ensure at least day-1 and day-2 exist if empty
                    if (maxDay < 2) {
                        if (!newCols["day-1"]) newCols["day-1"] = [];
                        if (!newCols["day-2"]) newCols["day-2"] = [];
                        maxDay = 2;
                    }

                    if (active) {
                        setColumns(newCols);
                        setDayCount(maxDay);
                    }
                } catch (err) {
                    console.error("Failed to load existing messages", err);
                    toast.error("Failed to load existing journey messages.");
                } finally {
                    if (active) setIsBoardLoading(false);
                }
            }
        }

        layoutBoard();

        return () => {
            active = false;
        };
    }, [jobInsights, journeyMode, selectedSlug, selectedArc]);

    // ── Sequencer Mutations ───────────────────
    const deleteSequenceDay = useCallback((dayIndex: number) => {
        setSequenceDays((prev) => {
            const dayToDelete = prev[dayIndex];
            // Dump any assigned insights back to the inbox
            if (dayToDelete?.insightIndices?.length) {
                setSequenceInbox((inbox) => [...inbox, ...dayToDelete.insightIndices!]);
            }
            // Remove the day
            const next = Array.from(prev);
            next.splice(dayIndex, 1);
            return next;
        });
    }, []);

    const addSequenceDay = useCallback(() => {
        setSequenceDays((prev) => [
            ...prev,
            {
                day: prev.length + 1,
                title: "New Custom Day",
                description: "Drag insights here to build out this day.",
                insightIndices: [],
            },
        ]);
    }, []);

    // ── DnD handler ───────────────────────────
    const handleDragEnd = useCallback(
        (result: DropResult) => {
            const { source, destination, type } = result;
            if (!destination) return;

            // Route: Sequencer horizontal reordering
            if (type === "sequencer") {
                if (source.index === destination.index) return;
                setSequenceDays((prev) => {
                    const items = Array.from(prev);
                    const [reorderedItem] = items.splice(source.index, 1);
                    items.splice(destination.index, 0, reorderedItem);
                    return items;
                });
                return;
            }

            // Route: Sequencer vertical insight reordering
            if (type === "sequence-insight") {
                const sId = source.droppableId; // "seq-inbox" or "seq-day-X"
                const dId = destination.droppableId;

                const getArray = (id: string) => {
                    if (id === "seq-inbox") return [...sequenceInbox];
                    const dayIndex = parseInt(id.replace("seq-day-", ""));
                    return [...(sequenceDays[dayIndex].insightIndices || [])];
                };

                const setArray = (id: string, newArr: number[]) => {
                    if (id === "seq-inbox") {
                        setSequenceInbox(newArr);
                    } else {
                        const dayIndex = parseInt(id.replace("seq-day-", ""));
                        setSequenceDays((prev) => {
                            const next = [...prev];
                            next[dayIndex] = { ...next[dayIndex], insightIndices: newArr };
                            return next;
                        });
                    }
                };

                const sArr = getArray(sId);
                const dArr = sId === dId ? sArr : getArray(dId);

                const [moved] = sArr.splice(source.index, 1);
                dArr.splice(destination.index, 0, moved);

                setArray(sId, sArr);
                if (sId !== dId) {
                    setArray(dId, dArr);
                }
                return;
            }

            // Route: Board card movement
            if (
                source.droppableId === destination.droppableId &&
                source.index === destination.index
            )
                return;

            setColumns((prev) => {
                const next = { ...prev };

                // Clone source and destination arrays
                const sourceCol = [...(next[source.droppableId] || [])];
                const destCol =
                    source.droppableId === destination.droppableId
                        ? sourceCol
                        : [...(next[destination.droppableId] || [])];

                // Remove from source
                const [moved] = sourceCol.splice(source.index, 1);

                // Insert into destination
                destCol.splice(destination.index, 0, moved);

                next[source.droppableId] = sourceCol;
                if (source.droppableId !== destination.droppableId) {
                    next[destination.droppableId] = destCol;
                }

                return next;
            });
        },
        [sequenceDays, sequenceInbox]
    );

    // ── Card mutations ────────────────────────
    const updateCard = useCallback(
        (columnId: string, cardId: string, field: "content" | "mediaUrl", value: string) => {
            setColumns((prev) => ({
                ...prev,
                [columnId]: prev[columnId].map((c) =>
                    c.id === cardId ? { ...c, [field]: value } : c
                ),
            }));
        },
        []
    );

    const deleteCard = useCallback((columnId: string, cardId: string) => {
        setColumns((prev) => ({
            ...prev,
            [columnId]: prev[columnId].filter((c) => c.id !== cardId),
        }));
        toast("Card removed");
    }, []);

    const addBlankCard = useCallback(() => {
        const newCard: KanbanCard = {
            id: `card-${Date.now()}-new`,
            content: "",
            mediaUrl: "",
        };
        setColumns((prev) => ({
            ...prev,
            inbox: [...prev.inbox, newCard],
        }));
    }, []);

    const addDay = useCallback(() => {
        const nextDay = dayCount + 1;
        setDayCount(nextDay);
        setColumns((prev) => ({
            ...prev,
            [`day-${nextDay}`]: [],
        }));
    }, [dayCount]);

    const deleteDay = useCallback((colId: string) => {
        setColumns((prev) => {
            const next = { ...prev };
            const dayNum = parseInt(colId.split("-")[1], 10);
            
            // Move cards to inbox
            if (next[colId] && next[colId].length > 0) {
                next.inbox = [...next.inbox, ...next[colId]];
            }
            delete next[colId];
            
            const nextCols: Columns = { inbox: next.inbox };
            let newMaxDay = 0;
            
            Object.keys(next).forEach(key => {
                if (key.startsWith("day-")) {
                    const num = parseInt(key.split("-")[1], 10);
                    if (num < dayNum) {
                        nextCols[key] = next[key];
                        newMaxDay = Math.max(newMaxDay, num);
                    } else if (num > dayNum) {
                        nextCols[`day-${num - 1}`] = next[key];
                        newMaxDay = Math.max(newMaxDay, num - 1);
                    }
                }
            });
            
            setDayCount(newMaxDay);
            return nextCols;
        });
        toast("Day removed. Cards moved to inbox.");
    }, []);

    // ── Publish action ────────────────────────
    const handlePublish = useCallback(async () => {
        // Determine slug and title
        const slug =
            journeyMode === "select" ? selectedSlug : newSlug;
        const title =
            journeyMode === "select"
                ? journeys.find((j) => j.slug === selectedSlug)?.title ?? ""
                : newTitle;

        if (!slug || !title) {
            toast.error("Please provide a Journey title and slug (number).");
            return;
        }

        if (journeyMode === "create") {
            const isTaken = journeys.some((j) => j.slug === slug);
            if (isTaken) {
                const suggestion = Math.floor(100000 + Math.random() * 900000).toString();
                setNewSlug(suggestion);
                toast.error(`Slug #${slug} is already taken by another journey.`, {
                    description: `We've auto-suggested #${suggestion} for you. Please review and try publishing again.`,
                    style: { background: "#dc2626", color: "white", borderColor: "#b91c1c" },
                });
                return;
            }
        }

        // Collect all non-inbox cards
        const messages: Array<{
            journey_slug: string;
            order_index: number;
            message_number: number;
            content: string;
            media_url: string | null;
        }> = [];

        for (const colId of columnOrder) {
            if (colId === "inbox") continue;
            const dayNum = parseInt(colId.split("-")[1]);
            const cards = columns[colId];
            cards.forEach((card, idx) => {
                if (!card.content.trim()) return; // skip empty cards
                messages.push({
                    journey_slug: slug,
                    order_index: dayNum,
                    message_number: parseFloat((idx + 1).toFixed(1)),
                    content: card.content,
                    media_url: card.mediaUrl || null,
                });
            });
        }

        if (messages.length === 0) {
            toast.error("No cards in day columns to publish. Drag cards from the Inbox into day columns.");
            return;
        }

        setIsPublishing(true);

        try {
            // 1. Upsert the journey
            const { error: journeyError } = await supabase
                .from("learning_journeys")
                .upsert({ slug, title }, { onConflict: "slug" });

            if (journeyError) throw journeyError;

            // 2. Delete existing messages for this journey to perform a clean replacement
            const { error: deleteError } = await supabase
                .from("messages")
                .delete()
                .eq("journey_slug", slug);

            if (deleteError) throw deleteError;

            // 3. Insert the new/updated messages
            const { error: messagesError } = await supabase
                .from("messages")
                .insert(messages);

            if (messagesError) throw messagesError;

            // Generate a fresh random slug for any subsequent "Create New" actions to prevent collision
            setNewSlug(Math.floor(100000 + Math.random() * 900000).toString());
            setNewTitle("");

            setIsPublished(true);
            toast.success("Journey published successfully!", {
                description: `${messages.length} messages across ${new Set(messages.map((m) => m.order_index)).size} days. You can continue editing and re-publish.`,
            });
        } catch (err) {
            console.error("Publish failed:", err);
            toast.error("Failed to publish journey. Please try again.");
        } finally {
            setIsPublishing(false);
        }
    }, [
        journeyMode,
        selectedSlug,
        newSlug,
        newTitle,
        journeys,
        columnOrder,
        columns,
    ]);

    // ── Derive stats ──────────────────────────
    const totalDayCards = useMemo(() => {
        return columnOrder
            .filter((k) => k !== "inbox")
            .reduce((sum, k) => sum + (columns[k]?.length ?? 0), 0);
    }, [columns, columnOrder]);

    // ── Column label helper ───────────────────
    function columnLabel(colId: string): string {
        if (colId === "inbox") return "Inbox";
        return `Day ${colId.split("-")[1]}`;
    }

    function columnIcon(colId: string) {
        if (colId === "inbox")
            return <Inbox className="h-4 w-4 text-muted-foreground" />;
        return <CalendarDays className="h-4 w-4 text-primary" />;
    }

    // ── Loading state ─────────────────────────
    if (isLoadingData || isArcPolling) {
        return (
            <div className="min-h-screen bg-background flex flex-col items-center justify-center">
                <div className="text-center space-y-6 max-w-md px-6">
                    <div className="relative w-16 h-16 mx-auto">
                        <div className="absolute inset-0 border-4 border-primary/20 rounded-full" />
                        <div className="absolute inset-0 border-4 border-primary rounded-full border-t-transparent animate-spin" />
                        <Sparkles className="absolute inset-0 m-auto h-5 w-5 text-primary" />
                    </div>
                    <div>
                        <h2 className="text-xl font-bold text-foreground mb-2">
                            {isLoadingData ? "Loading Insights" : "Architecting Learning Journeys..."}
                        </h2>
                        <p className="text-sm text-muted-foreground leading-relaxed">
                            {isLoadingData
                                ? "Loading your extracted insights from the database."
                                : "Our AI is currently analyzing your insights to craft optimal narrative arcs. This usually takes a few seconds."}
                        </p>
                    </div>
                    {!isLoadingData && isArcPolling && (
                        <div className="pt-8">
                            <button
                                onClick={() => setIsArcPolling(false)}
                                className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-4 transition-colors"
                            >
                                Skip AI Arcs and distribute manually
                            </button>
                        </div>
                    )}
                </div>
            </div>
        );
    }

    // ── Render ────────────────────────────────
    return (
        <div className="min-h-screen bg-background">
            {/* ─── Header ─── */}
            <header className="sticky top-0 z-50 bg-background/80 backdrop-blur-lg border-b border-border/50">
                <div className="max-w-[1600px] mx-auto px-6 py-4 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => router.push("/")}
                            className="h-9 w-9 rounded-xl"
                        >
                            <ArrowLeft className="h-4 w-4" />
                        </Button>
                        <Image
                            src="/logo.png"
                            alt="Knowledge Tree logo"
                            width={36}
                            height={36}
                            className="shrink-0"
                        />
                        <div>
                            <h1 className="text-lg font-bold text-foreground tracking-tight">
                                Journey Curator
                            </h1>
                            <p className="text-xs text-muted-foreground -mt-0.5">
                                Drag insights into days to build your learning journey
                            </p>
                        </div>
                    </div>

                    {(arcStep === "board" || arcStep === "sequence") && (
                        <div className="flex items-center gap-2">
                            {arcs.length > 0 && (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setArcStep(arcStep === "board" ? "sequence" : "select")}
                                    className="text-xs h-8 mr-2 text-muted-foreground hover:text-foreground bg-background/50 shadow-sm"
                                >
                                    <ArrowLeft className="w-3.5 h-3.5 mr-1" />
                                    {arcStep === "board" ? "Back to Sequence" : "Back to Arcs"}
                                </Button>
                            )}
                            {arcStep === "board" && (
                                <>
                                    <Badge
                                        variant="outline"
                                        className="text-xs font-medium border-primary/30 text-primary"
                                    >
                                        {columns.inbox?.length ?? 0} in inbox
                                    </Badge>
                                    <Badge
                                        variant="secondary"
                                        className="text-xs font-medium"
                                    >
                                        {totalDayCards} scheduled
                                    </Badge>
                                </>
                            )}
                        </div>
                    )}
                </div>
            </header>

            {/* ─── Arc Selector Step ─── */}
            {arcStep === "select" && arcs.length > 0 ? (
                <section className="max-w-[1200px] mx-auto px-6 py-10">
                    <div className="text-center mb-8">
                        <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-primary/10 rounded-full mb-4">
                            <Sparkles className="h-4 w-4 text-primary" />
                            <span className="text-xs font-semibold text-primary uppercase tracking-wider">Choose Your Learning Arc</span>
                        </div>
                        <h2 className="text-2xl font-bold text-foreground">
                            How should this journey unfold?
                        </h2>
                        <p className="text-sm text-muted-foreground mt-2 max-w-lg mx-auto">
                            Each arc represents a different way to explore the insights. Pick one to structure your learning journey.
                        </p>
                    </div>

                    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        {arcs.map((arc, idx) => (
                            <button
                                key={idx}
                                onClick={() => {
                                    setSelectedArc(arc);
                                    setSequenceDays(arc.days);

                                    // Calculate which insights are NOT in this arc's days
                                    const usedIndices = new Set<number>();
                                    arc.days.forEach(d => {
                                        if (Array.isArray(d.insightIndices)) {
                                            d.insightIndices.forEach(idx => usedIndices.add(idx));
                                        }
                                    });
                                    const inboxIndices: number[] = [];
                                    for (let i = 0; i < jobInsights.length; i++) {
                                        if (!usedIndices.has(i)) inboxIndices.push(i);
                                    }
                                    setSequenceInbox(inboxIndices);

                                    setJourneyMode("create");
                                    setArcStep("sequence");
                                }}
                                className={`group relative text-left p-5 rounded-2xl border transition-all duration-200 hover:shadow-lg hover:border-primary/40 hover:-translate-y-0.5 ${selectedArc?.name === arc.name
                                        ? "border-primary bg-primary/5 shadow-md"
                                        : "border-border/60 bg-card"
                                    }`}
                            >
                                <div className="flex items-start justify-between mb-3">
                                    <h3 className="text-base font-bold text-foreground group-hover:text-primary transition-colors">
                                        {arc.name}
                                    </h3>
                                    <Badge variant="secondary" className="text-[10px] shrink-0">
                                        {arc.days.length} days
                                    </Badge>
                                </div>
                                <p className="text-xs text-muted-foreground leading-relaxed mb-4">
                                    {arc.logic}
                                </p>
                                <div className="space-y-1.5">
                                    {arc.days.map((d) => (
                                        <div
                                            key={d.day}
                                            className="flex items-start gap-2 text-xs"
                                        >
                                            <span className="shrink-0 font-mono text-primary/70 w-[2ch] text-right">{d.day}.</span>
                                            <div>
                                                <span className="font-medium text-foreground">{d.title}</span>
                                                <span className="text-muted-foreground"> — {d.description}</span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                <div className="mt-4 flex items-center gap-1.5 text-xs font-medium text-primary opacity-0 group-hover:opacity-100 transition-opacity">
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    Select this arc
                                </div>
                            </button>
                        ))}
                    </div>

                    {/* Skip arcs option */}
                    <div className="text-center mt-8">
                        <button
                            onClick={() => {
                                setSelectedArc(null);
                                setArcStep("board");
                            }}
                            className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-4 transition-colors"
                        >
                            Skip arc selection and distribute manually
                        </button>
                    </div>
                </section>
            ) : arcStep === "sequence" && selectedArc ? (
                <section className="max-w-[1400px] mx-auto px-6 py-10 min-h-[70vh] flex flex-col">
                    <div className="text-center mb-12">
                        <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-primary/10 rounded-full mb-4">
                            <Sparkles className="h-4 w-4 text-primary" />
                            <span className="text-xs font-semibold text-primary uppercase tracking-wider">Arc Sequencer</span>
                        </div>
                        <h2 className="text-2xl font-bold text-foreground">
                            Shape the Narrative
                        </h2>
                        <p className="text-sm text-muted-foreground mt-2 max-w-lg mx-auto">
                            Drag the days left or right to rearrange the chronological flow of your learning journey before populating the board.
                        </p>
                    </div>

                    <div className="flex-1 flex flex-col justify-center pt-6">
                        <DragDropContext onDragEnd={handleDragEnd}>
                            {/* Sequence Inbox for leftover insights */}
                            <div className="w-full max-w-5xl mx-auto mb-8 bg-muted/30 border border-border/40 rounded-2xl p-5">
                                <div className="flex items-center gap-2 mb-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                                    <Inbox className="w-4 h-4" />
                                    Unassigned Insights ({sequenceInbox.length})
                                </div>
                                <Droppable droppableId="seq-inbox" type="sequence-insight" direction="horizontal">
                                    {(provided, snapshot) => (
                                        <div
                                            {...provided.droppableProps}
                                            ref={provided.innerRef}
                                            className={`flex flex-wrap gap-2 min-h-[60px] p-2 rounded-xl transition-colors ${snapshot.isDraggingOver ? "bg-primary/5 border border-primary/20" : ""
                                                }`}
                                        >
                                            {sequenceInbox.map((insightIdx, idx) => {
                                                const insight = jobInsights[insightIdx];
                                                if (!insight) return null;
                                                return (
                                                    <Draggable key={`seq-inbox-${insightIdx}`} draggableId={`seq-inbox-${insightIdx}`} index={idx}>
                                                        {(provided, snapshot) => (
                                                            <div
                                                                ref={provided.innerRef}
                                                                {...provided.draggableProps}
                                                                {...provided.dragHandleProps}
                                                                className={`max-w-[220px] bg-muted/50 hover:bg-muted/80 border border-border/50 px-3 py-2.5 rounded-2xl rounded-tl-sm transition-all ${snapshot.isDragging ? "shadow-lg scale-[1.02] z-100 ring-1 ring-primary/30 bg-background" : ""
                                                                    }`}
                                                            >
                                                                <div className="text-[11px] text-foreground/90 leading-relaxed line-clamp-3 overflow-hidden">
                                                                    {insight.content}
                                                                </div>
                                                            </div>
                                                        )}
                                                    </Draggable>
                                                )
                                            })}
                                            {sequenceInbox.length === 0 && !snapshot.isDraggingOver && (
                                                <div className="text-xs text-muted-foreground/50 italic flex items-center justify-center w-full py-4">
                                                    All insights have been assigned to days.
                                                </div>
                                            )}
                                            {provided.placeholder}
                                        </div>
                                    )}
                                </Droppable>
                            </div>

                            <Droppable droppableId="sequencer" direction="horizontal" type="sequencer">
                                {(provided) => (
                                    <div
                                        {...provided.droppableProps}
                                        ref={provided.innerRef}
                                        className="flex items-start gap-4 overflow-x-auto pb-8 pt-4 px-8 scrollbar-hide max-w-full"
                                    >
                                        {sequenceDays.map((day, index) => (
                                            <Draggable key={`seq-${day.day}`} draggableId={`seq-${day.day}`} index={index}>
                                                {(provided, snapshot) => (
                                                    <div className="flex items-center gap-4 shrink-0">
                                                        <div
                                                            ref={provided.innerRef}
                                                            {...provided.draggableProps}
                                                            {...provided.dragHandleProps}
                                                            className={`w-[260px] p-5 rounded-2xl border bg-card transition-shadow ${snapshot.isDragging ? "shadow-xl border-primary scale-105 z-50" : "shadow-sm border-border/60 hover:border-primary/30"
                                                                }`}
                                                        >
                                                            <div className="flex items-center justify-between mb-3">
                                                                <Badge variant="outline" className="text-xs font-mono bg-background">
                                                                    Day {index + 1}
                                                                </Badge>
                                                                <div className="flex items-center gap-2">
                                                                    <button
                                                                        title="Delete day"
                                                                        onClick={() => deleteSequenceDay(index)}
                                                                        className="p-1 hover:bg-destructive/10 rounded-md text-muted-foreground/40 hover:text-destructive transition-colors shrink-0"
                                                                    >
                                                                        <Trash2 className="h-3.5 w-3.5" />
                                                                    </button>
                                                                    <GripVertical className="h-4 w-4 text-muted-foreground/40 cursor-grab active:cursor-grabbing" />
                                                                </div>
                                                            </div>
                                                            <h3 className="text-sm font-bold text-foreground mb-1">{day.title}</h3>
                                                            <p className="text-xs text-muted-foreground line-clamp-2 mb-3">{day.description}</p>

                                                            {/* Nested Droppable for Insight Chips */}
                                                            <div className="mt-4 pt-4 border-t border-border">
                                                                <Droppable droppableId={`seq-day-${index}`} type="sequence-insight">
                                                                    {(provided, snapshot) => (
                                                                        <div
                                                                            {...provided.droppableProps}
                                                                            ref={provided.innerRef}
                                                                            className={`min-h-[120px] max-h-[250px] overflow-y-auto scrollbar-hide flex flex-col gap-2 p-2 -mx-2 rounded-xl transition-colors ${snapshot.isDraggingOver ? "bg-primary/5 border border-primary/20" : ""
                                                                                }`}
                                                                        >
                                                                            {day.insightIndices && day.insightIndices.map((insightIdx, idx) => {
                                                                                const originalInsight = jobInsights[insightIdx];
                                                                                if (!originalInsight) return null;

                                                                                const displayContent = selectedArc?.rewrittenInsights?.[String(insightIdx)] || originalInsight.content;

                                                                                return (
                                                                                    <Draggable key={`seq-day-${index}-${insightIdx}`} draggableId={`seq-day-${index}-${insightIdx}`} index={idx}>
                                                                                        {(provided, snapshot) => (
                                                                                            <div
                                                                                                ref={provided.innerRef}
                                                                                                {...provided.draggableProps}
                                                                                                {...provided.dragHandleProps}
                                                                                                className={`bg-muted/50 hover:bg-muted/80 border border-border/50 px-3 py-2.5 rounded-2xl rounded-tl-sm transition-all ${snapshot.isDragging ? "shadow-lg scale-[1.02] z-100 ring-1 ring-primary/30 bg-background" : ""
                                                                                                    }`}
                                                                                            >
                                                                                                <div className="text-[11px] text-foreground/90 leading-relaxed line-clamp-3 overflow-hidden">
                                                                                                    {displayContent}
                                                                                                </div>
                                                                                            </div>
                                                                                        )}
                                                                                    </Draggable>
                                                                                )
                                                                            })}
                                                                            {(!day.insightIndices || day.insightIndices.length === 0) && !snapshot.isDraggingOver && (
                                                                                <div className="text-[10px] text-muted-foreground text-center py-6 italic border border-dashed border-border/50 rounded-lg">
                                                                                    Drag insights here
                                                                                </div>
                                                                            )}
                                                                            {provided.placeholder}
                                                                        </div>
                                                                    )}
                                                                </Droppable>
                                                            </div>
                                                        </div>

                                                        {/* Connector arrow (hide after last item) */}
                                                        {index < sequenceDays.length - 1 && (
                                                            <div className="flex items-center justify-center shrink-0 w-8">
                                                                <div className="h-0.5 w-full bg-border relative">
                                                                    <div className="absolute -right-1 top-1/2 -translate-y-1/2 border-y-[4px] border-y-transparent border-l-[6px] border-l-border" />
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </Draggable>
                                        ))}

                                        {/* Connector to Add Button (if there are days) */}
                                        {sequenceDays.length > 0 && (
                                            <div className="flex items-center justify-center shrink-0 w-8">
                                                <div className="h-0.5 w-full bg-border relative">
                                                    <div className="absolute -right-1 top-1/2 -translate-y-1/2 border-y-4 border-y-transparent border-l-[6px] border-l-border" />
                                                </div>
                                            </div>
                                        )}

                                        {/* Add New Day Button */}
                                        <button
                                            onClick={addSequenceDay}
                                            className="w-[260px] min-h-[220px] shrink-0 p-5 rounded-2xl border border-dashed border-border/80 bg-muted/20 hover:bg-muted/50 hover:border-primary/50 transition-all flex flex-col items-center justify-center group"
                                        >
                                            <div className="w-10 h-10 rounded-full bg-background border flex items-center justify-center shadow-sm group-hover:scale-110 transition-transform mb-4">
                                                <div className="text-primary text-xl font-light leading-none">+</div>
                                            </div>
                                            <span className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors">Add New Day</span>
                                            <span className="text-xs text-muted-foreground mt-1 px-4 text-center">Append a blank day to the timeline</span>
                                        </button>

                                        {provided.placeholder}
                                    </div>
                                )}
                            </Droppable>
                        </DragDropContext>

                        <div className="mt-12 flex items-center justify-center gap-4">
                            <Button
                                variant="outline"
                                onClick={() => setArcStep("select")}
                            >
                                ← Back to Arcs
                            </Button>
                            <Button
                                className="gap-2 shadow-lg"
                                onClick={async () => {
                                    // 1. Re-number days sequentially (1 to N) based on new order
                                    const finalizedDays = sequenceDays.map((d, index) => ({
                                        ...d,
                                        day: index + 1
                                    }));

                                    const reorderedArc = { ...selectedArc!, days: finalizedDays };
                                    setSelectedArc(reorderedArc);

                                    // 2. Fire and forget save to Supabase
                                    if (jobId) {
                                        supabase.from("extraction_jobs")
                                            .update({ selected_arc: reorderedArc })
                                            .eq("job_id", jobId)
                                            .then(({ error }) => {
                                                if (error) console.error("Sequence save err:", error);
                                            });
                                    }

                                    // 3. Move to board
                                    setArcStep("board");
                                }}
                            >
                                Confirm Sequence
                                <ArrowLeft className="h-4 w-4 rotate-180" />
                            </Button>
                        </div>
                    </div>
                </section>
            ) : (
                <>

                    {/* ─── Journey Setup ─── */}
                    <section className="max-w-[1600px] mx-auto px-6 py-5 border-b border-border/30">
                        <div className="flex flex-wrap items-end gap-4">
                            <div className="flex items-center gap-2">
                                <TreePine className="h-4 w-4 text-primary" />
                                <span className="text-sm font-semibold text-foreground">
                                    Journey:
                                </span>
                                {selectedArc && (
                                    <Badge variant="outline" className="text-[10px] border-primary/30 text-primary">
                                        {selectedArc.name} · {selectedArc.days.length} days
                                    </Badge>
                                )}
                            </div>

                            {/* Mode toggle */}
                            <div className="flex gap-1 p-1 bg-muted rounded-lg">
                                <button
                                    onClick={() => setJourneyMode("select")}
                                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${journeyMode === "select"
                                        ? "bg-background text-foreground shadow-sm"
                                        : "text-muted-foreground hover:text-foreground"
                                        }`}
                                >
                                    Select Existing
                                </button>
                                <button
                                    onClick={() => setJourneyMode("create")}
                                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${journeyMode === "create"
                                        ? "bg-background text-foreground shadow-sm"
                                        : "text-muted-foreground hover:text-foreground"
                                        }`}
                                >
                                    Create New
                                </button>
                            </div>

                            {journeyMode === "select" ? (
                                <div className="min-w-[260px]">
                                    <Select value={selectedSlug} onValueChange={setSelectedSlug}>
                                        <SelectTrigger className="h-10 rounded-xl bg-card border-border/60 text-sm">
                                            <SelectValue placeholder="Choose a journey…" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {journeys.map((j) => (
                                                <SelectItem key={j.slug} value={j.slug}>
                                                    {j.title} <span className="text-muted-foreground ml-1">(#{j.slug})</span>
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            ) : (
                                <div className="flex gap-3">
                                    <Input
                                        value={newTitle}
                                        onChange={(e) => setNewTitle(e.target.value)}
                                        placeholder="Journey title"
                                        className="h-10 w-[240px] rounded-xl bg-card border-border/60 text-sm"
                                    />
                                    <Input
                                        value={newSlug}
                                        onChange={(e) => setNewSlug(e.target.value.replace(/[^0-9]/g, ""))}
                                        placeholder="Slug (number)"
                                        inputMode="numeric"
                                        className="h-10 w-[140px] rounded-xl bg-card border-border/60 font-mono text-xs"
                                    />
                                </div>
                            )}
                        </div>
                    </section>

                    {/* ─── Kanban Board ─── */}
                    {isBoardLoading ? (
                        <div className="flex-1 flex flex-col items-center justify-center p-12">
                            <Loader2 className="h-8 w-8 animate-spin text-primary" />
                            <p className="mt-4 text-sm text-muted-foreground">Loading journey messages…</p>
                        </div>
                    ) : (
                        <DragDropContext onDragEnd={handleDragEnd}>
                            <div className="kanban-scroll-container">
                                <div className="flex gap-4 p-6 min-w-max">
                                    {columnOrder.map((colId) => (
                                        <Droppable key={colId} droppableId={colId}>
                                            {(provided, snapshot) => (
                                                <div
                                                    ref={provided.innerRef}
                                                    {...provided.droppableProps}
                                                    className={`kanban-column ${snapshot.isDraggingOver
                                                        ? "kanban-column-active"
                                                        : ""
                                                        }`}
                                                >
                                                    {/* Column header */}
                                                    <div className="flex items-center justify-between mb-3 px-1">
                                                        <div className="flex items-center gap-2">
                                                            {columnIcon(colId)}
                                                            <h3 className="text-sm font-semibold text-foreground">
                                                                {columnLabel(colId)}
                                                            </h3>
                                                            <Badge
                                                                variant="secondary"
                                                                className="text-[10px] px-1.5 py-0 font-medium"
                                                            >
                                                                {columns[colId]?.length ?? 0}
                                                            </Badge>
                                                        </div>
                                                        {colId !== "inbox" && (
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                className="h-6 w-6 text-muted-foreground/40 hover:text-destructive shrink-0"
                                                                onClick={() => deleteDay(colId)}
                                                            >
                                                                <Trash2 className="h-3 w-3" />
                                                            </Button>
                                                        )}
                                                    </div>

                                                    {/* Cards */}
                                                    <div className="space-y-2.5 min-h-[120px]">
                                                        {columns[colId]?.map((card, index) => (
                                                            <Draggable
                                                                key={card.id}
                                                                draggableId={card.id}
                                                                index={index}
                                                            >
                                                                {(dragProvided, dragSnapshot) => (
                                                                    <div
                                                                        ref={dragProvided.innerRef}
                                                                        {...dragProvided.draggableProps}
                                                                        className={`kanban-card ${dragSnapshot.isDragging
                                                                            ? "kanban-card-dragging"
                                                                            : ""
                                                                            }`}
                                                                    >
                                                                        <Card className="border-border/50 shadow-sm">
                                                                            <CardContent className="p-3 space-y-2.5">
                                                                                {/* Drag handle + delete */}
                                                                                <div className="flex items-center justify-between -mt-0.5">
                                                                                    <div
                                                                                        {...dragProvided.dragHandleProps}
                                                                                        className="flex items-center gap-1 text-muted-foreground/50 hover:text-muted-foreground cursor-grab active:cursor-grabbing transition-colors"
                                                                                    >
                                                                                        <GripVertical className="h-3.5 w-3.5" />
                                                                                        <span className="text-[10px] font-medium uppercase tracking-wider">
                                                                                            {colId === "inbox"
                                                                                                ? "Drag to Day"
                                                                                                : `#${index + 1}`}
                                                                                        </span>
                                                                                    </div>
                                                                                    <Button
                                                                                        variant="ghost"
                                                                                        size="icon"
                                                                                        className="h-6 w-6 text-muted-foreground/40 hover:text-destructive"
                                                                                        onClick={() =>
                                                                                            deleteCard(colId, card.id)
                                                                                        }
                                                                                    >
                                                                                        <Trash2 className="h-3 w-3" />
                                                                                    </Button>
                                                                                </div>

                                                                                {/* Content textarea */}
                                                                                <Textarea
                                                                                    value={card.content}
                                                                                    onChange={(e) =>
                                                                                        updateCard(
                                                                                            colId,
                                                                                            card.id,
                                                                                            "content",
                                                                                            e.target.value
                                                                                        )
                                                                                    }
                                                                                    placeholder="Write message content…"
                                                                                    className="min-h-[72px] text-sm resize-none border-border/40 bg-background/50 rounded-lg focus-visible:ring-primary/30"
                                                                                />

                                                                                {/* Media URL input */}
                                                                                <div className="relative">
                                                                                    <Link2 className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground/50" />
                                                                                    <Input
                                                                                        value={card.mediaUrl}
                                                                                        onChange={(e) =>
                                                                                            updateCard(
                                                                                                colId,
                                                                                                card.id,
                                                                                                "mediaUrl",
                                                                                                e.target.value
                                                                                            )
                                                                                        }
                                                                                        placeholder="Media URL (optional)"
                                                                                        className="pl-7 h-8 text-xs border-border/40 bg-background/50 rounded-lg focus-visible:ring-primary/30"
                                                                                    />
                                                                                </div>
                                                                            </CardContent>
                                                                        </Card>
                                                                    </div>
                                                                )}
                                                            </Draggable>
                                                        ))}
                                                        {provided.placeholder}
                                                    </div>

                                                    {/* Add blank card (Inbox only) */}
                                                    {colId === "inbox" && (
                                                        <Button
                                                            variant="ghost"
                                                            onClick={addBlankCard}
                                                            className="w-full mt-3 h-9 text-xs text-muted-foreground hover:text-foreground border border-dashed border-border/50 rounded-xl"
                                                        >
                                                            <Plus className="h-3 w-3 mr-1.5" />
                                                            Add Blank Card
                                                        </Button>
                                                    )}
                                                </div>
                                            )}
                                        </Droppable>
                                    ))}

                                    {/* Add Day column button */}
                                    <button
                                        onClick={addDay}
                                        className="kanban-add-day"
                                    >
                                        <div className="flex flex-col items-center gap-2 text-muted-foreground/60 hover:text-primary transition-colors">
                                            <Plus className="h-5 w-5" />
                                            <span className="text-xs font-medium">Add Day</span>
                                        </div>
                                    </button>
                                </div>
                            </div>
                        </DragDropContext>
                    )}

                </>
            )}

            {/* ─── Sticky Footer (hidden during arc selection) ─── */}
            {arcStep === "board" && (
                <div className="fixed bottom-0 left-0 right-0 bg-background/80 backdrop-blur-lg border-t border-border/50 z-50">
                    <div className="max-w-[1600px] mx-auto px-6 py-4 flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <Badge
                                variant="outline"
                                className="text-xs font-medium border-primary/30 text-primary"
                            >
                                {totalDayCards} message{totalDayCards !== 1 ? "s" : ""}
                            </Badge>
                            <span className="text-xs text-muted-foreground">
                                across{" "}
                                {
                                    columnOrder.filter(
                                        (k) => k !== "inbox" && (columns[k]?.length ?? 0) > 0
                                    ).length
                                }{" "}
                                day{columnOrder.filter((k) => k !== "inbox" && (columns[k]?.length ?? 0) > 0).length !== 1 ? "s" : ""}{" "}
                                {isPublished ? "— published ✓" : "— ready to publish"}
                            </span>
                        </div>
                        <div className="flex items-center gap-3">
                            {isPublished && (
                                <Button
                                    variant="outline"
                                    onClick={() => router.push("/")}
                                    className="h-10 px-4 rounded-xl text-sm"
                                >
                                    <ArrowLeft className="h-4 w-4 mr-2" />
                                    Back Home
                                </Button>
                            )}
                            <Button
                                onClick={handlePublish}
                                disabled={isPublishing || totalDayCards === 0}
                                className="h-10 px-6 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-medium shadow-sm shadow-primary/20 transition-all"
                            >
                                {isPublishing ? (
                                    <>
                                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                        Publishing…
                                    </>
                                ) : (
                                    <>
                                        <Send className="h-4 w-4 mr-2" />
                                        {isPublished ? "Re-publish Journey" : "Publish Journey"}
                                    </>
                                )}
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

// ──────────────────────────────────────────────
// Page wrapper with Suspense (required by Next.js for useSearchParams)
// ──────────────────────────────────────────────
export default function CuratePage() {
    return (
        <Suspense
            fallback={
                <div className="min-h-screen bg-background flex items-center justify-center">
                    <div className="text-center space-y-4">
                        <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" />
                        <p className="text-sm text-muted-foreground">Loading curator…</p>
                    </div>
                </div>
            }
        >
            <CurateContent />
        </Suspense>
    );
}
