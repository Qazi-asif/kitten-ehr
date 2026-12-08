import { Router } from 'express';
import { getAllReminders, getDashboardMetrics } from '../controllers/dashboardController.js';
import { getFosterUpdates } from '../controllers/fosterUpdatesController.js';
import { requirePermission } from '../middleware/authMiddleware.js';

const router = Router();

router.get('/metrics', requirePermission('dashboard.view'), getDashboardMetrics);
router.get('/reminders', requirePermission('dashboard.view'), getAllReminders);
router.get('/foster-updates', requirePermission('dashboard.view', 'documents.view'), getFosterUpdates);

export default router;
