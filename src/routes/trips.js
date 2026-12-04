import { bookingPage, processBookingRequest } from './book.js';
import confirmationPage from './confirm.js';
import listTripsPage from './list.js';
import tripDetailsPage from './details.js';
import { requirePageLogin } from '../middleware/auth.js';
import { Router } from 'express';

const router = Router();

// List all trips
router.get('/', listTripsPage);

// Trip details page
router.get('/:tripId', tripDetailsPage);

// Booking routes require authentication
router.get('/booking/:scheduleId', requirePageLogin(), bookingPage);
router.post('/book', requirePageLogin(), processBookingRequest);

// Booking confirmation page
router.get('/confirmation/:confirmationId', confirmationPage);

export default router;
