
import { describe, expect, test } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import Trip from '../src/models/schemas/trips.js';

const newTrip = {
    id: 'w06-write-test-trip',
    name: 'W06 Scenic Railway',
    description: 'A scenic railway trip created for automated testing.',
    region: 'central',
    startStation: 'nagoya',
    endStation: 'toyama',
    duration: '3 hours',
    distance: 120,
    highlights: ['Mountain views', 'Beautiful landscapes'],
    bestSeason: 'summer',
    operatingMonths: [6, 7, 8],
    imageUrl: '/images/routes/w06-test-trip.png'
};

describe('W06 Feature Set 1 - Trips API Write Tests', () => {
    test('POST creates a new trip successfully', async () => {
        const response = await request(app)
            .post('/api/trips')
            .send(newTrip);

        expect(response.status).toBe(201);

        expect(response.body).toEqual(
            expect.objectContaining({
                id: newTrip.id,
                name: newTrip.name,
                region: newTrip.region,
                distance: newTrip.distance
            })
        );
    });

    test('POST saves the created trip in MongoDB', async () => {
        const response = await request(app)
            .post('/api/trips')
            .send(newTrip);

        expect(response.status).toBe(201);

        const savedTrip = await Trip.findOne({
            id: newTrip.id
        }).lean();

        expect(savedTrip).not.toBeNull();
        expect(savedTrip.name).toBe(newTrip.name);
        expect(savedTrip.description).toBe(newTrip.description);
        expect(savedTrip.distance).toBe(120);
        expect(savedTrip.highlights).toEqual(newTrip.highlights);
        expect(savedTrip.operatingMonths).toEqual(
            newTrip.operatingMonths
        );
    });

    test('POST rejects incomplete trip data', async () => {
        const response = await request(app)
            .post('/api/trips')
            .send({
                id: 'incomplete-w06-trip',
                name: 'Incomplete Trip'
            });

        expect(response.status).toBe(400);
        expect(response.body).toHaveProperty('error');

        const savedTrip = await Trip.findOne({
            id: 'incomplete-w06-trip'
        }).lean();

        expect(savedTrip).toBeNull();
    });

    test('POST rejects duplicate trip IDs', async () => {
        const response = await request(app)
            .post('/api/trips')
            .send({
                ...newTrip,
                id: 'alpine-panorama'
            });

        expect(response.status).toBe(409);

        expect(response.body).toEqual({
            error: 'A trip with this ID already exists'
        });

        const originalTrip = await Trip.findOne({
            id: 'alpine-panorama'
        }).lean();

        expect(originalTrip.name).toBe(
            'Alpine Panorama Express'
        );
    });

    test('PUT updates an existing trip in MongoDB', async () => {
        const response = await request(app)
            .put('/api/trips/alpine-panorama')
            .send({
                name: 'Updated W06 Alpine Express',
                distance: 200
            });

        expect(response.status).toBe(200);
        expect(response.body.name).toBe(
            'Updated W06 Alpine Express'
        );
        expect(response.body.distance).toBe(200);

        const updatedTrip = await Trip.findOne({
            id: 'alpine-panorama'
        }).lean();

        expect(updatedTrip.name).toBe(
            'Updated W06 Alpine Express'
        );
        expect(updatedTrip.distance).toBe(200);
        expect(updatedTrip.region).toBe('central');
    });

    test('PUT does not change the original trip ID', async () => {
        const response = await request(app)
            .put('/api/trips/alpine-panorama')
            .send({
                id: 'changed-trip-id',
                name: 'Renamed Alpine Express'
            });

        expect(response.status).toBe(200);
        expect(response.body.id).toBe('alpine-panorama');
        expect(response.body.name).toBe('Renamed Alpine Express');

        const originalTrip = await Trip.findOne({
            id: 'alpine-panorama'
        }).lean();

        const changedIdTrip = await Trip.findOne({
            id: 'changed-trip-id'
        }).lean();

        expect(originalTrip).not.toBeNull();
        expect(originalTrip.name).toBe('Renamed Alpine Express');
        expect(changedIdTrip).toBeNull();
    });

    test('PUT rejects invalid distance without changing the database', async () => {
        const response = await request(app)
            .put('/api/trips/alpine-panorama')
            .send({
                distance: -10
            });

        expect(response.status).toBe(400);
        expect(response.body).toHaveProperty('error');

        const originalTrip = await Trip.findOne({
            id: 'alpine-panorama'
        }).lean();

        expect(originalTrip.distance).toBe(180);
    });

    test('PUT returns 404 for a nonexistent trip', async () => {
        const response = await request(app)
            .put('/api/trips/nonexistent-w06-trip')
            .send({
                name: 'Missing Trip'
            });

        expect(response.status).toBe(404);

        expect(response.body).toEqual({
            error: 'Trip not found'
        });

        const missingTrip = await Trip.findOne({
            id: 'nonexistent-w06-trip'
        }).lean();

        expect(missingTrip).toBeNull();
    });

    test('DELETE removes an existing trip from MongoDB', async () => {
        const beforeDelete = await Trip.findOne({
            id: 'alpine-panorama'
        }).lean();

        expect(beforeDelete).not.toBeNull();

        const response = await request(app)
            .delete('/api/trips/alpine-panorama');

        expect(response.status).toBe(200);
        expect(response.body.message).toBe(
            'Trip deleted successfully'
        );
        expect(response.body.trip.id).toBe('alpine-panorama');

        const deletedTrip = await Trip.findOne({
            id: 'alpine-panorama'
        }).lean();

        expect(deletedTrip).toBeNull();

        const remainingCount = await Trip.countDocuments();

        expect(remainingCount).toBe(5);
    });

    test('DELETE returns 404 for a nonexistent trip', async () => {
        const response = await request(app)
            .delete('/api/trips/nonexistent-w06-trip');

        expect(response.status).toBe(404);

        expect(response.body).toEqual({
            error: 'Trip not found'
        });

        const remainingCount = await Trip.countDocuments();

        expect(remainingCount).toBe(6);
    });
});
