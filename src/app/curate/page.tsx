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
    const [isBoardLoading, setIsBoardLoading] = useState(false);
    const [isPublishing, setIsPublishing] = useState(false);
    const [isPublished, setIsPublished] = useState(false);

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
                    .select("insights")
                    .eq("job_id", jobId)
                    .single();

                if (jobError) throw jobError;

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
                    setJourneyMode("select");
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

    // ── Distribute Board Effect ────────────────
    useEffect(() => {
        if (jobInsights.length === 0 && journeyMode === "create") return;

        let active = true;

        async function layoutBoard() {
            if (journeyMode === "create") {
                // Distribute fresh insights starting from Day 1
                if (jobInsights.length > CARDS_PER_DAY) {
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
                        const totalNewDays = Math.ceil(jobInsights.length / CARDS_PER_DAY);
                        for (let d = 0; d < totalNewDays; d++) {
                            const start = d * CARDS_PER_DAY;
                            const end = start + CARDS_PER_DAY;
                            newCols[`day-${currentNewDay + d}`] = jobInsights.slice(start, end);
                        }
                        maxDay = currentNewDay + totalNewDays - 1;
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
    }, [jobInsights, journeyMode, selectedSlug]);

    // ── DnD handler ───────────────────────────
    const handleDragEnd = useCallback(
        (result: DropResult) => {
            const { source, destination } = result;
            if (!destination) return;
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
        []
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
    if (isLoadingData) {
        return (
            <div className="min-h-screen bg-background flex items-center justify-center">
                <div className="text-center space-y-4">
                    <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" />
                    <p className="text-sm text-muted-foreground">
                        Loading your insights…
                    </p>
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

                    <div className="flex items-center gap-2">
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
                    </div>
                </div>
            </header>

            {/* ─── Journey Setup ─── */}
            <section className="max-w-[1600px] mx-auto px-6 py-5 border-b border-border/30">
                <div className="flex flex-wrap items-end gap-4">
                    <div className="flex items-center gap-2">
                        <TreePine className="h-4 w-4 text-primary" />
                        <span className="text-sm font-semibold text-foreground">
                            Journey:
                        </span>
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

            {/* ─── Sticky Footer ─── */}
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
