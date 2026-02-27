export interface Insight {
    id: string;
    insight: string;
    hook: string;
    quote: string;
    strength: number;
    topic: string;
    topicGroup: number;
    chunkIndex: number;
}

export interface RawInsight {
    insight: string;
    hook: string;
    quote: string;
    strength: number;
    topic: string;
    topicGroup: number;
    chunkIndex: number;
}
