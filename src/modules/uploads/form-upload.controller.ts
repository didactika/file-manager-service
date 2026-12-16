import { Controller, Headers, HttpCode, Post, Req } from "@nestjs/common";
import { StreamBody } from "../../shared/http/stream-body.decorator";
import { CurrentIdentity, RequireScope } from "../auth/auth.decorators";
import { RouteLibrary } from "../libraries/library.decorators";
import { FormUploadService } from "./form-upload.service";
import type { Identity } from "../../types/auth/identity.types";
import type { LibraryName } from "../../types/libraries/libraries.types";
import type { StreamRequest } from "../../types/uploads/uploads.types";

/**
 * `POST /v1/libraries/{provider}/{external_id}/files/upload`: creates a file and receives its
 * content in the same `multipart/form-data` request.
 */
@Controller("v1")
export class FormUploadController {
    public constructor(private readonly uploads: FormUploadService) {}

    /**
     * Creates a file from a form: its content in the field `file`, and the
     * fields that describe it in any order.
     *
     * @param identity - The caller.
     * @param library - The library.
     * @param type - The `Content-Type` header.
     * @param request - The request, whose body is the form.
     * @returns The file.
     */
    @Post("libraries/:provider/:external_id/files/upload")
    @HttpCode(201)
    @RequireScope("files:write")
    @StreamBody()
    public async upload(@CurrentIdentity() identity: Identity, @RouteLibrary() library: LibraryName, @Headers("content-type") type: string | undefined, @Req() request: StreamRequest): Promise<Record<string, unknown>> {
        return await this.uploads.upload(identity, library, request.body, type);
    }
}
