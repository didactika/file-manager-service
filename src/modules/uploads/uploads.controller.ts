import { Controller, Headers, HttpCode, Param, Put, Req } from "@nestjs/common";
import type { Readable } from "node:stream";
import { ProblemError } from "../../shared/http/problem.error";
import { StreamBody } from "../../shared/http/stream-body.decorator";
import { PublicRoute } from "../auth/auth.decorators";
import { UploadsService } from "./uploads.service";
import type { StreamRequest } from "../../types/uploads/uploads.types";

/**
 * `PUT /v1/uploads/{token}`: the content of a file whose provider cannot sign an
 * upload. The token of the upload grant is the credential.
 */
@Controller("v1/uploads")
export class UploadsController {
    public constructor(private readonly uploads: UploadsService) {}

    /**
     * Receives the content of a file.
     *
     * @param token - The token of the upload grant.
     * @param length - The `Content-Length` header.
     * @param type - The `Content-Type` header.
     * @param request - The request, whose body is the content.
     * @returns The `uuid` of the file and its status: `available`, or `processing` while the provider prepares the content.
     */
    @Put(":token")
    @HttpCode(200)
    @PublicRoute()
    @StreamBody()
    public async receive(@Param("token") token: string, @Headers("content-length") length: string | undefined, @Headers("content-type") type: string | undefined, @Req() request: StreamRequest): Promise<{ uuid: string; status: string }> {
        const body = request.body;
        const stream = body && typeof (body as Readable).pipe === "function" ? (body as Readable) : null;

        if (!stream) throw ProblemError.unprocessable("upload_body_not_raw", "Send the content as the raw body of the request, not as JSON.");

        return await this.uploads.receive(token, stream, length ? Number(length) : null, type);
    }
}
