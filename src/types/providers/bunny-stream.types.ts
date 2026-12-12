/** A video as the Bunny Stream API returns it. */
export interface BunnyVideo {
    guid: string;
    title: string;
    status: number;
    length?: number;
    storageSize?: number;
    availableResolutions?: string | null;
    hasMP4Fallback?: boolean;
    captions?: { srclang: string; label?: string | null }[];
    dateUploaded?: string;
}

/** One page of videos of the Bunny Stream API. */
export interface BunnyPage {
    totalItems: number;
    currentPage: number;
    itemsPerPage: number;
    items: BunnyVideo[];
}
