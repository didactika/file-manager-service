import { z } from "zod";
import type { EnvironmentSection } from "../../types/config/environment-section.types";

/**
 * Where the credentials of the providers are kept.
 *
 * A value written through the API is encrypted with the master key, a file of
 * 32 random bytes in base64 that never enters the database. A credential can
 * instead name a secret of `SECRETS_DIR` (`secret:<name>`), a directory of
 * files mounted by the platform, and is then read when used.
 */
export const SecretsEnvironmentSchema: EnvironmentSection = {
    shape: {
        SECRET_MASTER_KEY_FILE: z.string().min(1),
        SECRETS_DIR: z.string().min(1).optional(),
    },
};
