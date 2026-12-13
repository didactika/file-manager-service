/** A video kept by the fake Bunny Stream library. */
export interface FakeVideo {
    guid: string;
    title: string;
    status: number;
    length: number;
    storageSize: number;
    availableResolutions: string;
    hasMP4Fallback: boolean;
    captions: Map<string, { label: string; content: Buffer }>;
    content: Buffer | null;
}
