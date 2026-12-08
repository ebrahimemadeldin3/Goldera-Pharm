import express from "express";
const router = express.Router();

import {
  addAppraisal,
  getAppraisals,
  getAppraisal,
  getRepAppraisals,
  acknowledgeAppraisal,
  approveAppraisal,
  checkAppraisalExists,
} from "../controllers/appraisal.controller.js";
import { guard, allowedTo } from "../middlewares/auth.middleware.js";

router.use(guard);

router.post("/", allowedTo("MANAGER"), addAppraisal);
router.get("/", allowedTo("MANAGER"), getAppraisals);
router.get("/rep", allowedTo("MEDICAL_REP"), getRepAppraisals);
router.get("/exists", allowedTo("MANAGER"), checkAppraisalExists);
router.get("/:id", allowedTo("MEDICAL_REP", "MANAGER"), getAppraisal);
// Employee acknowledgement. `PATCH /:id` is kept for the previous client;
// a MANAGER reaching it gets a 403 from the handler.
router.patch("/:id/acknowledge", allowedTo("MEDICAL_REP", "MANAGER"), acknowledgeAppraisal);
router.patch("/:id", allowedTo("MEDICAL_REP", "MANAGER"), acknowledgeAppraisal);
// Country-manager sign-off.
router.patch("/:id/approve", allowedTo("MANAGER"), approveAppraisal);

export default router;
