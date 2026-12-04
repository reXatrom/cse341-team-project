
import { Router } from 'express';
import {
    getBookings,
    getBookingByIdController
} from '../controllers/bookings.js';
import { requireApiLogin } from '../middleware/auth.js';

const router = Router();

// All bookings API endpoints require authentication.
router.use(requireApiLogin());

/**
 * @swagger
 * /api/bookings:
 *   get:
 *     summary: Retrieve filtered and paginated bookings
 *     description: Admins can retrieve all bookings. Standard users can retrieve only their own bookings. Supports filtering by ticket class and booking date range.
 *     tags: [Bookings]
 *     security:
 *       - sessionAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           minimum: 1
 *           default: 1
 *         description: Page number.
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *           enum: [10]
 *         description: Number of bookings per page. Must be 10.
 *       - in: query
 *         name: ticketClass
 *         schema:
 *           type: string
 *           enum: [standard, premium, first]
 *         description: Filter bookings by ticket class.
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date
 *         description: Filter bookings from this date (YYYY-MM-DD).
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date
 *         description: Filter bookings through this date (YYYY-MM-DD).
 *     responses:
 *       200:
 *         description: Filtered and paginated bookings retrieved successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       id:
 *                         type: string
 *                       createdAt:
 *                         type: string
 *                         format: date-time
 *                       ticketClass:
 *                         type: string
 *                       selectedDay:
 *                         type: string
 *                       passengerCount:
 *                         type: integer
 *                 pagination:
 *                   type: object
 *                   properties:
 *                     page:
 *                       type: integer
 *                     limit:
 *                       type: integer
 *                     totalItems:
 *                       type: integer
 *                     totalPages:
 *                       type: integer
 *                     hasNextPage:
 *                       type: boolean
 *                     hasPreviousPage:
 *                       type: boolean
 *       400:
 *         description: Invalid pagination or filter parameter.
 *       401:
 *         description: Authentication required.
 *       500:
 *         description: Internal server error.
 */

// GET /api/bookings - Retrieve filtered and paginated bookings.
router.get('/', getBookings);

/**
 * @swagger
 * /api/bookings/{id}:
 *   get:
 *     summary: Retrieve an individual booking
 *     description: Admins can access any booking. Standard users can access only their own bookings.
 *     tags: [Bookings]
 *     security:
 *       - sessionAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Booking confirmation ID.
 *     responses:
 *       200:
 *         description: Booking retrieved successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: object
 *                   properties:
 *                     id:
 *                       type: string
 *                     createdAt:
 *                       type: string
 *                       format: date-time
 *                     ticketClass:
 *                       type: string
 *                     selectedDay:
 *                       type: string
 *                     passengerCount:
 *                       type: integer
 *       400:
 *         description: Invalid booking ID.
 *       401:
 *         description: Authentication required.
 *       403:
 *         description: Not authorized to access this booking.
 *       404:
 *         description: Booking not found.
 *       500:
 *         description: Internal server error.
 */

// GET /api/bookings/:id - Retrieve one booking.
router.get('/:id', getBookingByIdController);

export default router;
