"use client";

import { useState, useMemo, useCallback, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TopicGroup } from "@/components/topic-group";
import { LoadingState } from "@/components/loading-state";
import type { Insight, RawInsight } from "@/lib/types";
import { toast } from "sonner";
import { createClient } from "@supabase/supabase-js";
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sparkles,
  Save,
  Youtube,
  TreePine,
  ArrowRight,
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
// Webhook endpoint for submitting jobs
// ──────────────────────────────────────────────
const WEBHOOK_URL =
  "https://e386-2c0f-eb68-617-c100-cd22-46c5-ca6e-98c7.ngrok-free.app/webhook-test/e8460e13-7b13-4c2b-bf40-dbf8a67880b6";

// ──────────────────────────────────────────────
// Timeout configuration
// ──────────────────────────────────────────────
const REALTIME_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes

// ──────────────────────────────────────────────
// Main Page Component
// ──────────────────────────────────────────────
export default function Home() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [insights, setInsights] = useState<Insight[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hasGenerated, setHasGenerated] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState("");

  // Persist jobId across the generate → edit → save lifecycle
  const jobIdRef = useRef<string>("");

  // Refs for cleanup
  const channelRef = useRef<RealtimeChannel | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const elapsedIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const loadingStartRef = useRef<number>(0);

  // ── Email extraction tracking ───────────
  const [isEmailDialogOpen, setIsEmailDialogOpen] = useState(false);
  const [userEmail, setUserEmail] = useState("");

  // ── Cleanup helper ─────────────────────────

  const cleanupSubscription = useCallback(() => {
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (elapsedIntervalRef.current) {
      clearInterval(elapsedIntervalRef.current);
      elapsedIntervalRef.current = null;
    }
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => cleanupSubscription();
  }, [cleanupSubscription]);

  // Group insights by topic
  const grouped = useMemo(() => {
    const map: Record<string, Insight[]> = {};
    for (const item of insights) {
      if (!map[item.topic]) map[item.topic] = [];
      map[item.topic].push(item);
    }
    return map;
  }, [insights]);

  const allTopics = useMemo(() => Object.keys(grouped).sort(), [grouped]);

  // ── Handlers ───────────────────────────────

  const handleGenerate = useCallback(() => {
    if (!url.trim()) {
      toast.error("Please paste a YouTube URL first.");
      return;
    }

    setIsEmailDialogOpen(true);
  }, [url]);

  const submitJob = useCallback(async () => {
    // Clean up any previous subscription
    cleanupSubscription();

    setIsEmailDialogOpen(false);
    setIsLoading(true);
    setHasGenerated(false);
    setLoadingMessage("Submitting your video for analysis…");

    const jobId = crypto.randomUUID();
    jobIdRef.current = jobId;

    try {
      // ── Step 1: Submit job to webhook ────────
      const res = await fetch(WEBHOOK_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "ngrok-skip-browser-warning": "true",
        },
        body: JSON.stringify([
          {
            "Youtube Url": url.trim(),
            jobId,
            email: userEmail.trim() || undefined,
            submittedAt: new Date().toISOString(),
            formMode: "test",
          },
        ]),
      });

      if (!res.ok) {
        const errorText = await res.text().catch(() => "Unknown error");
        throw new Error(
          `Webhook returned ${res.status}: ${errorText.slice(0, 200)}`
        );
      }

      toast("Job submitted!", {
        description:
          "Your video is being processed. It usually takes a few minutes. You can safely close this page, we'll email you when it's ready.",
      });

      // ── Step 2: Start elapsed-time ticker ───
      loadingStartRef.current = Date.now();
      setLoadingMessage(
        "Job submitted! Waiting for AI to process your video…"
      );

      elapsedIntervalRef.current = setInterval(() => {
        const elapsed = Date.now() - loadingStartRef.current;
        const mins = Math.floor(elapsed / 60_000);
        const secs = Math.floor((elapsed % 60_000) / 1000);
        setLoadingMessage(
          `Processing your video… ${mins}m ${secs}s elapsed. Listening for results.`
        );
      }, 1000);

      // ── Step 3: Subscribe to Supabase Realtime ─
      const channel = supabase
        .channel("job-updates")
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "extraction_jobs",
            filter: "job_id=eq." + jobId,
          },
          (payload) => {
            const newRow = payload.new as Record<string, unknown>;

            if (newRow && newRow.status === "completed") {
              const rawInsights = newRow.insights as RawInsight[];

              if (
                Array.isArray(rawInsights) &&
                rawInsights.length > 0
              ) {
                const withIds: Insight[] = rawInsights.map(
                  (item, idx) => ({
                    ...item,
                    id: `insight-${Date.now()}-${idx}`,
                  })
                );

                setInsights(withIds);
                setHasGenerated(true);
                setIsLoading(false);
                setLoadingMessage("");
                toast.success(
                  `Extracted ${withIds.length} insights successfully!`
                );
              }

              // Cleanup after receiving data
              cleanupSubscription();
            }
          }
        )
        .subscribe();

      channelRef.current = channel;

      // ── Step 4: Timeout failsafe ────────────
      timeoutRef.current = setTimeout(() => {
        cleanupSubscription();
        setIsLoading(false);
        setLoadingMessage("");
        toast.error("The extraction took too long. Please try again.", {
          description:
            "The backend did not return results within 15 minutes.",
        });
      }, REALTIME_TIMEOUT_MS);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "An unexpected error occurred.";
      toast.error("Failed to submit job", { description: message });
      setIsLoading(false);
      setLoadingMessage("");
      cleanupSubscription();
    }
  }, [url, userEmail, cleanupSubscription]);

  const handleUpdate = useCallback(
    (id: string, field: keyof Insight, value: string | number) => {
      setInsights((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, [field]: value } : item
        )
      );
    },
    []
  );

  const handleDelete = useCallback((id: string) => {
    setInsights((prev) => prev.filter((item) => item.id !== id));
    toast("Insight removed", {
      description: "The insight has been deleted from the list.",
    });
  }, []);

  const handleSave = useCallback(async () => {
    if (insights.length === 0) {
      toast.error("No insights to save.");
      return;
    }

    if (!jobIdRef.current) {
      toast.error("No job ID found. Please generate insights first.");
      return;
    }

    setIsSubmitting(true);

    try {
      // Strip client-side IDs before sending
      const payload = insights.map(({ id, ...rest }) => rest);

      const { error } = await supabase
        .from("extraction_jobs")
        .update({ insights: payload })
        .eq("job_id", jobIdRef.current);

      if (error) throw error;

      toast.success("Insights saved! Redirecting to curator…", {
        description: `${insights.length} insights ready for curation.`,
      });

      router.push(`/curate?jobId=${jobIdRef.current}`);
    } catch {
      toast.error("Failed to save. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }, [insights, router]);

  // ── Render ─────────────────────────────────

  return (
    <div className="min-h-screen bg-background">
      {/* ─── Header ─── */}
      <header className="sticky top-0 z-50 bg-background/80 backdrop-blur-lg border-b border-border/50">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center gap-3">
          <Image
            src="/logo.png"
            alt="Knowledge Tree logo"
            width={40}
            height={40}
            className="shrink-0"
          />
          <div>
            <h1 className="text-lg font-bold text-foreground tracking-tight">
              Knowledge Tree
            </h1>
            <p className="text-xs text-muted-foreground -mt-0.5">
              Content Extractor
            </p>
          </div>
        </div>
      </header>

      {/* ─── Main Content ─── */}
      <main className="max-w-4xl mx-auto px-6 pb-28">
        {/* ─── Hero / Input Section ─── */}
        <section className="pt-12 pb-8">
          <div className="text-center mb-8">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary/10 text-primary text-xs font-medium mb-4">
              <TreePine className="h-3.5 w-3.5" />
              AI-Powered Learning Insights
            </div>
            <h2 className="text-2xl md:text-3xl font-bold text-foreground mb-2 tracking-tight">
              Extract knowledge from any video
            </h2>
            <p className="text-sm text-muted-foreground max-w-lg mx-auto">
              Paste a YouTube URL to generate structured learning insights.
              Review, edit, and curate before saving to your knowledge base.
            </p>
          </div>

          {/* URL Input */}
          <div className="flex gap-3 max-w-2xl mx-auto">
            <div className="relative flex-1">
              <Youtube className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/60" />
              <Input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="pl-10 h-12 text-sm bg-card border-border/60 rounded-xl focus-visible:ring-primary/30"
                disabled={isLoading}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleGenerate();
                }}
              />
            </div>
            <Button
              onClick={handleGenerate}
              disabled={isLoading || !url.trim()}
              className="h-12 px-6 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-medium shadow-sm shadow-primary/20 transition-all"
            >
              {isLoading ? (
                <>
                  <Sparkles className="h-4 w-4 mr-2 animate-pulse" />
                  Processing…
                </>
              ) : (
                <>
                  Generate Insights
                  <ArrowRight className="h-4 w-4 ml-2" />
                </>
              )}
            </Button>
          </div>
        </section>

        {/* ─── Loading State ─── */}
        {isLoading && <LoadingState message={loadingMessage} />}

        {/* ─── Editor Interface ─── */}
        {!isLoading && hasGenerated && (
          <section className="py-4 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* Section header */}
            <div className="flex items-center justify-between mb-5">
              <div>
                <h3 className="text-base font-semibold text-foreground">
                  Extracted Insights
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {insights.length} insights across {allTopics.length} topics —
                  edit inline or remove low-quality items
                </p>
              </div>
              <Badge
                variant="secondary"
                className="text-xs font-medium px-3 py-1"
              >
                {insights.length} total
              </Badge>
            </div>

            {/* Topic-grouped accordions */}
            <TopicGroup
              groups={grouped}
              allTopics={allTopics}
              onUpdate={handleUpdate}
              onDelete={handleDelete}
            />
          </section>
        )}
      </main>

      {/* ─── Sticky Footer ─── */}
      {hasGenerated && !isLoading && insights.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 bg-background/80 backdrop-blur-lg border-t border-border/50 z-50">
          <div className="max-w-4xl mx-auto px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Badge
                variant="outline"
                className="text-xs font-medium border-primary/30 text-primary"
              >
                {insights.length} insight{insights.length !== 1 ? "s" : ""}
              </Badge>
              <span className="text-xs text-muted-foreground">
                across {allTopics.length} topic
                {allTopics.length !== 1 ? "s" : ""} — ready to save
              </span>
            </div>
            <Button
              onClick={handleSave}
              disabled={isSubmitting}
              className="h-10 px-6 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-medium shadow-sm shadow-primary/20 transition-all"
            >
              {isSubmitting ? (
                <>
                  <Save className="h-4 w-4 mr-2 animate-pulse" />
                  Saving…
                </>
              ) : (
                <>
                  <Save className="h-4 w-4 mr-2" />
                  Save & Curate Journey
                  <ArrowRight className="h-4 w-4 ml-2" />
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      {/* ─── Email Capture Dialog ─── */}
      <Dialog open={isEmailDialogOpen} onOpenChange={setIsEmailDialogOpen}>
        <DialogContent className="sm:max-w-[425px] rounded-2xl border-border/50">
          <DialogHeader>
            <DialogTitle>Receive your insights</DialogTitle>
            <DialogDescription className="pt-2 leading-relaxed">
              Extracting insights from long videos can take a few minutes. Enter your email below to be notified when it's ready.
              <br /><br />
              <strong>You can safely close this tab</strong> after starting the extraction.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <Input
              id="email"
              type="email"
              placeholder="name@example.com"
              value={userEmail}
              onChange={(e) => setUserEmail(e.target.value)}
              className="h-11 rounded-xl"
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsEmailDialogOpen(false)}
              className="rounded-xl h-10"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={submitJob}
              disabled={!userEmail.trim() || !userEmail.includes("@")}
              className="rounded-xl h-10 bg-primary hover:bg-primary/90"
            >
              Start Extraction
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
