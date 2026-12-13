// import "dotenv/config";
// import { z } from "zod";

// const jwtExpiresInSchema = z
//   .string()
//   .regex(/^[1-9]\d*[smhd]$/, "Invalid JWT expiration format");

// const envSchema = z
//   .object({
//     NODE_ENV: z
//       .enum(["development", "test", "production"])
//       .default("development"),

//     PORT: z.coerce.number().int().min(1).max(65535).default(5000),

//     CLIENT_URL: z
//       .string()
//       .url()
//       .refine(
//         (value) => ["http:", "https:"].includes(new URL(value).protocol),
//         {
//           message: "CLIENT_URL must use HTTP or HTTPS",
//         },
//       ),

//     DATABASE_URL: z
//       .string()
//       .url()
//       .refine(
//         (value) =>
//           ["postgres:", "postgresql:"].includes(new URL(value).protocol),
//         {
//           message: "DATABASE_URL must be a PostgreSQL connection URL",
//         },
//       ),

//     JWT_ACCESS_SECRET: z.string().min(32),

//     // JWT_REFRESH_SECRET: z.string().min(32),

//     JWT_ACCESS_EXPIRES_IN: jwtExpiresInSchema.default("15m"),

//     // JWT_REFRESH_EXPIRES_IN: jwtExpiresInSchema.default("7d"),

//     JWT_ISSUER: z.string().min(1).default("secure-auth-api"),

//     JWT_AUDIENCE: z.string().min(1).default("secure-auth-api"),

//     SESSION_MAX_AGE_DAYS: z.coerce.number().int().positive().default(7),

//     COOKIE_SAME_SITE: z.enum(["strict", "lax", "none"]).default("lax"),

//     COOKIE_DOMAIN: z.string().optional(),

//     RESEND_API_KEY: z.string().min(1, "RESEND_API_KEY is required"),

//     EMAIL_FROM: z.string().min(1, "EMAIL_FROM is required"),

//     EMAIL_VERIFICATION_URL: z.string().url(),
//   })
//   .superRefine((config, ctx) => {
//     if (
//       config.NODE_ENV === "production" &&
//       new URL(config.CLIENT_URL).protocol !== "https:"
//     ) {
//       ctx.addIssue({
//         code: "custom",
//         path: ["CLIENT_URL"],
//         message: "CLIENT_URL must use HTTPS in production",
//       });
//     }

//     // if (config.JWT_ACCESS_SECRET === config.JWT_REFRESH_SECRET) {
//     //   ctx.addIssue({
//     //     code: "custom",
//     //     path: ["JWT_REFRESH_SECRET"],
//     //     message: "Access and refresh JWT secrets must be different",
//     //   });
//     // }

//     if (
//       config.COOKIE_SAME_SITE === "none" &&
//       config.NODE_ENV !== "production"
//     ) {
//       ctx.addIssue({
//         code: "custom",
//         path: ["COOKIE_SAME_SITE"],
//         message: "SameSite=None requires production HTTPS",
//       });
//     }

//     if (
//       config.NODE_ENV === "production" &&
//       new URL(config.EMAIL_VERIFICATION_URL).protocol !== "https:"
//     ) {
//       ctx.addIssue({
//         code: "custom",
//         path: ["EMAIL_VERIFICATION_URL"],
//         message: "EMAIL_VERIFICATION_URL must use HTTPS in production",
//       });
//     }
//   });

// const result = envSchema.safeParse(process.env);

// if (!result.success) {
//   console.error("Invalid environment configuration:");
//   console.error(result.error.flatten().fieldErrors);
//   process.exit(1);
// }

// export const env = Object.freeze(result.data);

// this only for development, in production we will use the Resend email provider
import "dotenv/config";
import { z } from "zod";

const jwtExpiresInSchema = z
  .string()
  .regex(/^[1-9]\d*[smhd]$/, "Invalid JWT expiration format");

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),

    PORT: z.coerce.number().int().min(1).max(65535).default(5000),

    CLIENT_URL: z
      .string()
      .url()
      .refine(
        (value) => ["http:", "https:"].includes(new URL(value).protocol),
        { message: "CLIENT_URL must use HTTP or HTTPS" },
      ),

    DATABASE_URL: z
      .string()
      .url()
      .refine(
        (value) =>
          ["postgres:", "postgresql:"].includes(new URL(value).protocol),
        { message: "DATABASE_URL must be a PostgreSQL connection URL" },
      ),

    JWT_ACCESS_SECRET: z.string().min(32),

    JWT_ACCESS_EXPIRES_IN: jwtExpiresInSchema.default("15m"),

    JWT_ISSUER: z.string().min(1).default("secure-auth-api"),

    JWT_AUDIENCE: z.string().min(1).default("secure-auth-api"),

    SESSION_MAX_AGE_DAYS: z.coerce.number().int().positive().default(7),

    COOKIE_SAME_SITE: z.enum(["strict", "lax", "none"]).default("lax"),

    COOKIE_DOMAIN: z.string().optional(),

    EMAIL_PROVIDER: z.enum(["mailpit", "resend"]).default("mailpit"),

    RESEND_API_KEY: z.string().optional(),

    EMAIL_FROM: z.string().min(1, "EMAIL_FROM is required"),

    SMTP_HOST: z.string().min(1).default("127.0.0.1"),

    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),

    EMAIL_VERIFICATION_URL: z.string().url(),
  })
  .superRefine((config, ctx) => {
    if (
      config.NODE_ENV === "production" &&
      new URL(config.CLIENT_URL).protocol !== "https:"
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["CLIENT_URL"],
        message: "CLIENT_URL must use HTTPS in production",
      });
    }

    if (
      config.COOKIE_SAME_SITE === "none" &&
      config.NODE_ENV !== "production"
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["COOKIE_SAME_SITE"],
        message: "SameSite=None requires production HTTPS",
      });
    }

    if (
      config.NODE_ENV === "production" &&
      new URL(config.EMAIL_VERIFICATION_URL).protocol !== "https:"
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["EMAIL_VERIFICATION_URL"],
        message: "EMAIL_VERIFICATION_URL must use HTTPS in production",
      });
    }

    if (config.EMAIL_PROVIDER === "resend" && !config.RESEND_API_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["RESEND_API_KEY"],
        message: "RESEND_API_KEY is required when EMAIL_PROVIDER=resend",
      });
    }

    if (
      config.NODE_ENV === "production" &&
      config.EMAIL_PROVIDER !== "resend"
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["EMAIL_PROVIDER"],
        message: "Production must use the Resend email provider",
      });
    }
  });

const result = envSchema.safeParse(process.env);

if (!result.success) {
  console.error("Invalid environment configuration:");
  console.error(result.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = Object.freeze(result.data);
