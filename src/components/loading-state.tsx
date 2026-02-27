"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { Loader2 } from "lucide-react";

interface LoadingStateProps {
    message?: string;
}

export function LoadingState({
    message = "Extracting semantic chunks and ranking insights… this may take a minute.",
}: LoadingStateProps) {
    return (
        <div className="space-y-6 py-8 animate-in fade-in duration-500">
            {/* Status message */}
            <div className="flex items-center justify-center gap-3 py-4">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                <p className="text-sm text-muted-foreground font-medium">{message}</p>
            </div>

            {/* Skeleton accordion groups */}
            {[1, 2, 3].map((group) => (
                <div key={group} className="space-y-3">
                    {/* Group header skeleton */}
                    <div className="flex items-center gap-3 px-1">
                        <Skeleton className="h-5 w-5 rounded" />
                        <Skeleton className="h-6 w-40 rounded-md" />
                        <Skeleton className="h-5 w-8 rounded-full" />
                    </div>

                    {/* Card skeletons */}
                    <div className="space-y-3 pl-4">
                        {[1, 2].map((card) => (
                            <div
                                key={card}
                                className="rounded-xl border border-border bg-card p-5 space-y-4"
                            >
                                <div className="flex items-center justify-between">
                                    <Skeleton className="h-4 w-24 rounded" />
                                    <Skeleton className="h-4 w-16 rounded" />
                                </div>
                                <Skeleton className="h-5 w-3/4 rounded" />
                                <Skeleton className="h-16 w-full rounded" />
                                <Skeleton className="h-12 w-full rounded" />
                            </div>
                        ))}
                    </div>
                </div>
            ))}
        </div>
    );
}
