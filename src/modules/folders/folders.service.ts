import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../database/prisma.service";
import { ProblemError } from "../../shared/http/problem.error";
import { AuditService } from "../audit/audit.service";
import LibraryNames from "../libraries/library-names";
import { LibraryResolver } from "../libraries/library.resolver";
import type { Identity } from "../../types/auth/identity.types";
import type { LibraryName } from "../../types/libraries/libraries.types";

/**
 * Folders: groupings inside a library, named by their path. A folder exists
 * when it was created or when a file is in it.
 */
@Injectable()
export class FoldersService {
    public constructor(
        private readonly prisma: PrismaService,
        private readonly resolver: LibraryResolver,
        private readonly audit: AuditService,
    ) {}

    /**
     * The folders of a library, with how many files each holds directly.
     *
     * @param identity - The caller.
     * @param libraryName - The library.
     * @param parent - When given, only the folders directly inside this one.
     * @returns The folders, by path.
     */
    public async list(identity: Identity, libraryName: LibraryName, parent?: string): Promise<{ path: string; files: number }[]> {
        const library = await this.resolver.find(identity, libraryName);
        const [folders, counts] = await Promise.all([
            this.prisma.folder.findMany({ where: { libraryId: library.id }, select: { path: true } }),
            this.prisma.file.groupBy({ by: ["folder"], where: { libraryId: library.id, folder: { not: null } }, _count: { _all: true } }),
        ]);
        const byPath = new Map<string, number>(folders.map((folder) => [folder.path, 0]));

        for (const count of counts) if (count.folder) byPath.set(count.folder, count._count._all);

        const prefix = parent === undefined ? null : `${parent}/`;

        return [...byPath.entries()]
            .filter(([path]) => prefix === null || (path.startsWith(prefix) && !path.slice(prefix.length).includes("/")))
            .sort(([one], [other]) => one.localeCompare(other)).map(([path, files]) => ({ path, files }));
    }

    /**
     * Creates a folder; creating one that exists is not an error.
     *
     * @param identity - The caller.
     * @param libraryName - The library.
     * @param path - The path.
     * @returns The folder.
     */
    public async create(identity: Identity, libraryName: LibraryName, path: string): Promise<{ path: string; files: number }> {
        const library = await this.resolver.find(identity, libraryName);

        await this.prisma.folder.createMany({ data: [{ libraryId: library.id, path }], skipDuplicates: true });

        this.audit.record({ subject: identity.subject, action: "create_folder", target: LibraryNames.path(libraryName), result: "ok" });

        return { path, files: await this.prisma.file.count({ where: { libraryId: library.id, folder: path } }) };
    }

    /**
     * Deletes an empty folder.
     *
     * @param identity - The caller.
     * @param libraryName - The library.
     * @param path - The path.
     * @throws ProblemError 409 when it still holds files.
     */
    public async delete(identity: Identity, libraryName: LibraryName, path: string): Promise<void> {
        const library = await this.resolver.find(identity, libraryName);
        const inside = await this.prisma.file.count({ where: { libraryId: library.id, OR: [{ folder: path }, { folder: { startsWith: `${path}/` } }] } });

        if (inside > 0) throw ProblemError.conflict("folder_not_empty", "The folder still holds files.");

        const deleted = await this.prisma.folder.deleteMany({ where: { libraryId: library.id, OR: [{ path }, { path: { startsWith: `${path}/` } }] } });

        if (deleted.count === 0) throw ProblemError.notFound("Folder");

        this.audit.record({ subject: identity.subject, action: "delete_folder", target: LibraryNames.path(libraryName), result: "ok" });
    }
}
