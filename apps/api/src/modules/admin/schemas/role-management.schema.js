import { z } from "zod";

const uuidSchema = z.string().uuid();

export const roleIdParamsSchema = z
  .object({
    roleId: uuidSchema,
  })
  .strict();

export const userIdParamsSchema = z
  .object({
    userId: uuidSchema,
  })
  .strict();

export const userRoleParamsSchema = z
  .object({
    userId: uuidSchema,
    roleId: uuidSchema,
  })
  .strict();

export const assignRoleBodySchema = z
  .object({
    roleId: uuidSchema,
  })
  .strict();
