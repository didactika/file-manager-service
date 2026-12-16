/** A video library of the simulated Bunny account. Invented values. */
export interface SimulatedVideoLibrary {
    Id: number;
    Name: string;
    ApiKey: string;
    ReadOnlyApiKey: string;
    WebhookUrl: string | null;
    PullZoneId: number;
    StorageZoneId: number;
}
