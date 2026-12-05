import { Router } from "express";
import adminRouter from "../modules/admin/admin.routes.js";
import authRouter from "../modules/auth/auth.routes.js";
import userRouter from "../modules/users/user.routes.js";

const router = Router();

router.get("/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "SecureAuth API is healthy",
    timestamp: new Date().toISOString(),
  });
});

router.use("/auth", authRouter);
router.use("/users", userRouter);

router.use("/admin", adminRouter);

export default router;
