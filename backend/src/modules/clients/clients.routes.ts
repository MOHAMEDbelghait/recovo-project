import { Router } from "express";
import { protect } from "../../middlewares/auth.middleware.js";
import { validateParams, validateQuery } from "../../middlewares/validate.middleware.js";
import { ClientIdParamsSchema, ListClientsQuerySchema } from "./clients.types.js";
import * as ClientsController from "./clients.controller.js";

const router = Router();

// No role gate: visibility is assignment-scoped inside ClientsService — a
// client only surfaces when one of its créances is assigned to the caller
// (rules 7/9).
router.use(protect);

router.get("/", validateQuery(ListClientsQuerySchema), ClientsController.list);
router.get("/:id", validateParams(ClientIdParamsSchema), ClientsController.getById);

export const ClientsRoutes = router;
