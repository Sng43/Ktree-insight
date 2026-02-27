"use client";

import {
    Accordion,
    AccordionContent,
    AccordionItem,
    AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { InsightCard } from "@/components/insight-card";
import { formatTopicName } from "@/lib/utils";
import type { Insight } from "@/lib/types";
import { Leaf } from "lucide-react";

interface TopicGroupProps {
    groups: Record<string, Insight[]>;
    allTopics: string[];
    onUpdate: (id: string, field: keyof Insight, value: string | number) => void;
    onDelete: (id: string) => void;
}

export function TopicGroup({
    groups,
    allTopics,
    onUpdate,
    onDelete,
}: TopicGroupProps) {
    const topicKeys = Object.keys(groups).sort();

    if (topicKeys.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="w-16 h-16 rounded-2xl bg-muted flex items-center justify-center mb-4">
                    <Leaf className="h-8 w-8 text-muted-foreground/40" />
                </div>
                <p className="text-muted-foreground text-sm">
                    No insights yet. Enter a YouTube URL above to get started.
                </p>
            </div>
        );
    }

    return (
        <Accordion
            type="multiple"
            defaultValue={topicKeys}
            className="space-y-3"
        >
            {topicKeys.map((topic) => (
                <AccordionItem
                    key={topic}
                    value={topic}
                    className="border border-border/50 rounded-xl bg-card/50 overflow-hidden data-[state=open]:shadow-sm transition-shadow"
                >
                    <AccordionTrigger className="hover:no-underline px-5 py-4 [&[data-state=open]>div>.topic-badge]:bg-primary [&[data-state=open]>div>.topic-badge]:text-primary-foreground">
                        <div className="flex items-center gap-3">
                            <Leaf className="h-4 w-4 text-primary/60" />
                            <span className="font-semibold text-sm text-foreground">
                                {formatTopicName(topic)}
                            </span>
                            <Badge
                                variant="secondary"
                                className="topic-badge text-xs font-medium transition-colors"
                            >
                                {groups[topic].length}
                            </Badge>
                        </div>
                    </AccordionTrigger>
                    <AccordionContent className="px-5 pb-5">
                        <div className="space-y-3 pt-1">
                            {groups[topic].map((insight) => (
                                <InsightCard
                                    key={insight.id}
                                    insight={insight}
                                    allTopics={allTopics}
                                    onUpdate={onUpdate}
                                    onDelete={onDelete}
                                />
                            ))}
                        </div>
                    </AccordionContent>
                </AccordionItem>
            ))}
        </Accordion>
    );
}
