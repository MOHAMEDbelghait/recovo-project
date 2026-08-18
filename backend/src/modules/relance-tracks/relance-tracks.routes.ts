import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import * as RelanceTracksController from "./relance-tracks.controller.js";

const router = Router();

// Any authenticated user — pure static reference data (rule 9), no role
// gate and no créance-specific info.
router.use(protect);

// GET /api/relance-tracks — all four tracks' full step definitions.
router.get("/", RelanceTracksController.list);

export const relanceTracksRoutes = router;
