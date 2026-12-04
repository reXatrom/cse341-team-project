
import {
    getPaginatedBookings,
    getBookingById
} from '../models/bookings.js';

const validTicketClasses = ['standard', 'premium', 'first'];

const parseDate = (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return null;
    }

    const date = new Date(`${value}T00:00:00.000Z`);

    if (
        Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0, 10) !== value
    ) {
        return null;
    }

    return date.toISOString();
};

// Remove private booking fields before returning a booking.
// userId is retained internally for ownership checks but never exposed.
const formatBooking = (booking) => {
    const {
        _id,
        passengers = [],
        userId,
        ...safeBooking
    } = booking;

    return {
        ...safeBooking,
        passengerCount: passengers.length
    };
};

// Retrieve bookings. Admins see all; standard users see only their own.
export const getBookings = async (req, res) => {
    try {
        const page = Number(req.query.page ?? 1);
        const limit = Number(req.query.limit ?? 10);

        if (!Number.isInteger(page) || page < 1) {
            return res.status(400).json({
                error: 'Page must be a positive integer.'
            });
        }

        if (limit !== 10) {
            return res.status(400).json({
                error: 'Limit must be 10.'
            });
        }

        const { ticketClass, startDate, endDate } = req.query;

        if (
            ticketClass &&
            !validTicketClasses.includes(ticketClass)
        ) {
            return res.status(400).json({
                error: 'Invalid ticket class.'
            });
        }

        let parsedStartDate;
        let parsedEndDate;

        if (startDate) {
            parsedStartDate = parseDate(startDate);

            if (!parsedStartDate) {
                return res.status(400).json({
                    error: 'Invalid start date. Use YYYY-MM-DD.'
                });
            }
        }

        if (endDate) {
            parsedEndDate = parseDate(endDate);

            if (!parsedEndDate) {
                return res.status(400).json({
                    error: 'Invalid end date. Use YYYY-MM-DD.'
                });
            }

            if (
                parsedStartDate &&
                parsedEndDate < parsedStartDate
            ) {
                return res.status(400).json({
                    error: 'End date cannot be earlier than start date.'
                });
            }
        }

        const filters = {
            ticketClass,
            startDate: parsedStartDate,
            endDate: parsedEndDate
                ? new Date(
                    new Date(parsedEndDate).getTime() +
                    24 * 60 * 60 * 1000
                ).toISOString()
                : undefined
        };

        // Standard users can only retrieve their own bookings.
        if (req.session.user.role !== 'admin') {
            filters.userId = req.session.user.id;
        }

        const { bookings, totalItems } = await getPaginatedBookings(
            page,
            limit,
            filters
        );

        const data = bookings.map(formatBooking);
        const totalPages = Math.ceil(totalItems / limit);

        return res.status(200).json({
            data,
            pagination: {
                page,
                limit,
                totalItems,
                totalPages,
                hasNextPage: page < totalPages,
                hasPreviousPage: page > 1
            }
        });
    } catch (error) {
        console.error('Error retrieving bookings:', error);

        return res.status(500).json({
            error: 'Failed to retrieve bookings.'
        });
    }
};

// Retrieve one booking. Admins can access any booking;
// standard users can access only bookings they own.
export const getBookingByIdController = async (req, res) => {
    try {
        const { id } = req.params;

        if (!/^JR[A-Z0-9]{8}$/.test(id)) {
            return res.status(400).json({
                error: 'Invalid booking ID.'
            });
        }

        const booking = await getBookingById(id);

        if (!booking) {
            return res.status(404).json({
                error: 'Booking not found.'
            });
        }

        // Check ownership before returning the booking.
        if (
            req.session.user.role !== 'admin' &&
            booking.userId !== req.session.user.id
        ) {
            return res.status(403).json({
                error: 'You are not authorized to access this booking.'
            });
        }

        return res.status(200).json({
            data: formatBooking(booking)
        });
    } catch (error) {
        console.error('Error retrieving booking:', error);

        return res.status(500).json({
            error: 'Failed to retrieve booking.'
        });
    }
};
