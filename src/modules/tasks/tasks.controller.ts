import { Controller, Get, Param, ParseUUIDPipe } from "@nestjs/common";
import { CurrentIdentity, RequireScope } from "../auth/auth.decorators";
import { TasksService } from "./tasks.service";
import type { Identity } from "../../types/auth/identity.types";

/**
 * `GET /v1/tasks/{uuid}`: how far a long task has gone.
 */
@Controller("v1/tasks")
export class TasksController {
    public constructor(private readonly tasks: TasksService) {}

    /**
     * Reads a task.
     *
     * @param identity - The caller.
     * @param uuid - The task.
     * @returns The task.
     */
    @Get(":uuid")
    @RequireScope("files:read")
    public async get(@CurrentIdentity() identity: Identity, @Param("uuid", ParseUUIDPipe) uuid: string): Promise<Record<string, unknown>> {
        return await this.tasks.get(identity, uuid);
    }
}
