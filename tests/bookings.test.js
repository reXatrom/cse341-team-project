
import { beforeEach, describe, expect, test } from 'vitest';
import request from 'supertest';

import app from '../app.js';
import { getDb } from '../src/db/connect.js';
import User from '../src/models/schemas/users.js';
import { createUser } from '../src/models/users.js';
import { getRoleByName, seedStandardRoles } from '../src/models/roles.js';

describe('Bookings API', () => {
    beforeEach(async () => {
        await User.createIndexes();
        await seedStandardRoles();
    });

    async function createAndLoginUser(agent, roleName, username) {
        const role = await getRoleByName(roleName);

        await createUser({
            displayName: 'Bookings Test User',
            username,
            email: `${username}@example.com`,
            password: 'TestPassword123',
            role: role._id
        });

        return agent
            .post('/auth/login')
            .send({
                identifier: username,
                password: 'TestPassword123'
            });
    }

    async function createBookings(count, userId, startIndex = 0) {
        const bookings = Array.from({ length: count }, (_, index) => ({
            id: `BOOKING-${String(startIndex + index + 1).padStart(3, '0')}`,
            createdAt: new Date(
                Date.UTC(2026, 0, startIndex + index + 1)
            ).toISOString(),
            scheduleId: 1,
            tripId: 'test-trip',
            ticketClass: 'standard',
            selectedDay: 'Monday',
            ...(userId ? { userId } : {}),
            passengers: [
                {
                    firstName: 'Test',
                    lastName: `Passenger ${startIndex + index + 1}`,
                    email: `passenger${startIndex + index + 1}@example.com`,
                    phone: '08012345678'
                }
            ]
        }));

        await getDb()
            .collection('confirmations')
            .insertMany(bookings);

        return bookings;
    }

    test('GET /api/bookings requires authentication', async () => {
        const response = await request(app).get('/api/bookings');

        expect(response.status).toBe(401);
        expect(response.body).toHaveProperty(
            'error',
            'Authentication required.'
        );
    });

    test('GET /api/bookings allows standard users to view only their own bookings', async () => {
        const agent = request.agent(app);

        const loginResponse = await createAndLoginUser(
            agent,
            'user',
            'bookingsregular'
        );

        expect(loginResponse.status).toBe(302);

        const regularUser = await User.findOne({
            username: 'bookingsregular'
        });

        const role = await getRoleByName('user');

        await createUser({
            displayName: 'Another Test User',
            username: 'bookingsanother',
            email: 'bookingsanother@example.com',
            password: 'TestPassword123',
            role: role._id
        });

        const anotherUser = await User.findOne({
            username: 'bookingsanother'
        });

        const ownBookings = await createBookings(
            2,
            regularUser._id.toString()
        );

        await createBookings(
            1,
            anotherUser._id.toString(),
            2
        );

        const response = await agent.get('/api/bookings');

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(2);
        expect(response.body.pagination.totalItems).toBe(2);

        // Compare IDs without depending on the API's newest-first ordering.
        expect(response.body.data.map((booking) => booking.id).sort()).toEqual(
            ownBookings.map((booking) => booking.id).sort()
        );

        // The internal ownership field must not be exposed.
        expect(response.body.data[0]).not.toHaveProperty('userId');
    });

    test('GET /api/bookings allows administrators to view all bookings', async () => {
        await createBookings(3);

        const agent = request.agent(app);

        const loginResponse = await createAndLoginUser(
            agent,
            'admin',
            'bookingsadmin'
        );

        expect(loginResponse.status).toBe(302);

        const response = await agent.get('/api/bookings');

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(3);
        expect(response.body.pagination.totalItems).toBe(3);
    });

    test('GET /api/bookings returns a maximum of 10 bookings per page', async () => {
        await createBookings(15);

        const agent = request.agent(app);

        await createAndLoginUser(
            agent,
            'admin',
            'bookingspagination'
        );

        const response = await agent.get('/api/bookings');

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(10);
        expect(response.body.pagination.totalItems).toBe(15);
        expect(response.body.pagination.totalPages).toBe(2);
        expect(response.body.pagination.hasNextPage).toBe(true);
    });

    test('GET /api/bookings returns the second page correctly', async () => {
        await createBookings(15);

        const agent = request.agent(app);

        await createAndLoginUser(
            agent,
            'admin',
            'bookingspage2'
        );

        const response = await agent.get('/api/bookings?page=2');

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(5);
        expect(response.body.pagination.page).toBe(2);
        expect(response.body.pagination.hasPreviousPage).toBe(true);
        expect(response.body.pagination.hasNextPage).toBe(false);
    });

    // Task 3: Verify pagination is applied after filtering.
    test('GET /api/bookings paginates filtered results and returns correct metadata', async () => {
        const bookings = Array.from({ length: 15 }, (_, index) => ({
            id: `FILTERED-BOOKING-${String(index + 1).padStart(3, '0')}`,
            createdAt: new Date(
                Date.UTC(2026, 1, index + 1)
            ).toISOString(),
            ticketClass: index < 12 ? 'premium' : 'standard',
            passengers: []
        }));

        await getDb()
            .collection('confirmations')
            .insertMany(bookings);

        const agent = request.agent(app);

        await createAndLoginUser(
            agent,
            'admin',
            'bookingsfilteredpagination'
        );

        const response = await agent.get(
            '/api/bookings?ticketClass=premium&page=2'
        );

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(2);

        expect(
            response.body.data.every(
                (booking) => booking.ticketClass === 'premium'
            )
        ).toBe(true);

        expect(response.body.pagination).toEqual({
            page: 2,
            limit: 10,
            totalItems: 12,
            totalPages: 2,
            hasNextPage: false,
            hasPreviousPage: true
        });
    });

    test('GET /api/bookings sorts bookings by newest date first', async () => {
        await createBookings(3);

        const agent = request.agent(app);

        await createAndLoginUser(
            agent,
            'admin',
            'bookingssorting'
        );

        const response = await agent.get('/api/bookings');

        expect(response.status).toBe(200);
        expect(response.body.data[0].id).toBe('BOOKING-003');
        expect(response.body.data[2].id).toBe('BOOKING-001');
    });

    test('GET /api/bookings does not expose private booking details', async () => {
        await createBookings(1);

        const agent = request.agent(app);

        await createAndLoginUser(
            agent,
            'admin',
            'bookingsprivacy'
        );

        const response = await agent.get('/api/bookings');

        expect(response.status).toBe(200);
        expect(response.body.data[0]).not.toHaveProperty('_id');
        expect(response.body.data[0]).not.toHaveProperty('passengers');
        expect(response.body.data[0]).not.toHaveProperty('userId');
        expect(response.body.data[0]).toHaveProperty('passengerCount', 1);
    });

    test.each(['0', '-1', '1.5', 'abc'])(
        'GET /api/bookings rejects invalid page value: %s',
        async (page) => {
            const agent = request.agent(app);

            await createAndLoginUser(
                agent,
                'admin',
                `bookingspage${page.replace(/[^a-zA-Z0-9]/g, '')}`
            );

            const response = await agent.get(`/api/bookings?page=${page}`);

            expect(response.status).toBe(400);
        }
    );

    test.each(['0', '5', '20', '1.5', 'abc'])(
        'GET /api/bookings rejects invalid limit value: %s',
        async (limit) => {
            const agent = request.agent(app);

            await createAndLoginUser(
                agent,
                'admin',
                `bookingslimit${limit.replace(/[^a-zA-Z0-9]/g, '')}`
            );

            const response = await agent.get(`/api/bookings?limit=${limit}`);

            expect(response.status).toBe(400);
        }
    );

    test('GET /api/bookings returns an empty list when no bookings exist', async () => {
        const agent = request.agent(app);

        await createAndLoginUser(
            agent,
            'admin',
            'bookingsempty'
        );

        const response = await agent.get('/api/bookings');

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(0);
        expect(response.body.pagination.totalItems).toBe(0);
        expect(response.body.pagination.totalPages).toBe(0);
    });

    // Task 3: Verify behavior when the requested page exceeds available pages.
    test('GET /api/bookings returns an empty list for a page beyond the available results', async () => {
        await createBookings(15);

        const agent = request.agent(app);

        await createAndLoginUser(
            agent,
            'admin',
            'bookingsoutofrange'
        );

        const response = await agent.get('/api/bookings?page=3');

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(0);

        expect(response.body.pagination).toEqual({
            page: 3,
            limit: 10,
            totalItems: 15,
            totalPages: 2,
            hasNextPage: false,
            hasPreviousPage: true
        });
    });

    test('GET /api/bookings filters by ticket class', async () => {
        const bookings = [
            {
                id: 'BOOKING-001',
                createdAt: '2026-01-01T00:00:00.000Z',
                ticketClass: 'standard',
                passengers: []
            },
            {
                id: 'BOOKING-002',
                createdAt: '2026-01-02T00:00:00.000Z',
                ticketClass: 'premium',
                passengers: []
            },
            {
                id: 'BOOKING-003',
                createdAt: '2026-01-03T00:00:00.000Z',
                ticketClass: 'first',
                passengers: []
            }
        ];

        await getDb().collection('confirmations').insertMany(bookings);

        const agent = request.agent(app);

        await createAndLoginUser(
            agent,
            'admin',
            'bookingsclass'
        );

        const response = await agent.get('/api/bookings?ticketClass=premium');

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(1);
        expect(response.body.data[0].ticketClass).toBe('premium');
    });

    test('GET /api/bookings filters by inclusive date range', async () => {
        await createBookings(5);

        const agent = request.agent(app);

        await createAndLoginUser(
            agent,
            'admin',
            'bookingsdate'
        );

        const response = await agent.get(
            '/api/bookings?startDate=2026-01-02&endDate=2026-01-04'
        );

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(3);
        expect(response.body.pagination.totalItems).toBe(3);
    });

    test('GET /api/bookings combines ticket class and date filters', async () => {
        const bookings = [
            {
                id: 'BOOKING-001',
                createdAt: '2026-01-01T00:00:00.000Z',
                ticketClass: 'standard',
                passengers: []
            },
            {
                id: 'BOOKING-002',
                createdAt: '2026-01-02T00:00:00.000Z',
                ticketClass: 'premium',
                passengers: []
            },
            {
                id: 'BOOKING-003',
                createdAt: '2026-01-03T00:00:00.000Z',
                ticketClass: 'premium',
                passengers: []
            }
        ];

        await getDb().collection('confirmations').insertMany(bookings);

        const agent = request.agent(app);

        await createAndLoginUser(
            agent,
            'admin',
            'bookingscombined'
        );

        const response = await agent.get(
            '/api/bookings?ticketClass=premium&startDate=2026-01-02&endDate=2026-01-02'
        );

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(1);
        expect(response.body.data[0].id).toBe('BOOKING-002');
    });

    test('GET /api/bookings rejects an invalid ticket class', async () => {
        const agent = request.agent(app);

        await createAndLoginUser(
            agent,
            'admin',
            'bookingsinvalidclass'
        );

        const response = await agent.get('/api/bookings?ticketClass=gold');

        expect(response.status).toBe(400);
    });

    test('GET /api/bookings rejects an invalid date', async () => {
        const agent = request.agent(app);

        await createAndLoginUser(
            agent,
            'admin',
            'bookingsinvaliddate'
        );

        const response = await agent.get(
            '/api/bookings?startDate=2026-02-30'
        );

        expect(response.status).toBe(400);
    });

    test('GET /api/bookings rejects a date range where start is after end', async () => {
        const agent = request.agent(app);

        await createAndLoginUser(
            agent,
            'admin',
            'bookingsreversed'
        );

        const response = await agent.get(
            '/api/bookings?startDate=2026-01-10&endDate=2026-01-01'
        );

        expect(response.status).toBe(400);
    });

    test('GET /api/bookings/:id requires authentication', async () => {
        const response = await request(app).get('/api/bookings/JR8K2M9PQR');

        expect(response.status).toBe(401);
        expect(response.body).toHaveProperty(
            'error',
            'Authentication required.'
        );
    });

    test('GET /api/bookings/:id allows administrators to retrieve any booking', async () => {
        const bookingId = 'JR8K2M9PQR';

        await getDb().collection('confirmations').insertOne({
            id: bookingId,
            userId: 'another-user-id',
            createdAt: new Date().toISOString(),
            ticketClass: 'standard',
            selectedDay: 'Monday',
            passengers: [
                {
                    firstName: 'Test',
                    lastName: 'Passenger',
                    email: 'passenger@example.com',
                    phone: '08012345678'
                }
            ]
        });

        const agent = request.agent(app);

        await createAndLoginUser(
            agent,
            'admin',
            'bookingindividualadmin'
        );

        const response = await agent.get(`/api/bookings/${bookingId}`);

        expect(response.status).toBe(200);
        expect(response.body.data.id).toBe(bookingId);
        expect(response.body.data.passengerCount).toBe(1);
        expect(response.body.data).not.toHaveProperty('passengers');
        expect(response.body.data).not.toHaveProperty('_id');
        expect(response.body.data).not.toHaveProperty('userId');
    });

    test('GET /api/bookings/:id allows standard users to retrieve their own booking', async () => {
        const agent = request.agent(app);

        await createAndLoginUser(
            agent,
            'user',
            'bookingindividualowner'
        );

        const user = await User.findOne({
            username: 'bookingindividualowner'
        });

        const bookingId = 'JR7K2M9PQR';

        await getDb().collection('confirmations').insertOne({
            id: bookingId,
            userId: user._id.toString(),
            createdAt: new Date().toISOString(),
            ticketClass: 'premium',
            selectedDay: 'Tuesday',
            passengers: [
                {
                    firstName: 'Test',
                    lastName: 'Owner',
                    email: 'owner@example.com',
                    phone: '08012345678'
                }
            ]
        });

        const response = await agent.get(`/api/bookings/${bookingId}`);

        expect(response.status).toBe(200);
        expect(response.body.data.id).toBe(bookingId);
        expect(response.body.data.ticketClass).toBe('premium');
        expect(response.body.data.passengerCount).toBe(1);
        expect(response.body.data).not.toHaveProperty('userId');
    });

    test('GET /api/bookings/:id denies standard users access to another user booking', async () => {
        const agent = request.agent(app);

        await createAndLoginUser(
            agent,
            'user',
            'bookingindividualdenied'
        );

        const bookingId = 'JR6K2M9PQR';

        await getDb().collection('confirmations').insertOne({
            id: bookingId,
            userId: 'different-user-id',
            createdAt: new Date().toISOString(),
            ticketClass: 'standard',
            passengers: []
        });

        const response = await agent.get(`/api/bookings/${bookingId}`);

        expect(response.status).toBe(403);
        expect(response.body).toHaveProperty(
            'error',
            'You are not authorized to access this booking.'
        );
    });

    test('GET /api/bookings/:id rejects an invalid booking ID', async () => {
        const agent = request.agent(app);

        await createAndLoginUser(
            agent,
            'admin',
            'bookingindividualinvalid'
        );

        const response = await agent.get('/api/bookings/INVALID-ID');

        expect(response.status).toBe(400);
        expect(response.body).toHaveProperty(
            'error',
            'Invalid booking ID.'
        );
    });

    test('GET /api/bookings/:id returns 404 for a nonexistent booking', async () => {
        const agent = request.agent(app);

        await createAndLoginUser(
            agent,
            'admin',
            'bookingindividualmissing'
        );

        const response = await agent.get('/api/bookings/JR5K2M9PQR');

        expect(response.status).toBe(404);
        expect(response.body).toHaveProperty(
            'error',
            'Booking not found.'
        );
    });

    // Integration tests for booking creation and ownership.

    test('POST /trips/book creates a booking using seeded trip data and saves the authenticated user as owner', async () => {
        const agent = request.agent(app);

        const loginResponse = await createAndLoginUser(
            agent,
            'user',
            'bookingsubmissionowner'
        );

        expect(loginResponse.status).toBe(302);

        const user = await User.findOne({
            username: 'bookingsubmissionowner'
        });

        const db = getDb();

        // Retrieve actual seeded records from the test database.
        const schedule = await db.collection('schedules').findOne({
            id: 1
        });

        const trip = await db.collection('trips').findOne({
            id: 'alpine-panorama'
        });

        const ticketClass = await db.collection('ticketClasses').findOne({
            class: 'standard'
        });

        expect(schedule).not.toBeNull();
        expect(trip).not.toBeNull();
        expect(ticketClass).not.toBeNull();

        expect(schedule.tripId).toBe(trip.id);
        expect(schedule.daysOfWeek).toContain('monday');

        const response = await agent
            .post('/trips/book')
            .send({
                scheduleId: schedule.id,
                tripId: trip.id,
                ticketClass: ticketClass.class,
                selectedDay: 'monday',
                passengers: [
                    {
                        firstName: 'Test',
                        lastName: 'Booking',
                        email: 'booking@example.com',
                        phone: '08012345678'
                    }
                ]
            });

        expect(response.status).toBe(302);
        expect(response.headers.location).toMatch(
            /^\/trips\/confirmation\/JR[A-Z0-9]{8}$/
        );

        const confirmationId = response.headers.location.split('/').pop();

        const savedBooking = await db.collection('confirmations').findOne({
            id: confirmationId
        });

        // Confirm that the booking was persisted.
        expect(savedBooking).not.toBeNull();
        expect(savedBooking.id).toBe(confirmationId);

        // Confirm that the authenticated user owns the booking.
        expect(savedBooking.userId).toBe(user._id.toString());

        // Confirm that the submitted seeded trip details were saved.
        expect(savedBooking.scheduleId).toBe(schedule.id);
        expect(savedBooking.tripId).toBe(trip.id);
        expect(savedBooking.ticketClass).toBe(ticketClass.class);
        expect(savedBooking.selectedDay).toBe('monday');

        // Confirm that the passenger details were saved.
        expect(savedBooking.passengers).toHaveLength(1);
        expect(savedBooking.passengers[0]).toMatchObject({
            firstName: 'Test',
            lastName: 'Booking',
            email: 'booking@example.com',
            phone: '08012345678'
        });

        // Confirm that the handler generated a valid creation timestamp.
        expect(savedBooking.createdAt).toBeTruthy();
        expect(Number.isNaN(Date.parse(savedBooking.createdAt))).toBe(false);
    });

    test('POST /trips/book prevents users from spoofing the booking owner', async () => {
        const ownerAgent = request.agent(app);
        const attackerAgent = request.agent(app);

        const ownerLogin = await createAndLoginUser(
            ownerAgent,
            'user',
            'realbookingowner'
        );

        expect(ownerLogin.status).toBe(302);

        const attackerLogin = await createAndLoginUser(
            attackerAgent,
            'user',
            'fakebookingowner'
        );

        expect(attackerLogin.status).toBe(302);

        const owner = await User.findOne({
            username: 'realbookingowner'
        });

        const attacker = await User.findOne({
            username: 'fakebookingowner'
        });

        const response = await ownerAgent
            .post('/trips/book')
            .send({
                scheduleId: 1,
                tripId: 'alpine-panorama',
                ticketClass: 'standard',
                selectedDay: 'monday',

                // Attempt to submit another user's ID.
                userId: attacker._id.toString(),

                passengers: [
                    {
                        firstName: 'Test',
                        lastName: 'Owner',
                        email: 'owner@example.com',
                        phone: '08012345678'
                    }
                ]
            });

        expect(response.status).toBe(302);
        expect(response.headers.location).toMatch(
            /^\/trips\/confirmation\/JR[A-Z0-9]{8}$/
        );

        const confirmationId = response.headers.location.split('/').pop();

        const savedBooking = await getDb()
            .collection('confirmations')
            .findOne({ id: confirmationId });

        expect(savedBooking).not.toBeNull();

        // The authenticated user's ID must override the submitted userId.
        expect(savedBooking.userId).toBe(owner._id.toString());
        expect(savedBooking.userId).not.toBe(attacker._id.toString());
    });

    test('POST /trips/book prevents unauthenticated users from submitting bookings', async () => {
        const bookingsBefore = await getDb()
            .collection('confirmations')
            .countDocuments();

        const response = await request(app)
            .post('/trips/book')
            .send({
                scheduleId: 1,
                tripId: 'alpine-panorama',
                ticketClass: 'standard',
                selectedDay: 'monday',
                passengers: [
                    {
                        firstName: 'Test',
                        lastName: 'Unauthenticated',
                        email: 'unauthenticated@example.com',
                        phone: '08012345678'
                    }
                ]
            });

        expect(response.status).toBe(302);

        const bookingsAfter = await getDb()
            .collection('confirmations')
            .countDocuments();

        expect(bookingsAfter).toBe(bookingsBefore);
    });
});
