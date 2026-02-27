"use client";

import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Star, Trash2, Quote } from "lucide-react";
import { formatTopicName } from "@/lib/utils";
import type { Insight } from "@/lib/types";

interface InsightCardProps {
    insight: Insight;
    allTopics: string[];
    onUpdate: (id: string, field: keyof Insight, value: string | number) => void;
    onDelete: (id: string) => void;
}

export function InsightCard({
    insight,
    allTopics,
    onUpdate,
    onDelete,
}: InsightCardProps) {
    return (
        <Card className="group relative border border-border/60 bg-card hover:border-primary/20 hover:shadow-md transition-all duration-300 p-5 rounded-xl">
            {/* Top row: Topic selector + Strength + Delete */}
            <div className="flex items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                    {/* Topic selector */}
                    <Select
                        value={insight.topic}
                        onValueChange={(value) => onUpdate(insight.id, "topic", value)}
                    >
                        <SelectTrigger className="w-auto max-w-[200px] h-8 text-xs font-medium border-transparent bg-secondary/60 hover:bg-secondary hover:border-primary/20 transition-all cursor-pointer rounded-lg">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {allTopics.map((topic) => (
                                <SelectItem key={topic} value={topic}>
                                    {formatTopicName(topic)}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>

                    {/* Chunk index badge */}
                    <Badge
                        variant="outline"
                        className="text-[10px] text-muted-foreground border-border/50 shrink-0"
                    >
                        Chunk {insight.chunkIndex}
                    </Badge>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                    {/* Strength stars */}
                    <div className="flex items-center gap-0.5" title={`Strength: ${insight.strength}/5`}>
                        {[1, 2, 3, 4, 5].map((level) => (
                            <Star
                                key={level}
                                className={`h-3.5 w-3.5 transition-colors ${level <= insight.strength
                                        ? "fill-primary text-primary"
                                        : "fill-none text-border"
                                    }`}
                            />
                        ))}
                    </div>

                    {/* Delete button */}
                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground/50 hover:text-destructive hover:bg-destructive/10 opacity-0 group-hover:opacity-100 transition-all"
                        onClick={() => onDelete(insight.id)}
                    >
                        <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                </div>
            </div>

            {/* Hook — bold editable input */}
            <Input
                value={insight.hook}
                onChange={(e) => onUpdate(insight.id, "hook", e.target.value)}
                className="editable-field text-sm font-semibold text-foreground mb-3 px-2 py-1.5 h-auto border rounded-lg"
                placeholder="Enter a catchy hook…"
            />

            {/* Insight — editable textarea */}
            <Textarea
                value={insight.insight}
                onChange={(e) => onUpdate(insight.id, "insight", e.target.value)}
                className="editable-field text-sm text-foreground/90 leading-relaxed mb-4 px-2 py-2 min-h-[80px] border rounded-lg resize-none"
                placeholder="Enter the core learning insight…"
            />

            {/* Quote — static, verbatim */}
            <div className="flex gap-2 bg-muted/40 rounded-lg px-3 py-2.5 border border-border/30">
                <Quote className="h-4 w-4 text-primary/40 mt-0.5 shrink-0" />
                <p className="text-xs text-muted-foreground italic leading-relaxed">
                    &ldquo;{insight.quote}&rdquo;
                </p>
            </div>
        </Card>
    );
}
